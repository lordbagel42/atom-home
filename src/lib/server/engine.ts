import { createRequire } from 'node:module';
import { and, desc, eq, lt } from 'drizzle-orm';
import { compare, readState, type AutomationSpec, type Comparison } from '#lib/model.js';
import { db } from './db';
import { automationRuns, automations, homes, notifications } from './db/schema';
import { hubFor, onHubStarted, type HomeHub } from './live';

type Automation = typeof automations.$inferSelect;
type Home = typeof homes.$inferSelect;

interface Watch {
	/** Whether the trigger's comparison held at the last reading. */
	held: boolean;
	timer?: ReturnType<typeof setTimeout>;
}

interface HomeState {
	home: Home;
	automations: Automation[];
	watches: Map<number, Watch>;
	lastRun: Map<number, number>;
	firedMinute: Map<number, string>;
	running: Set<number>;
}

// suncalc is CommonJS without named exports, so load it the CommonJS way.
const SunCalc = createRequire(import.meta.url)('suncalc') as typeof import('suncalc');

const states = new Map<number, HomeState>();

/** The local wall-clock parts of `date` in `timezone`. */
export function localParts(date: Date, timezone: string) {
	const parts = Object.fromEntries(
		new Intl.DateTimeFormat('en-US', {
			timeZone: timezone,
			hourCycle: 'h23',
			year: 'numeric',
			month: '2-digit',
			day: '2-digit',
			hour: '2-digit',
			minute: '2-digit',
			weekday: 'short'
		})
			.formatToParts(date)
			.map((p) => [p.type, p.value])
	);
	const day = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(parts.weekday);
	return {
		date: `${parts.year}-${parts.month}-${parts.day}`,
		time: `${parts.hour}:${parts.minute}`,
		day
	};
}

/** When the sun event happens today, plus the offset, as local HH:MM, or null where it never rises or sets. */
export function sunTime(
	home: Home,
	event: 'sunrise' | 'sunset',
	offsetMinutes: number,
	now = new Date()
): string | null {
	if (home.latitude === null || home.longitude === null) return null;
	const times = SunCalc.getTimes(now, home.latitude, home.longitude);
	const at = event === 'sunrise' ? times.sunrise : times.sunset;
	if (!at || Number.isNaN(at.getTime())) return null;
	return localParts(new Date(at.getTime() + offsetMinutes * 60_000), home.timezone).time;
}

function inWindow(spec: AutomationSpec, home: Home, now: Date): boolean {
	if (!spec.between) return true;
	const t = localParts(now, home.timezone).time;
	const { after, before } = spec.between;
	return after <= before ? t >= after && t < before : t >= after || t < before;
}

function holds(hub: HomeHub, c: Comparison): boolean {
	const device = hub.device(c.deviceId);
	const component = hub.component(c.deviceId, c.component);
	if (!device || !component) return false;
	return compare(readState(device.variables ?? {}, component, c.role), c.op, c.value);
}

export async function reloadAutomations(homeId: number) {
	const home = await db.query.homes.findFirst({ where: eq(homes.id, homeId) });
	if (!home) return void states.delete(homeId);
	const hub = hubFor(home);
	await hub.whenReady();

	const previous = states.get(homeId);
	for (const watch of previous?.watches.values() ?? []) clearTimeout(watch.timer);

	const list = await db
		.select()
		.from(automations)
		.where(and(eq(automations.homeId, homeId), eq(automations.enabled, true)));
	const state: HomeState = {
		home,
		automations: list,
		watches: new Map(),
		lastRun: previous?.lastRun ?? new Map<number, number>(),
		firedMinute: previous?.firedMinute ?? new Map<number, string>(),
		running: previous?.running ?? new Set<number>()
	};
	// Start each device trigger from what is true now, so a reload never fires one by itself.
	for (const a of list) {
		if (a.spec.when.type === 'device') state.watches.set(a.id, { held: holds(hub, a.spec.when) });
	}
	states.set(homeId, state);
}

function onDeviceChange(hub: HomeHub, deviceId: number) {
	const state = states.get(hub.homeId);
	if (!state) return;
	for (const a of state.automations) {
		const when = a.spec.when;
		if (when.type !== 'device' || when.deviceId !== deviceId) continue;
		const watch = state.watches.get(a.id) ?? { held: false };
		const now = holds(hub, when);
		if (now && !watch.held) {
			const fire = () => {
				watch.timer = undefined;
				void run(state, a, `${when.component} ${when.role} ${when.op} ${when.value}`);
			};
			if (when.forSeconds > 0) watch.timer = setTimeout(fire, when.forSeconds * 1000);
			else fire();
		}
		if (!now && watch.timer) {
			clearTimeout(watch.timer);
			watch.timer = undefined;
		}
		watch.held = now;
		state.watches.set(a.id, watch);
	}
}

function tick() {
	const now = new Date();
	for (const state of states.values()) {
		const { date, time, day } = localParts(now, state.home.timezone);
		for (const a of state.automations) {
			const when = a.spec.when;
			if (when.type !== 'time' && when.type !== 'sun') continue;
			if (!when.days.includes(day)) continue;
			const at =
				when.type === 'time' ? when.at : sunTime(state.home, when.event, when.offsetMinutes, now);
			const minute = `${date} ${time}`;
			if (at !== time || state.firedMinute.get(a.id) === minute) continue;
			state.firedMinute.set(a.id, minute);
			const label =
				when.type === 'time'
					? `It is ${when.at}`
					: `${when.event} ${when.offsetMinutes ? `${when.offsetMinutes > 0 ? '+' : ''}${when.offsetMinutes} min` : ''}`.trim();
			void run(state, a, label);
		}
	}
}

async function run(state: HomeState, a: Automation, trigger: string, manual = false) {
	const hub = hubFor(state.home);
	const now = Date.now();
	const detail: string[] = [];

	if (!manual) {
		if (state.running.has(a.id)) return;
		const last = state.lastRun.get(a.id);
		if (last && now - last < a.spec.cooldownSeconds * 1000) return;
		if (!inWindow(a.spec, state.home, new Date(now))) return;
		const failed = a.spec.onlyIf.find((c) => !holds(hub, c));
		if (failed) return;
	}

	state.running.add(a.id);
	state.lastRun.set(a.id, now);
	let status: 'ok' | 'failed' = 'ok';
	try {
		for (const action of a.spec.actions) {
			if (action.type === 'wait') {
				await new Promise((r) => setTimeout(r, action.seconds * 1000));
				detail.push(`Waited ${action.seconds} s`);
			} else if (action.type === 'notify') {
				await db
					.insert(notifications)
					.values({ homeId: state.home.id, title: action.title, body: action.body });
				hub.emit({ type: 'notification', title: action.title, body: action.body });
				detail.push(`Notified: ${action.title}`);
			} else {
				const component = hub.component(action.deviceId, action.component);
				const name = hub.device(action.deviceId)?.name ?? `device ${action.deviceId}`;
				if (!component?.function) throw new Error(`${name} has no ${action.component} to control`);
				try {
					const result = await hub.atom.functions.call(
						action.deviceId,
						component.function,
						action.command,
						{ timeout_ms: 8000 }
					);
					if (result.error) throw new Error(result.error);
					detail.push(`${name} ${action.component}: ${action.command}`);
				} catch (error) {
					throw new Error(
						`${name} ${action.component}: ${action.command} failed: ${(error as Error).message}`,
						{ cause: error }
					);
				}
			}
		}
	} catch (error) {
		status = 'failed';
		detail.push((error as Error).message);
	} finally {
		state.running.delete(a.id);
	}

	await db
		.insert(automationRuns)
		.values({ automationId: a.id, homeId: state.home.id, trigger, status, detail });
	hub.emit({ type: 'run', automationId: a.id, status });
}

/** Runs an automation now, as a scene button does, skipping its trigger, window, and conditions. */
export async function runNow(homeId: number, automationId: number) {
	if (!states.has(homeId)) await reloadAutomations(homeId);
	const state = states.get(homeId)!;
	const automation = await db.query.automations.findFirst({
		where: and(eq(automations.id, automationId), eq(automations.homeId, homeId))
	});
	if (!automation) throw new Error('No such automation');
	await run(state, automation, 'Run by hand', true);
}

export async function recentRuns(homeId: number, limit = 50) {
	return db
		.select()
		.from(automationRuns)
		.where(eq(automationRuns.homeId, homeId))
		.orderBy(desc(automationRuns.createdAt))
		.limit(limit);
}

export async function startEngine() {
	onHubStarted((hub) => {
		hub.subscribe((message) => {
			if (message.type === 'device' && message.device.variables)
				onDeviceChange(hub, message.device.id);
		});
	});
	for (const home of await db.select().from(homes)) await reloadAutomations(home.id);
	setInterval(tick, 15_000).unref();
	setInterval(() => void pruneRuns(), 24 * 60 * 60 * 1000).unref();
}

async function pruneRuns() {
	await db
		.delete(automationRuns)
		.where(lt(automationRuns.createdAt, new Date(Date.now() - 30 * 24 * 60 * 60 * 1000)));
}
