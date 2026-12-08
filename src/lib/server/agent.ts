import { createFxAgent, type FxAgentTool } from 'libfx';
import { local } from 'libfx/durable-local';
import { eq } from 'drizzle-orm';
import { z } from 'zod';
import {
	AGENT_API_KEY,
	AGENT_BASE_URL,
	AGENT_MODEL,
	AGENT_SESSIONS_DIR,
	AI_GATEWAY_API_KEY
} from '$app/env/private';
import { formatValue, readState, roles, templateKey } from '#lib/model.js';
import { db } from './db';
import { agentThreads, automations, devicePrefs, homes, proposals, rooms } from './db/schema';
import { localParts, recentRuns } from './engine';
import { hubFor } from './live';
import { checkOps, opsSchema } from './ops';

const INSTRUCTIONS = `You set up a smart home in Atom Home, a no-code app on top of the Atom IoT platform.

You never change anything directly. Read the home with home_overview, then turn the request into changes and send them with propose_changes. The person sees your changes as a card with Apply and Discard, and nothing happens until they press Apply. Say what you proposed in one or two sentences and do not claim it is done.

How a home works:
- Devices announce components. Each component has a name, a type, states (role -> current value) and, when it can be controlled, a command it accepts.
- Automations have one trigger (time, sun, device state, or manual for scenes), optional conditions (onlyIf) that must all hold, an optional daily window (between), actions run in order, and a cooldown. Use cooldownSeconds 60 unless asked otherwise. Device triggers fire once when the comparison becomes true; use forSeconds to require it to stay true.
- Days are 0 = Sunday to 6 = Saturday. Times are 24-hour HH:MM in the home's time zone.
- Sunrise and sunset need the home's location; if it is missing, ask for the city or add setLocation if the person gave it.
- Dashboards belong to every device with the same components. setDashboard replaces the whole widget list, so start from the current one.

Commands each component type accepts (plain text):
- switch: on, off, toggle
- light: on, off, toggle, a brightness like 40%, a color like #ff8800 or warm, an effect from its options; words combine, e.g. "#ff8800 40%"
- fan: on, off, a speed like 60%, or low, medium, high
- thermostat: a mode from its options (off, heat, cool, auto) and/or a target like 21.5
- cover, valve: open, close, stop, or a position 0-100
- servo: min, max, center, +N, -N, or an angle in its range
- buzzer: a pattern from its options, a number of beeps, or off
- counter: reset
- state: by its kind (true/false, a number, text, or one of its options)
Sensors, binary sensors, batteries, and triggers are read-only.

If propose_changes returns errors, fix them and call it again. If the request is ambiguous (which light? what time?), ask one short question instead of guessing. Keep replies short.`;

const contextSchema = z.object({ homeId: z.number() });

async function loadHome(context: unknown) {
	const { homeId } = contextSchema.parse(context);
	const home = await db.query.homes.findFirst({ where: eq(homes.id, homeId) });
	if (!home) throw new Error('This home no longer exists');
	const hub = hubFor(home);
	await hub.whenReady();
	return { home, hub };
}

const tools: FxAgentTool[] = [
	{
		name: 'home_overview',
		description:
			'The home: location, time zone, local time, rooms, every device with its components, current values and commands, and every automation with its full spec.',
		inputSchema: { type: 'object', properties: {}, additionalProperties: false },
		idempotent: true,
		async execute(_input, { context }) {
			const { home, hub } = await loadHome(context);
			const roomList = await db
				.select()
				.from(rooms)
				.where(eq(rooms.homeId, home.id))
				.orderBy(rooms.position);
			const prefs = await db.select().from(devicePrefs).where(eq(devicePrefs.homeId, home.id));
			const list = await db.select().from(automations).where(eq(automations.homeId, home.id));
			const now = localParts(new Date(), home.timezone);
			return {
				home: {
					name: home.name,
					timezone: home.timezone,
					location:
						home.latitude === null ? null : { latitude: home.latitude, longitude: home.longitude },
					localTime: `${now.date} ${now.time}`,
					day: now.day
				},
				rooms: roomList.map((r) => r.name),
				devices: [...hub.devices.values()].map((d) => {
					const pref = prefs.find((p) => p.deviceId === d.id);
					return {
						id: d.id,
						name: pref?.label || d.name,
						atomName: d.name,
						room: roomList.find((r) => r.id === pref?.roomId)?.name ?? null,
						online: d.online,
						components: d.components.map((c) => ({
							name: c.name,
							type: c.type,
							controllable: Boolean(c.function),
							options: c.options,
							attrs: c.attrs,
							states: Object.fromEntries(
								roles(c).map((role) => [
									role,
									formatValue(c, role, readState(d.variables ?? {}, c, role))
								])
							)
						}))
					};
				}),
				automations: list.map((a) => ({ id: a.id, name: a.name, enabled: a.enabled, spec: a.spec }))
			};
		}
	},
	{
		name: 'get_dashboard',
		description:
			"A device's current dashboard widgets, shared by every device with the same components.",
		inputSchema: z.toJSONSchema(z.object({ deviceId: z.number().int() })),
		idempotent: true,
		async execute(input: { deviceId: number }, { context }) {
			const { home, hub } = await loadHome(context);
			const device = hub.device(input.deviceId);
			if (!device) throw new Error(`There is no device ${input.deviceId}`);
			const template = await db.query.templates.findFirst({
				where: (t, { and }) => and(eq(t.homeId, home.id), eq(t.key, templateKey(device.components)))
			});
			return { widgets: template?.widgets ?? [] };
		}
	},
	{
		name: 'recent_runs',
		description:
			'The last automation runs, newest first, with what triggered them and what each action did. Use it to explain why something happened.',
		inputSchema: { type: 'object', properties: {}, additionalProperties: false },
		idempotent: true,
		async execute(_input, { context }) {
			const { home } = await loadHome(context);
			return (await recentRuns(home.id, 20)).map((r) => ({
				automationId: r.automationId,
				at: r.createdAt.toISOString(),
				trigger: r.trigger,
				status: r.status,
				detail: r.detail
			}));
		}
	},
	{
		name: 'propose_changes',
		description:
			'Propose a batch of changes. They are checked against the real devices; on success the person sees them with Apply and Discard. Returns errors to fix otherwise.',
		inputSchema: z.toJSONSchema(
			z.object({
				summary: z
					.string()
					.min(1)
					.max(200)
					.describe(
						'One line the person sees on the card, such as "Porch light on at sunset, off at 23:00"'
					),
				ops: opsSchema
			}),
			{ io: 'input' }
		),
		idempotent: false,
		writes: true,
		async execute(input: unknown, { context }) {
			const { home, hub } = await loadHome(context);
			const parsed = z
				.object({ summary: z.string().min(1).max(200), ops: opsSchema })
				.safeParse(input);
			if (!parsed.success)
				return {
					ok: false,
					errors: parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`)
				};
			const errors = await checkOps(home, hub, parsed.data.ops);
			if (errors.length) return { ok: false, errors };
			await db.update(proposals).set({ status: 'discarded' }).where(eq(proposals.homeId, home.id));
			const [proposal] = await db
				.insert(proposals)
				.values({ homeId: home.id, summary: parsed.data.summary, ops: parsed.data.ops })
				.returning();
			return {
				ok: true,
				proposalId: proposal.id,
				note: 'Shown to the person with Apply and Discard. Not applied yet.'
			};
		}
	}
];

const agentKey = AGENT_API_KEY;

export const assistantEnabled = Boolean(AI_GATEWAY_API_KEY || AGENT_BASE_URL);

const shared = {
	name: 'atom-home',
	model: AGENT_MODEL,
	instructions: INSTRUCTIONS,
	tools,
	durability: local({ dir: AGENT_SESSIONS_DIR })
};

const agent = !assistantEnabled
	? null
	: AGENT_BASE_URL
		? createFxAgent({
				...shared,
				provider: {
					name: 'custom',
					baseUrl: AGENT_BASE_URL,
					modelDefaults: { supportsToolUse: true }
				},
				credentials: agentKey ? () => ({ apiKey: agentKey }) : undefined
			})
		: createFxAgent({ ...shared, apiKey: AI_GATEWAY_API_KEY });

/** Sends a message to the home's conversation and returns the turn as newline-delimited JSON. */
export async function ask(homeId: number, message: string): Promise<ReadableStream<Uint8Array>> {
	if (!agent) throw new Error('The assistant is off: set AI_GATEWAY_API_KEY.');
	const thread = await db.query.agentThreads.findFirst({ where: eq(agentThreads.homeId, homeId) });
	const turn = agent.session(thread?.sessionId, { context: { homeId } }).prompt(message);
	if (!thread) {
		const { sessionId } = await turn.accepted;
		await db
			.insert(agentThreads)
			.values({ homeId, sessionId })
			.onConflictDoUpdate({ target: agentThreads.homeId, set: { sessionId } });
	}
	return turn.readable;
}

export async function forget(homeId: number) {
	await db.delete(agentThreads).where(eq(agentThreads.homeId, homeId));
}
