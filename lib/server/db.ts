import { readFile, readdir, mkdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import { Pool } from 'pg';
import { PGlite } from '@electric-sql/pglite';

export interface Queryable {
  query<T>(sql: string, values?: unknown[]): Promise<{ rows: T[] }>;
}
interface Database extends Queryable {
  transaction<T>(work: (client: Queryable) => Promise<T>): Promise<T>;
}

const runtime = globalThis as typeof globalThis & { bingoDatabase?: Promise<Database> };

export function database() {
  runtime.bingoDatabase ??= openDatabase().catch((error: unknown) => {
    delete runtime.bingoDatabase;
    throw error;
  });
  return runtime.bingoDatabase;
}

async function openDatabase(): Promise<Database> {
  const url = process.env.DATABASE_URL;
  if (url) {
    const pool = new Pool({ connectionString: url, max: 4, connectionTimeoutMillis: 6000 });
    const queryable = (client: Pick<Pool, 'query'>): Queryable => ({
      async query<T>(sql: string, values?: unknown[]) {
        const result = await client.query(sql, values);
        return { rows: result.rows as T[] };
      },
    });
    return {
      ...queryable(pool),
      async transaction<T>(work: (client: Queryable) => Promise<T>) {
        const connection = await pool.connect();
        try {
          await connection.query('BEGIN');
          const result = await work(queryable(connection));
          await connection.query('COMMIT');
          return result;
        } catch (error) {
          await connection.query('ROLLBACK');
          throw error;
        } finally {
          connection.release();
        }
      },
    };
  }

  if (process.env.VERCEL === '1') throw new Error('DATABASE_URL is required for hosted deployments.');
  const directory = resolve(/* turbopackIgnore: true */ process.env.BINGO_DATA_DIR || '.local/postgres');
  await mkdir(directory, { recursive: true });
  const client = await PGlite.create(directory);
  const migrationFolder = resolve('supabase/migrations');
  const migrations = (await readdir(migrationFolder)).filter((entry) => entry.endsWith('.sql')).sort();
  for (const migration of migrations) await client.exec(await readFile(resolve(migrationFolder, migration), 'utf8'));
  await client.query('select bingo.settle_due()');
  setInterval(() => {
    void client.query('select bingo.settle_due()').catch((error: unknown) => console.error('Local bingo settlement failed', error));
  }, 60_000).unref();
  return client;
}
