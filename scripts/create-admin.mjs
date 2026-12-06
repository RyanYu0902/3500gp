import './env.mjs';
import { getPool } from '../lib/db.js';
import { hashPassword } from '../lib/security.js';
import { now } from '../lib/rules.js';

const name = (process.env.ADMIN_NAME || '').trim();
const email = (process.env.ADMIN_EMAIL || '').trim().toLowerCase();
const username = (process.env.ADMIN_USERNAME || '').trim().toLowerCase();
const password = process.env.ADMIN_PASSWORD || '';
if (!name || name.length > 100 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254 || !/^[a-z0-9_.-]{3,32}$/.test(username) || password.length < 12 || password.length > 128) {
  throw new Error('Set ADMIN_NAME, ADMIN_USERNAME, ADMIN_EMAIL and ADMIN_PASSWORD (12–128 characters).');
}
const pool = getPool();
try {
  await pool.query('INSERT INTO users (name,email,username,password_hash,role,created_at) VALUES ($1,$2,$3,$4,$5,$6)', [name, email, username, await hashPassword(password), 'admin', now()]);
  console.log('Administrator created.');
} finally { await pool.end(); }
