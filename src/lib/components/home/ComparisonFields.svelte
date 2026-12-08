<script lang="ts">
	import { Input } from '#lib/components/ui/input/index.js';
	import { roleInfo, roles, type Comparison } from '#lib/model.js';
	import { displayName, type DeviceView } from '#lib/types.js';
	import Choice from './Choice.svelte';

	let { value = $bindable(), devices }: { value: Comparison; devices: DeviceView[] } = $props();

	const device = $derived(devices.find((d) => d.id === value.deviceId));
	const component = $derived(device?.components.find((c) => c.name === value.component));
	const kind = $derived(component && value.role ? roleInfo(component, value.role).kind : 'number');
	const ops = $derived(kind === 'number' ? ['>', '>=', '<', '<=', '==', '!='] : ['==', '!=']);
</script>

<div class="flex flex-wrap items-center gap-2">
	<Choice
		value={value.deviceId ? String(value.deviceId) : undefined}
		options={devices
			.filter((d) => d.components.length)
			.map((d) => ({ value: String(d.id), label: displayName(d) }))}
		placeholder="Device"
		onchange={(v) => (value = { ...value, deviceId: Number(v), component: '', role: '' })}
		class="w-40"
	/>
	{#if device}
		<Choice
			value={value.component || undefined}
			options={device.components.map((c) => ({ value: c.name, label: c.name }))}
			placeholder="Component"
			onchange={(v) => (value = { ...value, component: v, role: '' })}
			class="w-36"
		/>
	{/if}
	{#if component}
		<Choice
			value={value.role || undefined}
			options={roles(component).map((r) => ({ value: r, label: roleInfo(component, r).label }))}
			placeholder="Reading"
			onchange={(v) => {
				const k = roleInfo(component, v).kind;
				value = {
					...value,
					role: v,
					op: k === 'number' ? '>' : '==',
					value: k === 'bool' ? true : k === 'number' ? 0 : ''
				};
			}}
			class="w-32"
		/>
	{/if}
	{#if value.role}
		<Choice
			value={value.op}
			options={ops.map((o) => ({ value: o, label: o }))}
			onchange={(v) => (value.op = v as Comparison['op'])}
			class="w-20"
		/>
		{#if kind === 'bool'}
			<Choice
				value={String(value.value)}
				options={[
					{ value: 'true', label: component?.type === 'binary_sensor' ? 'active' : 'on' },
					{ value: 'false', label: component?.type === 'binary_sensor' ? 'not active' : 'off' }
				]}
				onchange={(v) => (value.value = v === 'true')}
				class="w-32"
			/>
		{:else if kind === 'number'}
			<Input
				type="number"
				step="any"
				class="w-24"
				value={String(value.value)}
				oninput={(e) => (value.value = Number(e.currentTarget.value))}
			/>
		{:else}
			<Input
				class="w-32"
				value={String(value.value)}
				oninput={(e) => (value.value = e.currentTarget.value)}
			/>
		{/if}
	{/if}
</div>
