import { error } from '@sveltejs/kit';
import { ask, assistantEnabled, forget } from '#lib/server/agent.js';
import type { RequestHandler } from './$types';

export const POST: RequestHandler = async ({ locals, request }) => {
	if (!assistantEnabled)
		error(503, 'The assistant is off: set AI_GATEWAY_API_KEY or AGENT_BASE_URL.');
	const { message } = (await request.json()) as { message?: string };
	if (!message?.trim()) error(400, 'Say something');
	return new Response(await ask(locals.home!.id, message.trim().slice(0, 4000)), {
		headers: { 'content-type': 'application/x-ndjson', 'cache-control': 'no-store' }
	});
};

export const DELETE: RequestHandler = async ({ locals }) => {
	await forget(locals.home!.id);
	return new Response(null, { status: 204 });
};
