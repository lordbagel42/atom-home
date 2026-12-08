import { error, json } from '@sveltejs/kit';
import { history } from '#lib/server/live.js';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = async ({ locals, url }) => {
	const deviceId = Number(url.searchParams.get('device'));
	const key = url.searchParams.get('key');
	const hours = Math.min(Math.max(Number(url.searchParams.get('hours') ?? 24), 1), 24 * 90);
	if (!Number.isInteger(deviceId) || !key) error(400, 'Send device and key');
	return json(await history(locals.home!.id, deviceId, key, hours));
};
