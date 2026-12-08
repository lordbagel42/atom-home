import { error, json } from '@sveltejs/kit';
import { and, eq } from 'drizzle-orm';
import { db } from '#lib/server/db/index.js';
import { proposals } from '#lib/server/db/schema.js';
import { hubFor } from '#lib/server/live.js';
import { applyOps, OpsError } from '#lib/server/ops.js';
import type { RequestHandler } from './$types';

export const POST: RequestHandler = async ({ locals, params, request }) => {
	const home = locals.home!;
	const where = and(
		eq(proposals.id, Number(params.id)),
		eq(proposals.homeId, home.id),
		eq(proposals.status, 'pending')
	);
	const proposal = await db.query.proposals.findFirst({ where });
	if (!proposal) error(404, 'This proposal was already applied or discarded');

	const { action } = (await request.json()) as { action: 'apply' | 'discard' };
	if (action === 'discard') {
		await db.update(proposals).set({ status: 'discarded' }).where(where);
		return json({ ok: true });
	}
	try {
		await applyOps(home, hubFor(home), proposal.ops);
		await db.update(proposals).set({ status: 'applied' }).where(where);
		return json({ ok: true });
	} catch (e) {
		const errors = e instanceof OpsError ? e.errors : [(e as Error).message];
		await db
			.update(proposals)
			.set({ status: 'failed', error: errors.join('\n') })
			.where(where);
		return json({ ok: false, errors }, { status: 422 });
	}
};
