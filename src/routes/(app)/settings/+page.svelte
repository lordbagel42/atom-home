<script lang="ts">
	import { invalidate } from '$app/navigation';
	import { Button } from '#lib/components/ui/button/index.js';
	import * as Card from '#lib/components/ui/card/index.js';
	import { Input } from '#lib/components/ui/input/index.js';
	import { Label } from '#lib/components/ui/label/index.js';
	import { applyOps } from '#lib/control.js';
	import { Trash2 } from '@lucide/svelte';
	import { toast } from 'svelte-sonner';
	import { untrack } from 'svelte';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	let latitude = $state(
		untrack(() => (data.home.latitude === null ? '' : Math.round(data.home.latitude * 1e4) / 1e4))
	);
	let longitude = $state(
		untrack(() => (data.home.longitude === null ? '' : Math.round(data.home.longitude * 1e4) / 1e4))
	);
	let timezone = $state(
		untrack(() =>
			data.home.timezone === 'UTC'
				? Intl.DateTimeFormat().resolvedOptions().timeZone
				: data.home.timezone
		)
	);
	let newRoom = $state('');
	let names = $state<Record<number, string>>({});

	async function run(ops: unknown[], done = 'Saved') {
		const errors = await applyOps(ops);
		if (errors.length) return void toast.error(errors.join('\n'));
		toast.success(done);
		await invalidate('app:home');
	}

	function locate() {
		navigator.geolocation.getCurrentPosition(
			(p) => {
				latitude = Math.round(p.coords.latitude * 1000) / 1000;
				longitude = Math.round(p.coords.longitude * 1000) / 1000;
			},
			() => toast.error('The browser would not share a location')
		);
	}
</script>

<svelte:head><title>Settings · Atom Home</title></svelte:head>

<h1 class="mb-8 text-2xl font-semibold tracking-tight">Settings</h1>

<div class="flex max-w-2xl flex-col gap-6">
	<Card.Root>
		<Card.Header>
			<Card.Title>Location</Card.Title>
			<Card.Description>
				Used for sunrise and sunset, and for the time of day automations run at.
			</Card.Description>
		</Card.Header>
		<Card.Content class="flex flex-wrap items-end gap-3">
			<div class="flex flex-col gap-1.5">
				<Label for="lat">Latitude</Label>
				<Input id="lat" type="number" step="any" class="w-32" bind:value={latitude} />
			</div>
			<div class="flex flex-col gap-1.5">
				<Label for="lon">Longitude</Label>
				<Input id="lon" type="number" step="any" class="w-32" bind:value={longitude} />
			</div>
			<div class="flex flex-col gap-1.5">
				<Label for="tz">Time zone</Label>
				<Input id="tz" class="w-48" bind:value={timezone} />
			</div>
			<Button variant="outline" onclick={locate}>Use my location</Button>
			<Button
				disabled={latitude === '' || longitude === ''}
				onclick={() =>
					run([
						{
							op: 'setLocation',
							latitude: Number(latitude),
							longitude: Number(longitude),
							timezone
						}
					])}
			>
				Save
			</Button>
		</Card.Content>
	</Card.Root>

	<Card.Root>
		<Card.Header>
			<Card.Title>Rooms</Card.Title>
			<Card.Description>
				Group devices on the home screen. Put a device in a room from its page.
			</Card.Description>
		</Card.Header>
		<Card.Content class="flex flex-col gap-2">
			{#each data.rooms as room (room.id)}
				<div class="flex items-center gap-2">
					<Input
						value={names[room.id] ?? room.name}
						oninput={(e) => (names[room.id] = e.currentTarget.value)}
						class="max-w-xs"
					/>
					{#if names[room.id] && names[room.id] !== room.name}
						<Button
							size="sm"
							variant="outline"
							onclick={() =>
								run([{ op: 'renameRoom', room: room.name, name: names[room.id] }], 'Renamed')}
						>
							Rename
						</Button>
					{/if}
					<Button
						size="icon-sm"
						variant="ghost"
						aria-label="Remove room"
						onclick={() => run([{ op: 'deleteRoom', room: room.name }], 'Removed')}
					>
						<Trash2 />
					</Button>
				</div>
			{/each}
			<form
				class="mt-2 flex gap-2"
				onsubmit={(e) => {
					e.preventDefault();
					if (newRoom.trim())
						void run([{ op: 'createRoom', name: newRoom.trim() }], 'Added').then(
							() => (newRoom = '')
						);
				}}
			>
				<Input bind:value={newRoom} placeholder="Kitchen" class="max-w-xs" />
				<Button type="submit" variant="outline">Add room</Button>
			</form>
		</Card.Content>
	</Card.Root>
</div>
