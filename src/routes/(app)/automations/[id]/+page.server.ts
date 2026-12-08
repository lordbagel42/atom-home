import { error } from '@sveltejs/kit';
import { and, eq } from 'drizzle-orm';
import { db } from '#lib/server/db/index.js';
import { automations } from '#lib/server/db/schema.js';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals, params }) => {
	const automation = await db.query.automations.findFirst({
		where: and(eq(automations.id, Number(params.id)), eq(automations.homeId, locals.home!.id))
	});
	if (!automation) error(404, 'No such automation');
	return { automation };
};
