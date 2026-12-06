import { createHash, randomBytes, scrypt as scryptCallback, pbkdf2 as pbkdf2Callback, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';

const scrypt = promisify(scryptCallback);
const pbkdf2 = promisify(pbkdf2Callback);
export const tokenHash = token => createHash('sha256').update(token).digest('hex');
export const newToken = () => randomBytes(32).toString('base64url');

export async function hashPassword(password) {
  const salt = randomBytes(16).toString('hex');
  const hash = await scrypt(password, salt, 64);
  return `scrypt$${salt}$${hash.toString('hex')}`;
}
export async function verifyPassword(password, stored) {
  const parts = stored.split('$');
  let actual;
  if (parts[0] === 'scrypt' && parts.length === 3) {
    actual = await scrypt(password, parts[1], 64);
  } else if (/^pbkdf2:sha256:\d+$/.test(parts[0]) && parts.length === 3) {
    const iterations = Number(parts[0].split(':')[2]);
    if (iterations < 1 || iterations > 2000000) return false;
    actual = await pbkdf2(password, parts[1], iterations, 32, 'sha256');
  } else return false;
  const expected = Buffer.from(parts[2], 'hex');
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}

export function sameOrigin(request) {
  const origin = request.headers.get('origin');
  const configured = process.env.APP_ORIGIN;
  if (process.env.NODE_ENV === 'production' && (!configured || !configured.startsWith('https://'))) return false;
  try {
    const allowed = new URL(configured || request.url);
    return origin === allowed.origin && (!configured || configured === allowed.origin);
  } catch {
    return false;
  }
}
