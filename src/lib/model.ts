import { z } from 'zod';
import type { DeviceComponent } from '@atom/sdk';

export type Component = DeviceComponent;

type ValueKind = 'bool' | 'number' | 'text' | 'color';

interface RoleInfo {
	label: string;
	kind: ValueKind;
	unit?: string;
}

interface TypeInfo {
	label: string;
	roles: Record<string, RoleInfo>;
	/** The role a tile shows first. */
	primary: string;
}

const percent = (label: string): RoleInfo => ({ label, kind: 'number', unit: '%' });
const flag = (label: string): RoleInfo => ({ label, kind: 'bool' });

/** What each component type Atom's firmware announces is made of. */
export const TYPES: Record<string, TypeInfo> = {
	light: {
		label: 'Light',
		primary: 'power',
		roles: {
			power: flag('Power'),
			brightness: percent('Brightness'),
			color: { label: 'Color', kind: 'color' },
			effect: { label: 'Effect', kind: 'text' }
		}
	},
	switch: { label: 'Switch', primary: 'power', roles: { power: flag('Power') } },
	fan: { label: 'Fan', primary: 'power', roles: { power: flag('Power'), speed: percent('Speed') } },
	thermostat: {
		label: 'Thermostat',
		primary: 'temperature',
		roles: {
			temperature: { label: 'Temperature', kind: 'number', unit: '°' },
			target: { label: 'Target', kind: 'number', unit: '°' },
			mode: { label: 'Mode', kind: 'text' },
			action: { label: 'Action', kind: 'text' }
		}
	},
	cover: {
		label: 'Cover',
		primary: 'position',
		roles: { position: percent('Position'), motion: { label: 'Motion', kind: 'text' } }
	},
	valve: {
		label: 'Valve',
		primary: 'position',
		roles: { position: percent('Position'), motion: { label: 'Motion', kind: 'text' } }
	},
	servo: {
		label: 'Servo',
		primary: 'angle',
		roles: { angle: { label: 'Angle', kind: 'number', unit: '°' } }
	},
	buzzer: { label: 'Buzzer', primary: 'sounding', roles: { sounding: flag('Sounding') } },
	sensor: {
		label: 'Sensor',
		primary: 'value',
		roles: { value: { label: 'Value', kind: 'number' } }
	},
	binary_sensor: { label: 'Binary sensor', primary: 'active', roles: { active: flag('Active') } },
	battery: {
		label: 'Battery',
		primary: 'percent',
		roles: {
			percent: percent('Charge'),
			voltage: { label: 'Voltage', kind: 'number', unit: 'V' },
			low: flag('Low'),
			charging: flag('Charging')
		}
	},
	counter: {
		label: 'Counter',
		primary: 'total',
		roles: { total: { label: 'Total', kind: 'number' }, rate: { label: 'Rate', kind: 'number' } }
	},
	trigger: {
		label: 'Trigger',
		primary: 'active',
		roles: { active: flag('Active'), source: { label: 'Source', kind: 'text' } }
	},
	state: { label: 'Setting', primary: 'value', roles: { value: { label: 'Value', kind: 'text' } } }
};

export function typeInfo(type: string): TypeInfo {
	return TYPES[type] ?? { label: type, primary: 'value', roles: {} };
}

/** The role's description for one component, with units and kinds the component itself announced. */
export function roleInfo(component: Component, role: string): RoleInfo {
	const base = typeInfo(component.type).roles[role] ?? { label: role, kind: 'text' };
	const attrs = component.attrs ?? {};
	if (component.type === 'sensor' && typeof attrs.unit === 'string')
		return { ...base, unit: attrs.unit };
	if (component.type === 'counter' && role === 'total' && typeof attrs.unit === 'string')
		return { ...base, unit: attrs.unit };
	if (component.type === 'counter' && role === 'rate' && typeof attrs.rate_unit === 'string')
		return { ...base, unit: attrs.rate_unit };
	if (component.type === 'state') {
		const kind = attrs.kind;
		if (kind === 'bool') return { ...base, kind: 'bool' };
		if (kind === 'int' || kind === 'float') return { ...base, kind: 'number' };
	}
	return base;
}

export function roles(component: Component): string[] {
	return Object.keys(component.states ?? {});
}

export function stateKey(component: Component, role: string): string | undefined {
	return component.states?.[role];
}

export function readState(
	variables: Record<string, unknown>,
	component: Component,
	role: string
): unknown {
	const key = stateKey(component, role);
	return key === undefined ? undefined : variables[key];
}

/** A state value as display text; objects are shown as JSON. */
export function text(value: unknown): string {
	if (value === null || value === undefined) return '';
	return typeof value === 'string' ? value : JSON.stringify(value);
}

export function asBool(value: unknown): boolean {
	return value === true || value === 1 || value === 'on' || value === 'true' || value === '1';
}

/** A value as a number for charts and comparisons, or null when it has none. */
export function asNumber(value: unknown): number | null {
	if (typeof value === 'number' && Number.isFinite(value)) return value;
	if (typeof value === 'boolean') return value ? 1 : 0;
	if (typeof value === 'string' && value.trim() !== '' && Number.isFinite(Number(value)))
		return Number(value);
	return null;
}

export function formatValue(component: Component, role: string, value: unknown): string {
	if (value === null || value === undefined) return '—';
	const info = roleInfo(component, role);
	if (info.kind === 'bool') {
		const on = asBool(value);
		if (component.type === 'binary_sensor') return binaryLabel(text(component.attrs?.class), on);
		return on ? 'On' : 'Off';
	}
	if (info.kind === 'number') {
		const n = asNumber(value);
		if (n === null) return text(value);
		const rounded = Math.abs(n) >= 100 ? Math.round(n) : Math.round(n * 10) / 10;
		return `${rounded}${info.unit ? (info.unit.length > 2 ? ` ${info.unit}` : info.unit) : ''}`;
	}
	return text(value);
}

function binaryLabel(cls: string, on: boolean): string {
	const labels: Record<string, [string, string]> = {
		door: ['Open', 'Closed'],
		window: ['Open', 'Closed'],
		motion: ['Motion', 'Clear'],
		presence: ['Home', 'Away'],
		leak: ['Leak', 'Dry'],
		smoke: ['Smoke', 'Clear'],
		vibration: ['Vibrating', 'Still']
	};
	const pair = labels[cls] ?? ['On', 'Off'];
	return on ? pair[0] : pair[1];
}

export function isWritable(component: Component): boolean {
	return Boolean(component.function);
}

/** Roles worth charting: numbers and on/off states, not text. */
export function chartableRoles(component: Component): string[] {
	return roles(component).filter((role) => {
		const kind = roleInfo(component, role).kind;
		return kind === 'number' || kind === 'bool';
	});
}

const BOOL_ON = ['on', 'true', '1', 'yes', 'high'];
const BOOL_OFF = ['off', 'false', '0', 'no', 'low'];
const FILLERS = ['brightness', 'speed', 'level', 'color', 'target', 'to'];
const COLOR_NAMES = [
	'white',
	'warm',
	'red',
	'orange',
	'yellow',
	'green',
	'cyan',
	'blue',
	'magenta',
	'purple',
	'pink',
	'black'
];

const isBoolWord = (w: string) => BOOL_ON.includes(w) || BOOL_OFF.includes(w);
const isColor = (w: string) => /^(#|0x)?[0-9a-f]{6}$/.test(w) || COLOR_NAMES.includes(w);
const isPercent = (w: string) => /^-?\d+(\.0+)?%?$/.test(w);
const isFloat = (w: string) => w.trim() !== '' && Number.isFinite(Number(w));
const words = (arg: string) =>
	arg
		.toLowerCase()
		.split(/[\s,]+/)
		.filter(Boolean);

/**
 * Checks a command the way the component's firmware parses it, so a bad command
 * is refused here instead of failing on the device. Returns an error, or null.
 */
export function checkCommand(component: Component, arg: string): string | null {
	if (!component.function) return `${component.name} is read-only`;
	const w = words(arg);
	const options = (component.options ?? []).map((o) => o.toLowerCase());
	const attrs = component.attrs ?? {};
	const one = () => (w.length === 1 ? null : `${component.name} takes one word`);

	switch (component.type) {
		case 'switch':
			if (w.length === 0) return null;
			return one() ?? (w[0] === 'toggle' || isBoolWord(w[0]) ? null : 'Use on, off, or toggle');
		case 'light':
		case 'fan':
			for (const word of w) {
				if (FILLERS.includes(word) || options.includes(word) || word === 'toggle') continue;
				if (component.type === 'light' && isColor(word)) continue;
				if (isBoolWord(word) || isPercent(word)) continue;
				return `"${word}" is not something ${component.name} understands`;
			}
			return null;
		case 'thermostat':
			if (w.length === 0) return 'Give a mode or a target temperature';
			for (const word of w) {
				if (options.includes(word) || isFloat(word) || FILLERS.includes(word)) continue;
				return `"${word}" is not a mode or temperature`;
			}
			return null;
		case 'cover':
		case 'valve': {
			const err = one();
			if (err) return err;
			if (['open', 'up', 'close', 'down', 'stop'].includes(w[0])) return null;
			if (isPercent(w[0])) {
				const n = parseFloat(w[0]);
				return n >= 0 && n <= 100 ? null : 'Position must be 0 to 100';
			}
			return 'Use open, close, stop, or a position from 0 to 100';
		}
		case 'servo': {
			const err = one();
			if (err) return err;
			if (['min', 'max', 'center', 'centre'].includes(w[0]) || /^[+-]\d+$/.test(w[0])) return null;
			const min = Number(attrs.min ?? 0);
			const max = Number(attrs.max ?? 180);
			if (/^\d+$/.test(w[0]) && Number(w[0]) >= min && Number(w[0]) <= max) return null;
			return `Use min, max, center, a nudge like +10, or an angle from ${min} to ${max}`;
		}
		case 'buzzer':
			if (w.length === 0) return null;
			return (
				one() ??
				(['off', 'stop', 'silence', ...options].includes(w[0]) || /^[1-9]\d*$/.test(w[0])
					? null
					: `Use ${options.join(', ')}, or a number of beeps`)
			);
		case 'counter':
			return arg === '' || arg === 'reset' || isFloat(arg) ? null : 'Use reset or a number';
		case 'state': {
			const kind = attrs.kind;
			if (kind === 'bool') return w.length === 1 && isBoolWord(w[0]) ? null : 'Use true or false';
			if (kind === 'int') return /^-?\d+(\.0+)?$/.test(arg.trim()) ? null : 'Use a whole number';
			if (kind === 'float') return isFloat(arg) ? null : 'Use a number';
			if (kind === 'choice')
				return (component.options ?? []).includes(arg)
					? null
					: `Use one of ${(component.options ?? []).join(', ')}`;
			return null;
		}
		default:
			return null;
	}
}

/** The command that sets one role to a value from a control. */
export function commandFor(component: Component, role: string, value: unknown): string {
	if (component.type === 'state') {
		return typeof value === 'boolean' ? String(value) : String(value);
	}
	if (role === 'power') return asBool(value) ? 'on' : 'off';
	if (role === 'brightness' || role === 'speed') return `${Math.round(Number(value))}%`;
	if (role === 'position' || role === 'angle') return String(Math.round(Number(value)));
	return String(value);
}

/** Devices that announce the same parts share a template, whatever their names. */
export function templateKey(components: Component[]): string {
	return components
		.map((c) => `${c.type}:${c.name}`)
		.sort()
		.join('|');
}

export const widgetSchema = z.object({
	id: z.string().min(1).max(40),
	kind: z
		.enum(['control', 'value', 'chart'])
		.describe(
			'control: the part’s full control; value: one big reading; chart: history of one reading'
		),
	component: z.string().min(1).describe('Component name on the device'),
	role: z
		.string()
		.optional()
		.describe('For value and chart widgets: which state, such as temperature or power'),
	hours: z
		.number()
		.int()
		.min(1)
		.max(24 * 90)
		.optional()
		.describe('For charts: how far back to show'),
	title: z.string().max(60).optional()
});
export type Widget = z.infer<typeof widgetSchema>;

export function defaultWidgets(components: Component[]): Widget[] {
	const widgets: Widget[] = [];
	for (const c of components) {
		widgets.push({ id: `${c.name}-control`, kind: 'control', component: c.name });
	}
	for (const c of components) {
		if (c.type === 'sensor' || c.type === 'thermostat' || c.type === 'battery') {
			const role =
				c.type === 'sensor' ? 'value' : c.type === 'thermostat' ? 'temperature' : 'percent';
			if (c.states?.[role])
				widgets.push({ id: `${c.name}-chart`, kind: 'chart', component: c.name, role, hours: 24 });
		}
	}
	return widgets;
}

const hhmm = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Use 24-hour HH:MM');
const days = z
	.array(z.number().int().min(0).max(6))
	.min(1)
	.max(7)
	.describe('Days of the week, 0 = Sunday');
const ref = {
	deviceId: z.number().int().describe('Atom device id'),
	component: z.string().min(1).describe('Component name on the device'),
	role: z.string().min(1).describe('State role, such as power, value, temperature, active')
};
const comparison = z.object({
	...ref,
	op: z.enum(['>', '>=', '<', '<=', '==', '!=']),
	value: z.union([z.number(), z.string(), z.boolean()])
});
export type Comparison = z.infer<typeof comparison>;

export const automationSpecSchema = z.object({
	when: z.discriminatedUnion('type', [
		z.object({ type: z.literal('time'), at: hhmm, days }),
		z.object({
			type: z.literal('sun'),
			event: z.enum(['sunrise', 'sunset']),
			offsetMinutes: z
				.number()
				.int()
				.min(-240)
				.max(240)
				.describe('Minutes after the event; negative is before'),
			days
		}),
		z.object({
			type: z.literal('device'),
			...comparison.shape,
			forSeconds: z
				.number()
				.int()
				.min(0)
				.max(86400)
				.describe('How long it must stay true before firing')
		}),
		z.object({ type: z.literal('manual').describe('A scene, run by a button') })
	]),
	onlyIf: z.array(comparison).max(10).describe('Every one must be true when the trigger fires'),
	between: z
		.object({ after: hhmm, before: hhmm })
		.nullable()
		.describe('Only run in this daily window, in the home’s time zone; it may cross midnight'),
	actions: z
		.array(
			z.discriminatedUnion('type', [
				z.object({
					type: z.literal('control'),
					deviceId: ref.deviceId,
					component: ref.component,
					command: z
						.string()
						.max(80)
						.describe(
							'Plain-text command the component accepts, such as on, 40%, #ff8800, open, 21.5'
						)
				}),
				z.object({
					type: z.literal('notify'),
					title: z.string().min(1).max(80),
					body: z.string().max(400)
				}),
				z.object({ type: z.literal('wait'), seconds: z.number().int().min(1).max(3600) })
			])
		)
		.min(1)
		.max(20),
	cooldownSeconds: z.number().int().min(0).max(86400).describe('Minimum time between runs')
});
export type AutomationSpec = z.infer<typeof automationSpecSchema>;
export type Action = AutomationSpec['actions'][number];
export type Trigger = AutomationSpec['when'];

export const DAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

export function compare(left: unknown, op: Comparison['op'], right: Comparison['value']): boolean {
	if (typeof right === 'boolean') {
		const l = asBool(left);
		return op === '!=' ? l !== right : op === '==' ? l === right : false;
	}
	const ln = asNumber(left);
	const rn = asNumber(right);
	if (ln !== null && rn !== null && typeof right === 'number') {
		switch (op) {
			case '>':
				return ln > rn;
			case '>=':
				return ln >= rn;
			case '<':
				return ln < rn;
			case '<=':
				return ln <= rn;
			case '==':
				return ln === rn;
			case '!=':
				return ln !== rn;
		}
	}
	const ls = text(left).toLowerCase();
	const rs = String(right).toLowerCase();
	return op === '==' ? ls === rs : op === '!=' ? ls !== rs : false;
}
