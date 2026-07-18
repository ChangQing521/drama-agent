import knex from 'knex';
import path from 'path';
import fs from 'fs';
import os from 'os';

/**
 * Create an isolated test database in the OS temp directory.
 * Each call produces a unique DB file so test files don't collide.
 */
export function createTestDb() {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'drama-test-'));
  const dbPath = path.join(tmpDir, 'test.db');

  const db = knex({
    client: 'better-sqlite3',
    connection: { filename: dbPath },
    useNullAsDefault: true,
    migrations: {
      directory: path.join(__dirname, '..', 'db', 'migrations'),
    },
    seeds: {
      directory: path.join(__dirname, '..', 'db', 'seeds'),
    },
  });

  return { db, dbPath, tmpDir };
}

/**
 * Clean up a test database: destroy connection and remove temp files.
 */
export async function destroyTestDb(db: knex.Knex, tmpDir: string) {
  await db.destroy();
  try {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  } catch {
    // ignore cleanup errors
  }
}
