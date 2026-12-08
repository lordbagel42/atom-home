<script lang="ts">
	import * as Card from '#lib/components/ui/card/index.js';
	import { formatValue, readState, roleInfo, type Widget } from '#lib/model.js';
	import type { DeviceView } from '#lib/types.js';
	import Chart from './Chart.svelte';
	import ComponentControl from './ComponentControl.svelte';

	let { device, widget }: { device: DeviceView; widget: Widget } = $props();

	const component = $derived(device.components.find((c) => c.name === widget.component));
	const role = $derived(widget.role ?? '');
	const info = $derived(component && role ? roleInfo(component, role) : null);
	const title = $derived(
		widget.title || (info ? `${widget.component} ${info.label.toLowerCase()}` : widget.component)
	);
</script>

<Card.Root class="h-full gap-3 py-4 {widget.kind === 'chart' ? 'sm:col-span-2' : ''}">
	{#if !component}
		<Card.Content class="px-4 text-sm text-muted-foreground">
			{widget.component} is no longer on this device.
		</Card.Content>
	{:else if widget.kind === 'control'}
		<Card.Content class="px-4"><ComponentControl {device} {component} /></Card.Content>
	{:else if widget.kind === 'value'}
		<Card.Header class="px-4"><Card.Description>{title}</Card.Description></Card.Header>
		<Card.Content class="px-4">
			<span class="font-mono text-4xl tabular-nums">
				{formatValue(component, role, readState(device.variables, component, role))}
			</span>
		</Card.Content>
	{:else}
		<Card.Header class="flex-row items-baseline justify-between px-4">
			<Card.Description>{title}</Card.Description>
			<span class="font-mono text-sm">
				{formatValue(component, role, readState(device.variables, component, role))}
			</span>
		</Card.Header>
		<Card.Content class="px-4">
			<Chart
				deviceId={device.id}
				stateKey={component.states?.[role] ?? ''}
				hours={widget.hours ?? 24}
				unit={info?.unit ?? ''}
				step={info?.kind === 'bool'}
			/>
		</Card.Content>
	{/if}
</Card.Root>
