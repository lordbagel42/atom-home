import { json } from '@sveltejs/kit';
import { hubFor } from '#lib/server/live.js';
import { applyOps, OpsError, opsSchema } from '#lib/server/ops.js';
import type { RequestHandler } from './$types';

/** The editor's way to change the home: the same checked operations the assistant proposes. */
export const POST: RequestHandler = async ({ locals, request }) => {
	const input = opsSchema.safeParse(((await request.json()) as { ops?: unknown }).ops);
	if (!input.success) {
		return json(
			{ ok: false, errors: input.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`) },
			{ status: 422 }
		);
	}
	try {
		await applyOps(locals.home!, hubFor(locals.home!), input.data);
		return json({ ok: true });
	} catch (e) {
		if (e instanceof OpsError) return json({ ok: false, errors: e.errors }, { status: 422 });
		throw e;
	}
};
