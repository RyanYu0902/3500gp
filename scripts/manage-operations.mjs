import './env.mjs';
import { getPool } from '../lib/db.js';
import { hashPassword } from '../lib/security.js';
import { now } from '../lib/rules.js';

const [action, ...args] = process.argv.slice(2);
const pool = getPool();
try {
  if (action === 'staff') {
    const [role, username, email, ...nameParts] = args;
    const name = nameParts.join(' ').trim();
    const password = process.env.STAFF_PASSWORD || '';
    if (role !== 'delivery_staff' || !/^[a-z0-9_.-]{3,32}$/.test(username || '') || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email || '') || email.length > 254 || !name || name.length > 100 || password.length < 12 || password.length > 128) throw new Error('Use staff delivery_staff <lowercase-username> <email> <name> and set STAFF_PASSWORD to 12–128 characters.');
    await pool.query('INSERT INTO users (name,email,username,password_hash,role,created_at) VALUES ($1,$2,$3,$4,$5,$6)', [name, email.toLowerCase(), username, await hashPassword(password), role, now()]);
    console.log('Staff account created.');
  } else if (action === 'availability') {
    const [type, identifier, available] = args;
    if (type !== 'delivery_staff' || !identifier || !['true', 'false'].includes(available)) throw new Error('Use availability delivery_staff <username> <true|false>.');
    const result = await pool.query("UPDATE users SET available = $1 WHERE username = $2 AND role = 'delivery_staff'", [available === 'true', identifier.toLowerCase()]);
    if (!result.rowCount) throw new Error('Delivery staff not found.');
    console.log('Availability updated. Existing assignments are unchanged.');
  } else throw new Error('Use staff or availability. See README for examples.');
} finally { await pool.end(); }
