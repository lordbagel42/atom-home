import type { Handle, ServerInit } from '@sveltejs/kit/hooks';
import { redirect } from '@sveltejs/kit';
import { currentHome } from '#lib/server/auth.js';
import { migrateDatabase } from '#lib/server/db/index.js';
import { startEngine } from '#lib/server/engine.js';
import { startAllHubs } from '#lib/server/live.js';

export const init: ServerInit = async () => {
	await migrateDatabase();
	await startAllHubs();
	await startEngine();
};

const PUBLIC = ['/login', '/auth/'];

export const handle: Handle = async ({ event, resolve }) => {
	event.locals.home = await currentHome(event.cookies);
	const isPublic = PUBLIC.some((p) => event.url.pathname.startsWith(p));
	if (!event.locals.home && !isPublic) {
		if (event.url.pathname.startsWith('/api/'))
			return new Response('Sign in first', { status: 401 });
		redirect(303, '/login');
	}
	return resolve(event);
};
