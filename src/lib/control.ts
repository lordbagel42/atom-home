import { toast } from 'svelte-sonner';

/** Sends one command to a device's component; the live stream brings the new state back. */
export async function send(deviceId: number, component: string, command: string): Promise<boolean> {
	try {
		const res = await fetch('/api/control', {
			method: 'POST',
			headers: { 'content-type': 'application/json' },
			body: JSON.stringify({ deviceId, component, command })
		});
		const body = (await res.json().catch(() => ({}))) as {
			ok?: boolean;
			error?: string;
			message?: string;
		};
		if (!res.ok || !body.ok) {
			toast.error(`${component}: ${body.error ?? body.message ?? res.statusText}`);
			return false;
		}
		return true;
	} catch (e) {
		toast.error(`${component}: ${(e as Error).message}`);
		return false;
	}
}

/** Posts a batch of operations; returns the problems, or an empty list when they applied. */
export async function applyOps(ops: unknown[]): Promise<string[]> {
	const res = await fetch('/api/ops', {
		method: 'POST',
		headers: { 'content-type': 'application/json' },
		body: JSON.stringify({ ops })
	});
	const body = (await res.json().catch(() => ({}))) as {
		ok?: boolean;
		errors?: string[];
		message?: string;
	};
	if (res.ok && body.ok) return [];
	return body.errors ?? [body.message ?? res.statusText];
}
