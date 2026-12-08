import type { Atom, Device, DeviceUpdate } from '@atom/sdk';
import { and, eq, gte, lt } from 'drizzle-orm';
import { asNumber, defaultWidgets, templateKey, type Component } from '#lib/model.js';
import { atomClient } from './atom';
import { db } from './db';
import { homes, readings, templates } from './db/schema';

/** What a page learns about a device as it changes; fields left out did not change. */
export interface DevicePatch {
	id: number;
	name?: string;
	online?: boolean;
	variables?: Record<string, unknown>;
	components?: Component[];
}

export type LiveMessage =
	| { type: 'device'; device: DevicePatch }
	| { type: 'notification'; title: string; body: string }
	| { type: 'run'; automationId: number; status: 'ok' | 'failed' };

type Listener = (message: LiveMessage) => void;

const RECORD_EVERY_MS = 5000;
const KEEP_READINGS_MS = 90 * 24 * 60 * 60 * 1000;

/**
 * Keeps one home's devices in memory, current with Atom's live stream, and
 * records their readings. Pages and the automation engine read from here.
 */
export class HomeHub {
	readonly devices = new Map<number, Device>();
	readonly atom: Atom;
	private listeners = new Set<Listener>();
	private lastRecorded = new Map<string, { at: number; value: number }>();
	private ready: Promise<void>;

	constructor(
		readonly homeId: number,
		token: string
	) {
		this.atom = atomClient(token, {
			onConnectionStateChange: (state) => {
				// Values may have changed while the stream was down, so read them again before trusting edges.
				if (state === 'connected') void this.reload();
			}
		});
		this.atom.onDeviceUpdate((update) => this.applyUpdate(update));
		this.atom.onPresence((presence) => {
			const device = this.devices.get(presence.device_id);
			if (!device) return void this.reload();
			device.online = presence.online;
			this.emit({ type: 'device', device: { id: device.id, online: presence.online } });
		});
		this.ready = this.reload();
	}

	whenReady() {
		return this.ready;
	}

	device(id: number): Device | undefined {
		return this.devices.get(id);
	}

	component(deviceId: number, name: string): Component | undefined {
		return this.devices.get(deviceId)?.components?.find((c) => c.name === name);
	}

	subscribe(listener: Listener): () => void {
		this.listeners.add(listener);
		return () => this.listeners.delete(listener);
	}

	emit(message: LiveMessage) {
		for (const listener of this.listeners) {
			try {
				listener(message);
			} catch (error) {
				console.error('live listener failed', error);
			}
		}
	}

	async reload() {
		try {
			const list = await this.atom.devices.list();
			const seen = new Set<number>();
			for (const device of list) {
				seen.add(device.id);
				device.components ??= [];
				this.devices.set(device.id, device);
				await ensureTemplate(this.homeId, device);
				this.record(device.id, device.variables ?? {});
				this.emit({
					type: 'device',
					device: {
						id: device.id,
						name: device.name,
						online: device.online,
						variables: device.variables,
						components: device.components
					}
				});
			}
			for (const id of this.devices.keys()) if (!seen.has(id)) this.devices.delete(id);
		} catch (error) {
			console.error(`home ${this.homeId}: could not load devices from Atom`, error);
		}
	}

	private applyUpdate(update: DeviceUpdate) {
		const device = this.devices.get(update.device_id);
		if (!device) return void this.reload();

		const patch: DevicePatch = { id: device.id };
		if (update.variables) {
			device.variables = { ...device.variables, ...update.variables };
			patch.variables = update.variables;
			this.record(device.id, update.variables);
		}
		// A hello sends functions and components together and leaves out an empty list,
		// while a variable write sends only variables.
		if (update.functions !== undefined || update.components !== undefined) {
			device.functions = update.functions ?? [];
			device.components = update.components ?? [];
			patch.components = device.components;
			void ensureTemplate(this.homeId, device);
		}
		this.emit({ type: 'device', device: patch });
	}

	private record(deviceId: number, variables: Record<string, unknown>) {
		const now = Date.now();
		const rows: (typeof readings.$inferInsert)[] = [];
		for (const [key, raw] of Object.entries(variables)) {
			const value = asNumber(raw);
			if (value === null) continue;
			const id = `${deviceId}:${key}`;
			const last = this.lastRecorded.get(id);
			if (last && last.value === value) continue;
			// Numbers can change every second; on/off changes are rare and always worth keeping.
			if (last && now - last.at < RECORD_EVERY_MS && typeof raw !== 'boolean') continue;
			this.lastRecorded.set(id, { at: now, value });
			rows.push({ homeId: this.homeId, deviceId, key, at: now, value });
		}
		if (rows.length)
			void db
				.insert(readings)
				.values(rows)
				.catch((e) => console.error('record readings', e));
	}

	stop() {
		this.listeners.clear();
		this.atom.disconnect();
	}
}

async function ensureTemplate(homeId: number, device: Device) {
	const components = device.components ?? [];
	if (components.length === 0) return;
	await db
		.insert(templates)
		.values({
			homeId,
			key: templateKey(components),
			name: device.name,
			widgets: defaultWidgets(components)
		})
		.onConflictDoNothing();
}

const hubs = new Map<number, HomeHub>();
const startedListeners = new Set<(hub: HomeHub) => void>();

export function hubFor(home: { id: number; atomToken: string }): HomeHub {
	let hub = hubs.get(home.id);
	if (!hub) {
		hub = new HomeHub(home.id, home.atomToken);
		hubs.set(home.id, hub);
		for (const listener of startedListeners) listener(hub);
	}
	return hub;
}

/** Replaces a home's hub after its owner signs in again with a new token. */
export function restartHub(home: { id: number; atomToken: string }): HomeHub {
	hubs.get(home.id)?.stop();
	hubs.delete(home.id);
	return hubFor(home);
}

export function onHubStarted(listener: (hub: HomeHub) => void) {
	startedListeners.add(listener);
	for (const hub of hubs.values()) listener(hub);
}

export async function startAllHubs() {
	for (const home of await db.select().from(homes)) hubFor(home);
	setInterval(() => void pruneReadings(), 6 * 60 * 60 * 1000).unref();
	await pruneReadings();
}

async function pruneReadings() {
	await db.delete(readings).where(lt(readings.at, Date.now() - KEEP_READINGS_MS));
}

export async function history(homeId: number, deviceId: number, key: string, hours: number) {
	const since = Date.now() - hours * 60 * 60 * 1000;
	const rows = await db
		.select({ at: readings.at, value: readings.value })
		.from(readings)
		.where(
			and(
				eq(readings.homeId, homeId),
				eq(readings.deviceId, deviceId),
				eq(readings.key, key),
				gte(readings.at, since)
			)
		)
		.orderBy(readings.at)
		.all();
	return downsample(rows, since, 240);
}

/** Averages a series into at most `buckets` points so a 90-day chart stays light. */
function downsample(rows: { at: number; value: number }[], since: number, buckets: number) {
	if (rows.length <= buckets) return rows;
	const width = (Date.now() - since) / buckets;
	const out: { at: number; value: number }[] = [];
	let bucket = -1;
	let sum = 0;
	let count = 0;
	for (const row of rows) {
		const b = Math.floor((row.at - since) / width);
		if (b !== bucket && count) {
			out.push({ at: since + (bucket + 0.5) * width, value: sum / count });
			sum = 0;
			count = 0;
		}
		bucket = b;
		sum += row.value;
		count++;
	}
	if (count) out.push({ at: since + (bucket + 0.5) * width, value: sum / count });
	return out;
}
