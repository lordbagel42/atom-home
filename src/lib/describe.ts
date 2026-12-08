import type { Op } from '#lib/server/ops.js';
import { DAY_NAMES, type Action, type AutomationSpec, type Comparison } from './model';
import { displayName, type DeviceView } from './types';

type Names = { devices: DeviceView[]; automations?: { id: number; name: string }[] };

const deviceName = (names: Names, id: number) => {
	const d = names.devices.find((x) => x.id === id);
	return d ? displayName(d) : `device ${id}`;
};

function days(list: number[]) {
	if (list.length === 7) return 'every day';
	const key = [...list].sort().join('');
	if (key === '12345') return 'on weekdays';
	if (key === '06') return 'on weekends';
	return `on ${[...list]
		.sort()
		.map((d) => DAY_NAMES[d])
		.join(', ')}`;
}

export function describeComparison(names: Names, c: Comparison) {
	return `${deviceName(names, c.deviceId)} ${c.component} ${c.role} ${c.op} ${c.value}`;
}

export function describeTrigger(names: Names, when: AutomationSpec['when']) {
	switch (when.type) {
		case 'time':
			return `At ${when.at} ${days(when.days)}`;
		case 'sun': {
			const off = when.offsetMinutes;
			const rel = off === 0 ? 'At' : `${Math.abs(off)} min ${off > 0 ? 'after' : 'before'}`;
			return `${rel} ${when.event} ${days(when.days)}`;
		}
		case 'device':
			return `When ${describeComparison(names, when)}${when.forSeconds ? ` for ${when.forSeconds} s` : ''}`;
		case 'manual':
			return 'When run by hand';
	}
}

export function describeAction(names: Names, a: Action) {
	if (a.type === 'control') return `${deviceName(names, a.deviceId)} ${a.component}: ${a.command}`;
	if (a.type === 'notify') return `Notify “${a.title}”`;
	return `Wait ${a.seconds} s`;
}

export function describeSpec(names: Names, spec: AutomationSpec) {
	const parts = [describeTrigger(names, spec.when)];
	if (spec.onlyIf.length)
		parts.push(`if ${spec.onlyIf.map((c) => describeComparison(names, c)).join(' and ')}`);
	if (spec.between) parts.push(`between ${spec.between.after} and ${spec.between.before}`);
	return `${parts.join(', ')} → ${spec.actions.map((a) => describeAction(names, a)).join(', then ')}`;
}

export function describeOp(names: Names, op: Op): string {
	switch (op.op) {
		case 'createRoom':
			return `Add room ${op.name}`;
		case 'renameRoom':
			return `Rename room ${op.room} to ${op.name}`;
		case 'deleteRoom':
			return `Remove room ${op.room}`;
		case 'placeDevice':
			return op.room
				? `Put ${deviceName(names, op.deviceId)} in ${op.room}`
				: `Take ${deviceName(names, op.deviceId)} out of its room`;
		case 'renameDevice':
			return op.label
				? `Call ${deviceName(names, op.deviceId)} “${op.label}”`
				: `Reset ${deviceName(names, op.deviceId)}'s name`;
		case 'setDashboard':
			return `Set ${deviceName(names, op.deviceId)}'s dashboard to ${op.widgets.length} widgets`;
		case 'createAutomation':
			return `New automation “${op.name}”: ${describeSpec(names, op.spec)}${op.enabled ? '' : ' (off)'}`;
		case 'updateAutomation': {
			const name = names.automations?.find((a) => a.id === op.id)?.name ?? `automation ${op.id}`;
			const bits = [];
			if (op.name) bits.push(`rename to “${op.name}”`);
			if (op.enabled !== undefined) bits.push(op.enabled ? 'turn on' : 'turn off');
			if (op.spec) bits.push(describeSpec(names, op.spec));
			return `Change “${name}”: ${bits.join('; ')}`;
		}
		case 'deleteAutomation':
			return `Delete “${names.automations?.find((a) => a.id === op.id)?.name ?? `automation ${op.id}`}”`;
		case 'setLocation':
			return `Set location to ${op.latitude.toFixed(3)}, ${op.longitude.toFixed(3)} (${op.timezone})`;
	}
}
