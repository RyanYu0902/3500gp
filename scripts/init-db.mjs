import './env.mjs';
import fs from 'node:fs/promises';
import { getPool } from '../lib/db.js';

const pool = getPool();
try {
  await pool.query(await fs.readFile(new URL('../lib/schema.sql', import.meta.url), 'utf8'));
  console.log('Database schema is ready.');
} finally {
  await pool.end();
}
