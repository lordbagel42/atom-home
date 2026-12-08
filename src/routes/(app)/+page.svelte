<script lang="ts">
	import DeviceTile from '#lib/components/home/DeviceTile.svelte';
	import { getLive } from '#lib/live.svelte.js';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
	const live = getLive();

	const groups = $derived(
		[
			...data.rooms.map((room) => ({
				key: `room-${room.id}`,
				name: room.name,
				devices: live.devices.filter((d) => d.roomId === room.id)
			})),
			{
				key: 'none',
				name: data.rooms.length ? 'No room' : 'Devices',
				devices: live.devices.filter(
					(d) => d.roomId === null || !data.rooms.some((r) => r.id === d.roomId)
				)
			}
		].filter((g) => g.devices.length)
	);
	const online = $derived(live.devices.filter((d) => d.online).length);
</script>

<svelte:head><title>{data.home.name} · Atom Home</title></svelte:head>

<div class="mb-8 flex items-end justify-between gap-4">
	<div>
		<h1 class="text-2xl font-semibold tracking-tight">Home</h1>
		<p class="text-sm text-muted-foreground">{online} of {live.devices.length} devices online</p>
	</div>
</div>

{#if live.devices.length === 0}
	<div class="rounded-lg border border-dashed p-10 text-center">
		<p class="font-medium">No devices on this Atom team yet</p>
		<p class="mt-1 text-sm text-muted-foreground">
			Flash a board with an Atom firmware example and connect it with Atom Connect. It shows up here
			with a dashboard as soon as it says hello.
		</p>
	</div>
{/if}

{#each groups as group (group.key)}
	<section class="mb-8">
		<h2 class="mb-3 text-sm font-medium text-muted-foreground">{group.name}</h2>
		<div class="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
			{#each group.devices as device (device.id)}
				<DeviceTile {device} />
			{/each}
		</div>
	</section>
{/each}
