import knex from 'knex';
import path from 'path';
import { loadAppConfig } from '../config/AppConfig';

// Resolve to monorepo root: apps/server/src/db -> ../../..
const PROJECT_ROOT = path.resolve(__dirname, '..', '..', '..', '..');
const DB_PATH = loadAppConfig().storage?.databasePath || path.join(PROJECT_ROOT, 'data', 'drama.db');

let db = knex({
  client: 'better-sqlite3',
  connection: {
    filename: DB_PATH,
  },
  useNullAsDefault: true,
  migrations: {
    directory: path.join(__dirname, 'migrations'),
  },
  seeds: {
    directory: path.join(__dirname, 'seeds'),
  },
});

/**
 * Replace the global db instance (used by tests to inject an isolated database).
 */
export function setDb(instance: knex.Knex) {
  db = instance;
}

export default db;
