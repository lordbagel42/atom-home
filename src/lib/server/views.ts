import { eq } from 'drizzle-orm';
import type { DeviceView } from '#lib/types.js';
import type { Home } from './auth';
import { db } from './db';
import { devicePrefs } from './db/schema';
import { hubFor } from './live';

export async function deviceViews(home: Home): Promise<DeviceView[]> {
	const hub = hubFor(home);
	await hub.whenReady();
	const prefs = await db.select().from(devicePrefs).where(eq(devicePrefs.homeId, home.id));
	return [...hub.devices.values()]
		.map((d) => {
			const pref = prefs.find((p) => p.deviceId === d.id);
			return {
				id: d.id,
				name: d.name,
				label: pref?.label ?? null,
				roomId: pref?.roomId ?? null,
				online: d.online,
				components: d.components ?? [],
				variables: d.variables ?? {}
			};
		})
		.sort((a, b) => (a.label || a.name).localeCompare(b.label || b.name));
}
