import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { createClient } from '@libsql/client';
import { drizzle } from 'drizzle-orm/libsql';
import { migrate } from 'drizzle-orm/libsql/migrator';
import { DATABASE_URL } from '$app/env/private';
import * as schema from './schema';

if (!DATABASE_URL) throw new Error('DATABASE_URL is not set');
if (DATABASE_URL.startsWith('file:'))
	mkdirSync(dirname(DATABASE_URL.slice(5)), { recursive: true });

const client = createClient({ url: DATABASE_URL });

export const db = drizzle(client, { schema });

export async function migrateDatabase() {
	await client.execute('pragma journal_mode = wal');
	await client.execute('pragma foreign_keys = on');
	await migrate(db, { migrationsFolder: 'drizzle' });
}
