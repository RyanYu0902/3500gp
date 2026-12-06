import { cookies } from 'next/headers';
import { query } from './db.js';
import { tokenHash } from './security.js';

export async function currentUser() {
  const token = (await cookies()).get('swiftroute_session')?.value;
  if (!token || !/^[A-Za-z0-9_-]{43}$/.test(token)) return null;
  const result = await query('SELECT users.id, users.name, users.email, users.role FROM sessions JOIN users ON users.id = sessions.user_id WHERE sessions.token_hash = $1 AND sessions.expires_at > NOW()', [tokenHash(token)]);
  const user = result.rows[0];
  return user && ['customer', 'admin', 'delivery_staff'].includes(user.role) ? user : null;
}
