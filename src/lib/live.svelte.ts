import { getContext, setContext } from 'svelte';
import { toast } from 'svelte-sonner';
import type { DevicePatch, LiveMessage } from '#lib/server/live.js';
import type { DeviceView } from './types';

/** The home's devices in the browser, kept current from the server's live stream. */
export class Live {
	devices = $state<DeviceView[]>([]);
	connected = $state(false);
	runs = $state(0);
	private source: EventSource | null = null;

	constructor(initial: DeviceView[]) {
		this.devices = initial;
	}

	/** Takes fresh page data, such as a new room or label, without losing live values. */
	reset(views: DeviceView[]) {
		this.devices = views;
	}

	device(id: number) {
		return this.devices.find((d) => d.id === id);
	}

	connect() {
		this.source = new EventSource('/api/live');
		this.source.onopen = () => (this.connected = true);
		this.source.onerror = () => (this.connected = false);
		this.source.onmessage = (e: MessageEvent<string>) =>
			this.handle(JSON.parse(e.data) as LiveMessage);
		return () => this.source?.close();
	}

	private handle(message: LiveMessage) {
		if (message.type === 'device') this.patch(message.device);
		else if (message.type === 'notification')
			toast(message.title, { description: message.body || undefined });
		else if (message.type === 'run') this.runs++;
	}

	private patch(patch: DevicePatch) {
		const device = this.device(patch.id);
		if (!device) return;
		if (patch.name !== undefined) device.name = patch.name;
		if (patch.online !== undefined) device.online = patch.online;
		if (patch.variables) device.variables = { ...device.variables, ...patch.variables };
		if (patch.components) device.components = patch.components;
	}
}

const KEY = Symbol('live');
export const setLive = (live: Live) => setContext(KEY, live);
export const getLive = () => getContext<Live>(KEY);
