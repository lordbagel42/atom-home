import { and, count, desc, eq } from 'drizzle-orm';
import { assistantEnabled } from '#lib/server/agent.js';
import { db } from '#lib/server/db/index.js';
import { automations, notifications, proposals, rooms, templates } from '#lib/server/db/schema.js';
import { deviceViews } from '#lib/server/views.js';
import type { LayoutServerLoad } from './$types';

export const load: LayoutServerLoad = async ({ locals, depends }) => {
	depends('app:home');
	const home = locals.home!;
	const [devices, roomList, templateList, proposal, unread, automationList] = await Promise.all([
		deviceViews(home),
		db
			.select({ id: rooms.id, name: rooms.name })
			.from(rooms)
			.where(eq(rooms.homeId, home.id))
			.orderBy(rooms.position, rooms.id),
		db
			.select({ key: templates.key, widgets: templates.widgets })
			.from(templates)
			.where(eq(templates.homeId, home.id)),
		db.query.proposals.findFirst({
			where: and(eq(proposals.homeId, home.id), eq(proposals.status, 'pending')),
			orderBy: desc(proposals.id)
		}),
		db
			.select({ n: count() })
			.from(notifications)
			.where(and(eq(notifications.homeId, home.id), eq(notifications.read, false))),
		db
			.select({ id: automations.id, name: automations.name })
			.from(automations)
			.where(eq(automations.homeId, home.id))
	]);

	return {
		home: {
			name: home.name,
			timezone: home.timezone,
			latitude: home.latitude,
			longitude: home.longitude
		},
		devices,
		rooms: roomList,
		templates: templateList,
		assistantEnabled,
		proposal: proposal ? { id: proposal.id, summary: proposal.summary, ops: proposal.ops } : null,
		unread: unread[0]?.n ?? 0,
		automationNames: automationList
	};
};
