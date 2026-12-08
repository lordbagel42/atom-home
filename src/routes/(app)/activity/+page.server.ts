import { desc, eq } from 'drizzle-orm';
import { db } from '#lib/server/db/index.js';
import { automations, notifications } from '#lib/server/db/schema.js';
import { recentRuns } from '#lib/server/engine.js';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals, depends }) => {
	depends('app:runs');
	const home = locals.home!;
	const [notes, runs, names] = await Promise.all([
		db
			.select()
			.from(notifications)
			.where(eq(notifications.homeId, home.id))
			.orderBy(desc(notifications.id))
			.limit(50),
		recentRuns(home.id, 50),
		db
			.select({ id: automations.id, name: automations.name })
			.from(automations)
			.where(eq(automations.homeId, home.id))
	]);
	await db.update(notifications).set({ read: true }).where(eq(notifications.homeId, home.id));
	return {
		notifications: notes.map((n) => ({ ...n, at: n.createdAt.getTime() })),
		runs: runs.map((r) => ({
			...r,
			at: r.createdAt.getTime(),
			name: names.find((n) => n.id === r.automationId)?.name ?? 'Deleted automation'
		}))
	};
};
