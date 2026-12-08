import { and, eq } from 'drizzle-orm';
import { z } from 'zod';
import {
	automationSpecSchema,
	checkCommand,
	roles,
	templateKey,
	widgetSchema,
	type AutomationSpec,
	type Comparison
} from '#lib/model.js';
import type { Home } from './auth';
import { db } from './db';
import { automations, devicePrefs, homes, rooms, templates } from './db/schema';
import { reloadAutomations } from './engine';
import type { HomeHub } from './live';

const deviceId = z.number().int().describe('Atom device id');
const roomName = z.string().trim().min(1).max(40);

/**
 * Every change to a home's setup, from the editor or the assistant, is one of these.
 * They are checked against the devices that exist before anything is written.
 */
export const opSchema = z.discriminatedUnion('op', [
	z.object({ op: z.literal('createRoom'), name: roomName }),
	z.object({ op: z.literal('renameRoom'), room: roomName, name: roomName }),
	z.object({
		op: z.literal('deleteRoom'),
		room: roomName.describe('Devices in it become unassigned')
	}),
	z.object({
		op: z.literal('placeDevice'),
		deviceId,
		room: roomName.nullable().describe('Room name, created if missing; null to unassign')
	}),
	z.object({
		op: z.literal('renameDevice'),
		deviceId,
		label: z.string().trim().max(60).nullable()
	}),
	z.object({
		op: z.literal('setDashboard'),
		deviceId: deviceId.describe(
			'Any device of the template; every device with the same components shares it'
		),
		widgets: z.array(widgetSchema).max(40)
	}),
	z.object({
		op: z.literal('createAutomation'),
		name: z.string().trim().min(1).max(80),
		enabled: z.boolean(),
		spec: automationSpecSchema
	}),
	z.object({
		op: z.literal('updateAutomation'),
		id: z.number().int(),
		name: z.string().trim().min(1).max(80).optional(),
		enabled: z.boolean().optional(),
		spec: automationSpecSchema.optional()
	}),
	z.object({ op: z.literal('deleteAutomation'), id: z.number().int() }),
	z.object({
		op: z.literal('setLocation'),
		latitude: z.number().min(-90).max(90),
		longitude: z.number().min(-180).max(180),
		timezone: z.string().describe('IANA time zone, such as America/Boise')
	})
]);
export type Op = z.infer<typeof opSchema>;
export const opsSchema = z.array(opSchema).min(1).max(50);

/** Finds what would go wrong applying `ops`, without writing anything. */
export async function checkOps(home: Home, hub: HomeHub, ops: Op[]): Promise<string[]> {
	await hub.whenReady();
	const errors: string[] = [];
	const roomNames = new Set(
		(await db.select().from(rooms).where(eq(rooms.homeId, home.id))).map((r) =>
			r.name.toLowerCase()
		)
	);
	const automationIds = new Set(
		(
			await db
				.select({ id: automations.id })
				.from(automations)
				.where(eq(automations.homeId, home.id))
		).map((a) => a.id)
	);

	const needDevice = (where: string, id: number) => {
		if (!hub.device(id)) errors.push(`${where}: there is no device ${id}`);
		return hub.device(id);
	};
	const needComponent = (where: string, id: number, name: string) => {
		if (!needDevice(where, id)) return undefined;
		const component = hub.component(id, name);
		if (!component) {
			const names = hub.device(id)!.components.map((c) => c.name);
			errors.push(
				`${where}: device ${id} has no component "${name}" (it has ${names.join(', ') || 'none'})`
			);
		}
		return component;
	};
	const needRole = (where: string, c: Pick<Comparison, 'deviceId' | 'component' | 'role'>) => {
		const component = needComponent(where, c.deviceId, c.component);
		if (component && !roles(component).includes(c.role))
			errors.push(
				`${where}: ${c.component} has no "${c.role}" state (it has ${roles(component).join(', ')})`
			);
	};
	const checkSpec = (where: string, spec: AutomationSpec) => {
		if (spec.when.type === 'device') needRole(`${where} trigger`, spec.when);
		if (spec.when.type === 'sun' && (home.latitude === null || home.longitude === null))
			if (!ops.some((o) => o.op === 'setLocation'))
				errors.push(`${where}: sunrise and sunset need the home's location first`);
		spec.onlyIf.forEach((c, i) => needRole(`${where} condition ${i + 1}`, c));
		spec.actions.forEach((action, i) => {
			if (action.type !== 'control') return;
			const component = needComponent(
				`${where} action ${i + 1}`,
				action.deviceId,
				action.component
			);
			const problem = component && checkCommand(component, action.command);
			if (problem) errors.push(`${where} action ${i + 1}: ${problem}`);
		});
	};

	ops.forEach((op, i) => {
		const where = `Change ${i + 1} (${op.op})`;
		switch (op.op) {
			case 'createRoom':
				if (roomNames.has(op.name.toLowerCase()))
					errors.push(`${where}: a room called ${op.name} already exists`);
				roomNames.add(op.name.toLowerCase());
				break;
			case 'renameRoom':
				if (!roomNames.has(op.room.toLowerCase()))
					errors.push(`${where}: there is no room called ${op.room}`);
				roomNames.delete(op.room.toLowerCase());
				roomNames.add(op.name.toLowerCase());
				break;
			case 'deleteRoom':
				if (!roomNames.has(op.room.toLowerCase()))
					errors.push(`${where}: there is no room called ${op.room}`);
				roomNames.delete(op.room.toLowerCase());
				break;
			case 'placeDevice':
				needDevice(where, op.deviceId);
				if (op.room) roomNames.add(op.room.toLowerCase());
				break;
			case 'renameDevice':
				needDevice(where, op.deviceId);
				break;
			case 'setDashboard': {
				const device = needDevice(where, op.deviceId);
				if (!device) break;
				if (device.components.length === 0)
					errors.push(`${where}: device ${op.deviceId} has not announced any components`);
				op.widgets.forEach((w, j) => {
					const component = device.components.find((c) => c.name === w.component);
					if (!component)
						return void errors.push(`${where} widget ${j + 1}: no component "${w.component}"`);
					if (w.kind !== 'control' && (!w.role || !roles(component).includes(w.role)))
						errors.push(
							`${where} widget ${j + 1}: pick one of ${roles(component).join(', ')} as the role`
						);
				});
				if (new Set(op.widgets.map((w) => w.id)).size !== op.widgets.length)
					errors.push(`${where}: widget ids must be unique`);
				break;
			}
			case 'createAutomation':
				checkSpec(`${where} "${op.name}"`, op.spec);
				break;
			case 'updateAutomation':
				if (!automationIds.has(op.id)) errors.push(`${where}: there is no automation ${op.id}`);
				if (op.spec) checkSpec(where, op.spec);
				break;
			case 'deleteAutomation':
				if (!automationIds.has(op.id)) errors.push(`${where}: there is no automation ${op.id}`);
				break;
			case 'setLocation':
				try {
					new Intl.DateTimeFormat('en', { timeZone: op.timezone });
				} catch {
					errors.push(`${where}: ${op.timezone} is not a time zone`);
				}
				break;
		}
	});
	return errors;
}

export class OpsError extends Error {
	constructor(readonly errors: string[]) {
		super(errors.join('\n'));
	}
}

/** Checks and applies a batch together: either every change lands or none does. */
export async function applyOps(home: Home, hub: HomeHub, ops: Op[]) {
	const errors = await checkOps(home, hub, ops);
	if (errors.length) throw new OpsError(errors);

	await db.transaction(async (tx) => {
		const findRoom = async (name: string) =>
			(await tx.select().from(rooms).where(eq(rooms.homeId, home.id))).find(
				(r) => r.name.toLowerCase() === name.toLowerCase()
			);
		const createRoom = async (name: string) => {
			const count = (await tx.select().from(rooms).where(eq(rooms.homeId, home.id))).length;
			const [room] = await tx
				.insert(rooms)
				.values({ homeId: home.id, name, position: count })
				.returning();
			return room;
		};
		const setPrefs = (id: number, values: Partial<typeof devicePrefs.$inferInsert>) =>
			tx
				.insert(devicePrefs)
				.values({ homeId: home.id, deviceId: id, ...values })
				.onConflictDoUpdate({ target: [devicePrefs.homeId, devicePrefs.deviceId], set: values });

		for (const op of ops) {
			switch (op.op) {
				case 'createRoom':
					await createRoom(op.name);
					break;
				case 'renameRoom': {
					const room = await findRoom(op.room);
					await tx.update(rooms).set({ name: op.name }).where(eq(rooms.id, room!.id));
					break;
				}
				case 'deleteRoom': {
					const room = await findRoom(op.room);
					await tx
						.update(devicePrefs)
						.set({ roomId: null })
						.where(eq(devicePrefs.roomId, room!.id));
					await tx.delete(rooms).where(eq(rooms.id, room!.id));
					break;
				}
				case 'placeDevice': {
					const room = op.room ? ((await findRoom(op.room)) ?? (await createRoom(op.room))) : null;
					await setPrefs(op.deviceId, { roomId: room?.id ?? null });
					break;
				}
				case 'renameDevice':
					await setPrefs(op.deviceId, { label: op.label || null });
					break;
				case 'setDashboard': {
					const device = hub.device(op.deviceId)!;
					const key = templateKey(device.components);
					await tx
						.insert(templates)
						.values({ homeId: home.id, key, name: device.name, widgets: op.widgets })
						.onConflictDoUpdate({
							target: [templates.homeId, templates.key],
							set: { widgets: op.widgets }
						});
					break;
				}
				case 'createAutomation':
					await tx
						.insert(automations)
						.values({ homeId: home.id, name: op.name, enabled: op.enabled, spec: op.spec });
					break;
				case 'updateAutomation': {
					const set: Partial<typeof automations.$inferInsert> = {};
					if (op.name !== undefined) set.name = op.name;
					if (op.enabled !== undefined) set.enabled = op.enabled;
					if (op.spec !== undefined) set.spec = op.spec;
					if (Object.keys(set).length)
						await tx
							.update(automations)
							.set(set)
							.where(and(eq(automations.id, op.id), eq(automations.homeId, home.id)));
					break;
				}
				case 'deleteAutomation':
					await tx
						.delete(automations)
						.where(and(eq(automations.id, op.id), eq(automations.homeId, home.id)));
					break;
				case 'setLocation':
					await tx
						.update(homes)
						.set({ latitude: op.latitude, longitude: op.longitude, timezone: op.timezone })
						.where(eq(homes.id, home.id));
					break;
			}
		}
	});

	await reloadAutomations(home.id);
}
