import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { query } from '../../lib/db.js';
import { currentUser } from '../../lib/session.js';
import { Message, Notifications, PageHeading, Status } from '../../components/ui.js';
import { ShipmentSearch } from '../../components/ShipmentSearch.js';
import { OrderSummary } from '../../components/OrderSummary.js';

export default async function Operations({ searchParams }) {
  const user = await currentUser();
  if (!user) redirect('/login');
  if (!['admin', 'delivery_staff'].includes(user.role)) notFound();
  const params = await searchParams;
  const search = typeof params.search === 'string' ? params.search.trim().slice(0, 100) : '';
  const status = typeof params.status === 'string' ? params.status.slice(0, 30) : '';
  const driverId = user.role === 'delivery_staff' ? user.id : null;
  const shipments = (await query("SELECT * FROM shipments WHERE ($1::integer IS NULL OR driver_id = $1) AND ($2 = '' OR tracking_no ILIKE '%' || $2 || '%' OR origin ILIKE '%' || $2 || '%' OR destination ILIKE '%' || $2 || '%') AND ($3 = '' OR status = $3) ORDER BY id DESC", [driverId, search, status])).rows;
  const counts = (await query('SELECT status, COUNT(*) AS count FROM shipments WHERE ($1::integer IS NULL OR driver_id = $1) GROUP BY status ORDER BY status', [driverId])).rows;
  const drivers = user.role === 'delivery_staff' ? [] : (await query("SELECT id, name FROM users WHERE role = 'delivery_staff' AND available = TRUE AND NOT EXISTS (SELECT 1 FROM shipments WHERE driver_id = users.id AND status IN ('Assigned', 'In Transit')) ORDER BY name")).rows;
  const notifications = (await query('SELECT * FROM notifications WHERE user_id = $1 ORDER BY id DESC LIMIT 20', [user.id])).rows;
  return <section className="page-section"><div className="container"><PageHeading kicker="OPERATIONS WORKSPACE" title="Manage" emphasis="orders." description={user.role === 'delivery_staff' ? 'Your assigned deliveries.' : 'Create, edit, cancel and assign orders.'}/><Message value={params.message}/><Notifications notifications={notifications}/><OrderSummary counts={counts}/>{user.role === 'admin' && <p><Link className="button button-dark" href="/ship">Create order ↗</Link> <Link href="/admin">Admin dashboard and issues</Link> · <Link href="/inventory">Inventory</Link></p>}<div className="table-card"><ShipmentSearch search={search} status={status}/><div className="table-scroll"><table><thead><tr><th>TRACKING / ROUTE</th><th>STATUS</th><th>ACTION</th></tr></thead><tbody>{shipments.map(shipment => <tr key={shipment.id}><td><Link href={`/shipment/${shipment.id}`}>{shipment.tracking_no}</Link><span className="table-sub">{shipment.origin} → {shipment.destination}</span></td><td><Status value={shipment.status}/></td><td>{user.role === 'admin' && !['Cancelled', 'Delivered'].includes(shipment.status) && <><Link href={`/shipment/${shipment.id}/edit`}>Edit order</Link><form method="post" action={`/api/operations/shipment/${shipment.id}/cancel`}><button className="button button-small button-dark">Cancel order</button></form>{['Pending', 'Booked'].includes(shipment.status) && !shipment.driver_id && <form className="update-form" method="post" action={`/api/operations/shipment/${shipment.id}/assign`}><label>Delivery staff<select name="driver_id" required defaultValue=""><option value="">Select staff</option>{drivers.map(driver => <option key={driver.id} value={driver.id}>{driver.name}</option>)}</select></label><button className="button button-dark">Assign</button></form>}</>}{user.role === 'delivery_staff' && ['Assigned', 'In Transit'].includes(shipment.status) && <form method="post" action={`/api/operations/shipment/${shipment.id}/status`}><input type="hidden" name="status" value={shipment.status === 'Assigned' ? 'In Transit' : 'Delivered'}/><button className="button button-dark">Mark {shipment.status === 'Assigned' ? 'In Transit' : 'Delivered'}</button></form>}</td></tr>)}</tbody></table></div>{!shipments.length && <p>No matching orders.</p>}</div></div></section>;
}
