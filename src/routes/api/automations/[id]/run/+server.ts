import { json } from '@sveltejs/kit';
import { runNow } from '#lib/server/engine.js';
import type { RequestHandler } from './$types';

export const POST: RequestHandler = async ({ locals, params }) => {
	await runNow(locals.home!.id, Number(params.id));
	return json({ ok: true });
};
