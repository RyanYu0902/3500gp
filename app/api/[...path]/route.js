import { randomBytes } from 'node:crypto';
import { NextResponse } from 'next/server';
import { query, transaction } from '../../../lib/db.js';
import { currentUser } from '../../../lib/session.js';
import { hashPassword, newToken, sameOrigin, tokenHash, verifyPassword } from '../../../lib/security.js';
import { bookingData, ISSUE_TYPES, now, SHIPMENT_FIELDS, STATUS_FLOW, validId } from '../../../lib/rules.js';

export const runtime = 'nodejs';

function go(request, path, message) {
  const url = new URL(path, process.env.APP_ORIGIN || request.url);
  if (message) url.searchParams.set('message', message);
  return NextResponse.redirect(url, 303);
}
function forbidden() { return new NextResponse('Forbidden', { status: 403 }); }
function missing() { return new NextResponse('Not found', { status: 404 }); }

async function recordShipmentUpdate(client, shipment, status, description, userId, recipients) {
  const timestamp = now();
  await client.query(
    'INSERT INTO tracking_events (shipment_id,status,description,event_time,user_id) VALUES ($1,$2,$3,$4,$5)',
    [shipment.id, status, description, timestamp, userId],
  );
  for (const recipient of new Set(recipients.filter(Boolean))) {
    await client.query(
      'INSERT INTO notifications (user_id,shipment_id,message,created_at) VALUES ($1,$2,$3,$4)',
      [recipient, shipment.id, `Shipment ${shipment.tracking_no} is ${status}.`, timestamp],
    );
  }
}

export async function POST(request, { params }) {
  if (!sameOrigin(request)) return forbidden();
  const { path } = await params;
  const form = await request.formData();
  const user = await currentUser();
  const action = path.join('/');

  if (action === 'register') {
    const name = String(form.get('name') || '').trim();
    const email = String(form.get('email') || '').trim().toLowerCase();
    const username = String(form.get('username') || '').trim().toLowerCase();
    const password = String(form.get('password') || '');
    if (!name || name.length > 100 || email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || !/^[a-z0-9_.-]{3,32}$/.test(username) || password.length < 8 || password.length > 128)
      return go(request, '/register', 'Enter a name, valid email, username and password of 8–128 characters.');
    try {
      await query('INSERT INTO users (name,email,username,password_hash,role,created_at) VALUES ($1,$2,$3,$4,$5,$6)', [name, email, username, await hashPassword(password), 'customer', now()]);
    } catch (error) {
      if (error.code === '23505') return go(request, '/register', 'An account with that email or username already exists.');
      throw error;
    }
    return go(request, '/login', 'Your account is ready. Sign in to get started.');
  }
  if (action === 'login') {
    const email = String(form.get('email') || '').trim().toLowerCase();
    const password = String(form.get('password') || '');
    const result = await query('SELECT * FROM users WHERE email = $1 OR LOWER(username) = $1', [email]);
    const account = result.rows[0];
    if (!account || !['customer', 'admin', 'delivery_staff'].includes(account.role) || password.length > 128 || !await verifyPassword(password, account.password_hash)) return go(request, '/login', 'Incorrect email or password.');
    const token = newToken();
    await query("INSERT INTO sessions (token_hash,user_id,expires_at) VALUES ($1,$2,NOW() + INTERVAL '7 days')", [tokenHash(token), account.id]);
    const response = go(request, account.role === 'admin' ? '/admin' : account.role === 'delivery_staff' ? '/operations' : '/dashboard');
    response.cookies.set('swiftroute_session', token, { httpOnly: true, secure: process.env.NODE_ENV === 'production', sameSite: 'lax', path: '/', maxAge: 604800 });
    return response;
  }
  if (action === 'logout') {
    const token = request.cookies.get('swiftroute_session')?.value;
    if (token) await query('DELETE FROM sessions WHERE token_hash = $1', [tokenHash(token)]);
    const response = go(request, '/');
    response.cookies.set('swiftroute_session', '', { httpOnly: true, secure: process.env.NODE_ENV === 'production', sameSite: 'lax', path: '/', maxAge: 0 });
    return response;
  }
  if (!user) return go(request, '/login', 'Please sign in to continue.');
  if (action === 'ship') {
    if (!['customer', 'admin'].includes(user.role)) return forbidden();
    const data = bookingData(form);
    if (!data) return go(request, '/ship', 'Complete all fields, use valid phone numbers and enter a weight between 0.1 and 70 kg.');
    const owner = user.role === 'customer' ? user : (await query("SELECT id FROM users WHERE email = $1 AND role = 'customer'", [String(form.get('customer_email') || '').trim().toLowerCase()])).rows[0];
    if (!owner) return go(request, '/ship', 'Enter the email of an existing customer.');
    const date = new Date();
    const tracking = `SRL${date.toISOString().slice(0, 10).replaceAll('-', '')}${randomBytes(8).toString('hex').toUpperCase()}`;
    const eta = new Date(date.getTime() + (data.service === 'Express' ? 1 : 3) * 86400000).toISOString().slice(0, 10);
    const id = await transaction(async client => {
      const status = 'Pending';
      const values = [owner.id, tracking, ...SHIPMENT_FIELDS.map(field => data[field]), data.weight, data.service, status, now(), eta];
      const placeholders = values.map((_, index) => `$${index + 1}`).join(',');
      const result = await client.query(`INSERT INTO shipments (user_id,tracking_no,${SHIPMENT_FIELDS.join(',')},weight,service,status,created_at,estimated_delivery) VALUES (${placeholders}) RETURNING id`, values);
      await recordShipmentUpdate(client, { id: result.rows[0].id, tracking_no: tracking }, status,
        'Shipment created. Awaiting courier pickup.', user.id, owner.id !== user.id ? [owner.id] : []);
      return result.rows[0].id;
    });
    return go(request, `/shipment/${id}`, 'Your shipment has been booked successfully.');
  }
  if (action === 'notifications/read') {
    await query('UPDATE notifications SET read_at = $1 WHERE user_id = $2 AND read_at IS NULL', [now(), user.id]);
    return go(request, user.role === 'admin' ? '/admin' : user.role === 'delivery_staff' ? '/operations' : '/dashboard');
  }
  if (path[0] === 'inventory') {
    if (user.role !== 'admin') return forbidden();
    const quantityText = String(form.get('quantity') || '').trim();
    const quantity = Number(quantityText);
    if (!/^\d+$/.test(quantityText) || !Number.isSafeInteger(quantity) || quantity > 2147483647) return go(request, '/inventory', 'Quantity must be a whole number between 0 and 2147483647.');
    if (action === 'inventory/create') {
      const sku = String(form.get('sku') || '').trim().toUpperCase();
      const name = String(form.get('name') || '').trim();
      if (!/^[A-Z0-9._-]{1,64}$/.test(sku) || !name || name.length > 200) return go(request, '/inventory', 'Enter a valid SKU and item name.');
      try {
        await query('INSERT INTO inventory (sku,name,quantity,updated_at,updated_by) VALUES ($1,$2,$3,$4,$5)', [sku, name, quantity, now(), user.id]);
      } catch (error) {
        if (error.code === '23505') return go(request, '/inventory', 'An item with that SKU already exists.');
        throw error;
      }
      return go(request, '/inventory', 'Inventory item created.');
    }
    if (path.length === 3 && path[2] === 'update' && validId(path[1])) {
      const versionText = String(form.get('version') || '');
      if (!/^\d+$/.test(versionText) || !Number.isSafeInteger(Number(versionText)) || Number(versionText) > 2147483646) return go(request, '/inventory', 'Invalid inventory version.');
      const result = await query('UPDATE inventory SET quantity = $1, updated_at = $2, updated_by = $3, version = version + 1 WHERE id = $4 AND version = $5 RETURNING id', [quantity, now(), user.id, path[1], Number(versionText)]);
      return go(request, '/inventory', result.rowCount ? 'Inventory updated.' : 'Item not found or changed by another user; reload and try again.');
    }
    return missing();
  }
  if (path[0] === 'operations' && path[1] === 'shipment' && path.length === 4 && validId(path[2])) {
    const shipmentId = path[2];
    if (path[3] === 'edit') {
      if (user.role !== 'admin') return forbidden();
      const data = bookingData(form);
      if (!data) return go(request, `/shipment/${shipmentId}`, 'Please enter valid shipment details.');
      const values = [...SHIPMENT_FIELDS.map(field => data[field]), data.weight, data.service, shipmentId];
      const fields = [...SHIPMENT_FIELDS, 'weight', 'service'];
      const result = await query(`UPDATE shipments SET ${fields.map((field, index) => `${field} = $${index + 1}`).join(', ')}, estimated_delivery = (created_at::timestamp + CASE WHEN $${fields.length} = 'Express' THEN INTERVAL '1 day' ELSE INTERVAL '3 days' END)::date::text WHERE id = $${values.length} AND status NOT IN ('Delivered', 'Cancelled') RETURNING id`, values);
      return go(request, `/shipment/${shipmentId}`, result.rowCount ? 'Shipment details updated.' : 'Delivered or cancelled shipments cannot be edited.');
    }
    if (path[3] === 'cancel') {
      if (user.role !== 'admin') return forbidden();
      const outcome = await transaction(async client => {
        const shipment = (await client.query('SELECT * FROM shipments WHERE id = $1 FOR UPDATE', [shipmentId])).rows[0];
        if (!shipment) return 'missing';
        if (['Delivered', 'Cancelled'].includes(shipment.status)) return 'invalid';
        await client.query("UPDATE shipments SET status = 'Cancelled' WHERE id = $1", [shipmentId]);
        await recordShipmentUpdate(client, shipment, 'Cancelled', 'Order cancelled by operations.', user.id,
          [shipment.user_id, shipment.driver_id]);
        return 'updated';
      });
      if (outcome === 'missing') return missing();
      return go(request, '/operations', outcome === 'updated' ? 'Order cancelled.' : 'Delivered or cancelled orders cannot be cancelled.');
    }
    if (path[3] === 'assign') {
      if (user.role !== 'admin') return forbidden();
      const driverId = String(form.get('driver_id') || '');
      if (!validId(driverId)) return go(request, '/operations', 'Select a delivery staff member.');
      let outcome;
      try {
        outcome = await transaction(async client => {
          const shipment = (await client.query('SELECT * FROM shipments WHERE id = $1 FOR UPDATE', [shipmentId])).rows[0];
          if (!shipment) return 'missing';
          if (!['Pending', 'Booked'].includes(shipment.status) || shipment.driver_id) return 'invalid';
          const driver = (await client.query("SELECT id FROM users WHERE id = $1 AND role = 'delivery_staff' AND available = TRUE FOR UPDATE", [driverId])).rows[0];
          if (!driver) return 'unavailable';
          const busy = await client.query("SELECT id FROM shipments WHERE status IN ('Assigned', 'In Transit') AND driver_id = $1", [driverId]);
          if (busy.rowCount) return 'unavailable';
          await client.query("UPDATE shipments SET status = 'Assigned', driver_id = $1 WHERE id = $2", [driverId, shipmentId]);
          await recordShipmentUpdate(client, shipment, 'Assigned', 'Delivery staff assigned.', user.id,
            [shipment.user_id, Number(driverId)]);
          return 'updated';
        });
      } catch (error) { if (error.code === '23505') outcome = 'unavailable'; else throw error; }
      if (outcome === 'missing') return missing();
      return go(request, '/operations', outcome === 'updated' ? 'Shipment assigned.' : 'Shipment or delivery staff is unavailable.');
    }
    if (path[3] === 'status') {
      if (user.role !== 'delivery_staff') return forbidden();
      const status = String(form.get('status') || '');
      const outcome = await transaction(async client => {
        const shipment = (await client.query('SELECT * FROM shipments WHERE id = $1 FOR UPDATE', [shipmentId])).rows[0];
        if (!shipment) return 'missing';
        if (shipment.driver_id !== user.id) return 'forbidden';
        if (!((shipment.status === 'Assigned' && status === 'In Transit') || (shipment.status === 'In Transit' && status === 'Delivered'))) return 'invalid';
        await client.query('UPDATE shipments SET status = $1 WHERE id = $2', [status, shipmentId]);
        await recordShipmentUpdate(client, shipment, status, `Shipment status updated to ${status}.`, user.id,
          [shipment.user_id]);
        return 'updated';
      });
      if (outcome === 'missing') return missing();
      if (outcome === 'forbidden') return forbidden();
      return go(request, '/operations', outcome === 'updated' ? 'Shipment status updated.' : 'Invalid status transition.');
    }
  }
  if (path[0] === 'shipment' && path[2] === 'issues' && path.length === 3 && validId(path[1])) {
    const result = await query('SELECT id,user_id FROM shipments WHERE id = $1', [path[1]]);
    if (!result.rows[0]) return missing();
    if (user.role !== 'customer' || user.id !== result.rows[0].user_id) return forbidden();
    const type = String(form.get('issue_type') || '');
    const description = String(form.get('description') || '').trim();
    if (!ISSUE_TYPES.includes(type) || !description || description.length > 500) return go(request, `/shipment/${path[1]}`, 'Choose an issue type and provide a description of up to 500 characters.');
    await query('INSERT INTO shipment_issues (shipment_id,issue_type,description,status,created_at) VALUES ($1,$2,$3,$4,$5)', [path[1], type, description, 'Open', now()]);
    return go(request, `/shipment/${path[1]}`, 'Your issue has been reported to operations.');
  }
  if (path[0] === 'admin') {
    if (user.role !== 'admin') return forbidden();
    if (path[1] === 'shipment' && path[3] === 'status' && path.length === 4 && validId(path[2])) {
      const status = String(form.get('status') || '');
      const note = String(form.get('note') || '').trim();
      const outcome = await transaction(async client => {
        const shipment = (await client.query('SELECT id,status,user_id,tracking_no,driver_id FROM shipments WHERE id = $1 FOR UPDATE', [path[2]])).rows[0];
        if (!shipment) return 'missing';
        if (shipment.driver_id || !STATUS_FLOW[shipment.status]?.includes(status) || note.length > 200) return 'invalid';
        await client.query('UPDATE shipments SET status = $1 WHERE id = $2', [status, path[2]]);
        await recordShipmentUpdate(client, shipment, status, note || `Shipment status updated to ${status}.`, user.id,
          [shipment.user_id]);
        return 'updated';
      });
      if (outcome === 'missing') return missing();
      return go(request, '/admin', outcome === 'updated' ? 'Shipment status updated.' : 'That status transition or note is invalid.');
    }
    if (path[1] === 'issues' && path[3] === 'resolve' && path.length === 4 && validId(path[2])) {
      const resolution = String(form.get('resolution') || '').trim();
      if (!resolution || resolution.length > 500) return go(request, '/admin', 'Provide a resolution note of up to 500 characters.');
      const result = await query("UPDATE shipment_issues SET status = 'Resolved', resolution = $1, resolved_at = $2 WHERE id = $3 AND status = 'Open' RETURNING id", [resolution, now(), path[2]]);
      if (!result.rowCount) {
        const exists = await query('SELECT id FROM shipment_issues WHERE id = $1', [path[2]]);
        if (!exists.rowCount) return missing();
        return go(request, '/admin', 'This issue has already been resolved.');
      }
      return go(request, '/admin', 'Issue marked as resolved.');
    }
  }
  return missing();
}
