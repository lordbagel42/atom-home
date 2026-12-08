<script lang="ts">
	import * as Card from '#lib/components/ui/card/index.js';
	import { displayName, type DeviceView } from '#lib/types.js';
	import ComponentControl from './ComponentControl.svelte';

	let { device }: { device: DeviceView } = $props();
	const shown = $derived(device.components.slice(0, 4));
</script>

<Card.Root class="gap-3 py-4">
	<Card.Header class="px-4">
		<a href="/devices/{device.id}" class="flex items-center justify-between gap-2 hover:underline">
			<Card.Title class="truncate">{displayName(device)}</Card.Title>
			<span
				class="size-2 shrink-0 rounded-full {device.online
					? 'bg-emerald-500'
					: 'bg-muted-foreground/40'}"
				title={device.online ? 'Online' : 'Offline'}
			></span>
		</a>
	</Card.Header>
	<Card.Content class="flex flex-col gap-1 px-4">
		{#each shown as component (component.name)}
			<ComponentControl {device} {component} compact />
		{:else}
			<p class="text-sm text-muted-foreground">No components announced yet.</p>
		{/each}
		{#if device.components.length > shown.length}
			<a href="/devices/{device.id}" class="text-xs text-muted-foreground hover:underline">
				{device.components.length - shown.length} more
			</a>
		{/if}
	</Card.Content>
</Card.Root>
