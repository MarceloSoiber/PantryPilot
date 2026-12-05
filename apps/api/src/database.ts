import type { Pool } from 'pg';
import { ServiceUnavailableError } from './errors.js';

export interface DatabaseHealthChecker {
  check(): Promise<void>;
}

export async function checkDatabaseHealth(database: DatabaseHealthChecker): Promise<void> {
  try {
    await database.check();
  } catch {
    throw new ServiceUnavailableError();
  }
}

export function createPostgresHealthChecker(
  pool: Pool,
): DatabaseHealthChecker {
  return {
    async check(): Promise<void> {
      await pool.query('SELECT 1');
    },
  };
}
