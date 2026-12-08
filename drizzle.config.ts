import { defineConfig } from 'drizzle-kit';

process.env.DATABASE_URL ??= 'file:data/home.db';

export default defineConfig({
	schema: './src/lib/server/db/schema.ts',
	dialect: 'sqlite',
	out: './drizzle',
	dbCredentials: { url: process.env.DATABASE_URL },
	verbose: true,
	strict: true
});
