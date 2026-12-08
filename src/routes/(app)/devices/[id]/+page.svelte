<script lang="ts">
	import { invalidate } from '$app/navigation';
	import { page } from '$app/state';
	import { Badge } from '#lib/components/ui/badge/index.js';
	import { Button } from '#lib/components/ui/button/index.js';
	import { Input } from '#lib/components/ui/input/index.js';
	import Choice from '#lib/components/home/Choice.svelte';
	import WidgetView from '#lib/components/home/WidgetView.svelte';
	import { applyOps } from '#lib/control.js';
	import { getLive } from '#lib/live.svelte.js';
	import {
		chartableRoles,
		defaultWidgets,
		roleInfo,
		roles,
		templateKey,
		typeInfo,
		type Widget
	} from '#lib/model.js';
	import { displayName } from '#lib/types.js';
	import { ArrowDown, ArrowUp, Pencil, Trash2 } from '@lucide/svelte';
	import { toast } from 'svelte-sonner';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
	const live = getLive();

	const device = $derived(live.device(Number(page.params.id)));
	const key = $derived(device ? templateKey(device.components) : '');
	const saved = $derived(
		data.templates.find((t) => t.key === key)?.widgets ??
			(device ? defaultWidgets(device.components) : [])
	);
	const sharedWith = $derived(
		live.devices.filter((d) => d.id !== device?.id && templateKey(d.components) === key && key)
	);

	let editing = $state(false);
	let draft = $state<Widget[]>([]);
	let label = $state('');
	let saving = $state(false);
	let adding = $state<{ component: string; kind: Widget['kind']; role: string }>({
		component: '',
		kind: 'chart',
		role: ''
	});

	function edit() {
		draft = structuredClone($state.snapshot(saved));
		label = device?.label ?? '';
		editing = true;
	}

	function move(i: number, by: number) {
		const [w] = draft.splice(i, 1);
		draft.splice(i + by, 0, w);
	}

	function add() {
		if (!adding.component) return;
		const id = `${adding.component}-${adding.kind}-${Date.now().toString(36)}`;
		draft.push({
			id,
			kind: adding.kind,
			component: adding.component,
			...(adding.kind !== 'control' ? { role: adding.role } : {}),
			...(adding.kind === 'chart' ? { hours: 24 } : {})
		});
		adding = { component: '', kind: 'chart', role: '' };
	}

	async function save() {
		if (!device) return;
		saving = true;
		const ops: unknown[] = [{ op: 'setDashboard', deviceId: device.id, widgets: draft }];
		if ((label.trim() || null) !== device.label)
			ops.push({ op: 'renameDevice', deviceId: device.id, label: label.trim() || null });
		const errors = await applyOps(ops);
		saving = false;
		if (errors.length) return void toast.error(errors.join('\n'));
		editing = false;
		await invalidate('app:home');
	}

	async function placeIn(room: string) {
		if (!device) return;
		const errors = await applyOps([
			{ op: 'placeDevice', deviceId: device.id, room: room === '' ? null : room }
		]);
		if (errors.length) toast.error(errors.join('\n'));
		await invalidate('app:home');
	}

	const addComponent = $derived(device?.components.find((c) => c.name === adding.component));
	const roomName = $derived(data.rooms.find((r) => r.id === device?.roomId)?.name ?? '');
</script>

<svelte:head><title>{device ? displayName(device) : 'Device'} · Atom Home</title></svelte:head>

{#if !device}
	<p class="text-muted-foreground">This device is not on your Atom team.</p>
{:else}
	<div class="mb-6 flex flex-wrap items-start justify-between gap-4">
		<div class="min-w-0">
			{#if editing}
				<Input
					bind:value={label}
					placeholder={device.name}
					class="mb-1 h-9 max-w-xs text-lg"
					aria-label="Name"
				/>
			{:else}
				<h1 class="truncate text-2xl font-semibold tracking-tight">{displayName(device)}</h1>
			{/if}
			<div class="mt-1 flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
				<Badge variant={device.online ? 'default' : 'outline'}>
					{device.online ? 'Online' : 'Offline'}
				</Badge>
				<span class="font-mono text-xs">#{device.id} · {device.name}</span>
				{#if sharedWith.length}
					<span>· dashboard shared with {sharedWith.map(displayName).join(', ')}</span>
				{/if}
			</div>
		</div>
		<div class="flex items-center gap-2">
			<Choice
				value={roomName}
				options={[
					{ value: '', label: 'No room' },
					...data.rooms.map((r) => ({ value: r.name, label: r.name }))
				]}
				placeholder="No room"
				onchange={placeIn}
				class="w-40"
			/>
			{#if editing}
				<Button variant="outline" onclick={() => (editing = false)}>Cancel</Button>
				<Button disabled={saving} onclick={save}>Save</Button>
			{:else}
				<Button variant="outline" onclick={edit} disabled={!device.components.length}>
					<Pencil /> Edit
				</Button>
			{/if}
		</div>
	</div>

	{#if !device.components.length}
		<div class="rounded-lg border border-dashed p-8 text-sm text-muted-foreground">
			This device has not announced any components. Devices running the Atom SDK with components
			such as <code class="font-mono">Light</code> or
			<code class="font-mono">Sensor</code> get a dashboard automatically.
		</div>
	{:else if editing}
		<div class="flex flex-col gap-2">
			{#each draft as widget, i (widget.id)}
				{@const component = device.components.find((c) => c.name === widget.component)}
				<div class="flex flex-wrap items-center gap-3 rounded-lg border p-3">
					<Badge variant="outline" class="w-16 justify-center">{widget.kind}</Badge>
					<span class="min-w-0 flex-1 truncate text-sm">
						{widget.component}{widget.role && component
							? ` · ${roleInfo(component, widget.role).label}`
							: ''}
					</span>
					{#if widget.kind === 'chart'}
						<Choice
							value={String(widget.hours ?? 24)}
							options={[
								{ value: '6', label: '6 hours' },
								{ value: '24', label: '24 hours' },
								{ value: '168', label: '7 days' },
								{ value: '720', label: '30 days' }
							]}
							onchange={(v) => (widget.hours = Number(v))}
							class="w-32"
						/>
					{/if}
					<Button
						size="icon-sm"
						variant="ghost"
						aria-label="Move up"
						disabled={i === 0}
						onclick={() => move(i, -1)}
					>
						<ArrowUp />
					</Button>
					<Button
						size="icon-sm"
						variant="ghost"
						aria-label="Move down"
						disabled={i === draft.length - 1}
						onclick={() => move(i, 1)}
					>
						<ArrowDown />
					</Button>
					<Button
						size="icon-sm"
						variant="ghost"
						aria-label="Remove"
						onclick={() => draft.splice(i, 1)}
					>
						<Trash2 />
					</Button>
				</div>
			{/each}

			<div class="mt-2 flex flex-wrap items-center gap-2 rounded-lg border border-dashed p-3">
				<span class="text-sm text-muted-foreground">Add</span>
				<Choice
					value={adding.kind}
					options={[
						{ value: 'chart', label: 'Chart' },
						{ value: 'value', label: 'Value' },
						{ value: 'control', label: 'Control' }
					]}
					onchange={(v) => (adding = { ...adding, kind: v as Widget['kind'], role: '' })}
					class="w-28"
				/>
				<Choice
					value={adding.component}
					options={device.components.map((c) => ({
						value: c.name,
						label: `${c.name} (${typeInfo(c.type).label})`
					}))}
					placeholder="Component"
					onchange={(v) => (adding = { ...adding, component: v, role: '' })}
					class="w-48"
				/>
				{#if adding.kind !== 'control' && addComponent}
					<Choice
						value={adding.role}
						options={(adding.kind === 'chart'
							? chartableRoles(addComponent)
							: roles(addComponent)
						).map((r) => ({
							value: r,
							label: roleInfo(addComponent, r).label
						}))}
						placeholder="Reading"
						onchange={(v) => (adding.role = v)}
						class="w-36"
					/>
				{/if}
				<Button
					variant="outline"
					size="sm"
					disabled={!adding.component || (adding.kind !== 'control' && !adding.role)}
					onclick={add}
				>
					Add
				</Button>
			</div>
		</div>
	{:else}
		<div class="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
			{#each saved as widget (widget.id)}
				<WidgetView {device} {widget} />
			{/each}
		</div>
	{/if}
{/if}
