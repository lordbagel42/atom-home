import { error, json } from '@sveltejs/kit';
import { z } from 'zod';
import { checkCommand } from '#lib/model.js';
import { hubFor } from '#lib/server/live.js';
import type { RequestHandler } from './$types';

const body = z.object({
	deviceId: z.number().int(),
	component: z.string(),
	command: z.string().max(80)
});

export const POST: RequestHandler = async ({ locals, request }) => {
	const input = body.safeParse(await request.json());
	if (!input.success) error(400, 'Send deviceId, component, and command');
	const hub = hubFor(locals.home!);
	const component = hub.component(input.data.deviceId, input.data.component);
	if (!component) error(404, 'No such component');
	const problem = checkCommand(component, input.data.command);
	if (problem) return json({ ok: false, error: problem }, { status: 422 });

	try {
		const result = await hub.atom.functions.call(
			input.data.deviceId,
			component.function!,
			input.data.command,
			{ timeout_ms: 8000 }
		);
		if (result.error) return json({ ok: false, error: result.error }, { status: 422 });
		return json({ ok: true, value: result.return_value });
	} catch (e) {
		return json({ ok: false, error: (e as Error).message }, { status: 502 });
	}
};
