import { desc, eq } from 'drizzle-orm';
import { db } from '#lib/server/db/index.js';
import { automations } from '#lib/server/db/schema.js';
import { recentRuns } from '#lib/server/engine.js';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals, depends }) => {
	depends('app:runs');
	const home = locals.home!;
	const [list, runs] = await Promise.all([
		db
			.select()
			.from(automations)
			.where(eq(automations.homeId, home.id))
			.orderBy(desc(automations.id)),
		recentRuns(home.id, 200)
	]);
	return {
		automations: list.map((a) => {
			const last = runs.find((r) => r.automationId === a.id);
			return { ...a, lastRun: last ? { at: last.createdAt.getTime(), status: last.status } : null };
		})
	};
};
