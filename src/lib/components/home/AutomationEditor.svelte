<script lang="ts">
	import { goto, invalidate } from '$app/navigation';
	import { Button } from '#lib/components/ui/button/index.js';
	import { Input } from '#lib/components/ui/input/index.js';
	import { Label } from '#lib/components/ui/label/index.js';
	import { Switch } from '#lib/components/ui/switch/index.js';
	import { applyOps } from '#lib/control.js';
	import { DAY_NAMES, type Action, type AutomationSpec, type Comparison } from '#lib/model.js';
	import { displayName, type DeviceView } from '#lib/types.js';
	import { Plus, Trash2 } from '@lucide/svelte';
	import { toast } from 'svelte-sonner';
	import { untrack } from 'svelte';
	import Choice from './Choice.svelte';
	import ComparisonFields from './ComparisonFields.svelte';

	let {
		id = null,
		initial,
		devices,
		hasLocation
	}: {
		id?: number | null;
		initial: { name: string; enabled: boolean; spec: AutomationSpec };
		devices: DeviceView[];
		hasLocation: boolean;
	} = $props();

	// The editor owns its draft from here on; a different automation remounts it.
	let name = $state(untrack(() => initial.name));
	let enabled = $state(untrack(() => initial.enabled));
	let spec = $state(untrack(() => structuredClone(initial.spec)));
	let saving = $state(false);
	let errors = $state<string[]>([]);

	const blank = (): Comparison => ({ deviceId: 0, component: '', role: '', op: '>', value: 0 });
	const everyDay = [0, 1, 2, 3, 4, 5, 6];

	function setTrigger(type: string) {
		if (type === 'time') spec.when = { type: 'time', at: '07:00', days: everyDay };
		else if (type === 'sun')
			spec.when = { type: 'sun', event: 'sunset', offsetMinutes: 0, days: everyDay };
		else if (type === 'device') spec.when = { type: 'device', ...blank(), forSeconds: 0 };
		else spec.when = { type: 'manual' };
	}

	function toggleDay(day: number) {
		if (spec.when.type !== 'time' && spec.when.type !== 'sun') return;
		const days = spec.when.days.includes(day)
			? spec.when.days.filter((d) => d !== day)
			: [...spec.when.days, day];
		if (days.length) spec.when.days = days.sort();
	}

	function addAction(type: Action['type']) {
		if (type === 'control')
			spec.actions.push({ type: 'control', deviceId: 0, component: '', command: '' });
		else if (type === 'notify') spec.actions.push({ type: 'notify', title: '', body: '' });
		else spec.actions.push({ type: 'wait', seconds: 60 });
	}

	const controllable = $derived(devices.filter((d) => d.components.some((c) => c.function)));
	const hints: Record<string, string[]> = {
		switch: ['on', 'off', 'toggle'],
		light: ['on', 'off', 'toggle', '50%', '#ff8800', 'warm'],
		fan: ['on', 'off', 'low', 'medium', 'high', '60%'],
		thermostat: ['heat', 'cool', 'off', '21.5'],
		cover: ['open', 'close', 'stop', '50'],
		valve: ['open', 'close', 'stop', '50'],
		servo: ['min', 'center', 'max'],
		buzzer: ['beep', 'double', 'alarm', 'off'],
		counter: ['reset']
	};
	const commandHints = (deviceId: number, componentName: string) => {
		const c = devices
			.find((d) => d.id === deviceId)
			?.components.find((x) => x.name === componentName);
		if (!c) return [];
		return [...new Set([...(hints[c.type] ?? []), ...(c.options ?? [])])];
	};

	async function save() {
		saving = true;
		const op =
			id === null
				? { op: 'createAutomation', name, enabled, spec }
				: { op: 'updateAutomation', id, name, enabled, spec };
		errors = await applyOps([op]);
		saving = false;
		if (errors.length) return;
		toast.success('Saved');
		await invalidate('app:home');
		await goto('/automations');
	}

	async function remove() {
		if (id === null || !confirm(`Delete “${name}”?`)) return;
		const problems = await applyOps([{ op: 'deleteAutomation', id }]);
		if (problems.length) return void toast.error(problems.join('\n'));
		await invalidate('app:home');
		await goto('/automations');
	}
</script>

<div class="flex max-w-3xl flex-col gap-8">
	<div class="flex flex-wrap items-end gap-4">
		<div class="flex min-w-60 flex-1 flex-col gap-1.5">
			<Label for="name">Name</Label>
			<Input id="name" bind:value={name} placeholder="Porch light at sunset" />
		</div>
		<label class="flex items-center gap-2 pb-2 text-sm"><Switch bind:checked={enabled} /> On</label>
	</div>

	<section class="flex flex-col gap-3">
		<h2 class="font-medium">When</h2>
		<Choice
			value={spec.when.type}
			options={[
				{ value: 'time', label: 'At a time' },
				{ value: 'sun', label: 'At sunrise or sunset' },
				{ value: 'device', label: 'When a device changes' },
				{ value: 'manual', label: 'Only when run by hand (scene)' }
			]}
			onchange={setTrigger}
			class="w-64"
		/>
		{#if spec.when.type === 'time'}
			<Input type="time" class="w-32" bind:value={spec.when.at} />
		{:else if spec.when.type === 'sun'}
			{@const when = spec.when}
			<div class="flex flex-wrap items-center gap-2">
				<Input
					type="number"
					class="w-24"
					bind:value={when.offsetMinutes}
					aria-label="Offset in minutes"
				/>
				<span class="text-sm text-muted-foreground">minutes after</span>
				<Choice
					value={when.event}
					options={[
						{ value: 'sunrise', label: 'sunrise' },
						{ value: 'sunset', label: 'sunset' }
					]}
					onchange={(v) => (when.event = v as 'sunrise' | 'sunset')}
					class="w-32"
				/>
			</div>
			{#if !hasLocation}
				<p class="text-sm text-amber-500">
					Set the home's location in Settings first, so sunrise and sunset are right.
				</p>
			{/if}
		{:else if spec.when.type === 'device'}
			{@const when = spec.when}
			<ComparisonFields
				bind:value={
					() => when,
					(v) => {
						spec.when = { ...v, type: 'device', forSeconds: when.forSeconds };
					}
				}
				{devices}
			/>
			<div class="flex items-center gap-2 text-sm text-muted-foreground">
				for at least <Input type="number" min="0" class="w-24" bind:value={when.forSeconds} /> seconds
			</div>
		{/if}
		{#if spec.when.type === 'time' || spec.when.type === 'sun'}
			{@const when = spec.when}
			<div class="flex flex-wrap gap-1.5">
				{#each DAY_NAMES as day, i (day)}
					<Button
						size="sm"
						variant={when.days.includes(i) ? 'default' : 'outline'}
						onclick={() => toggleDay(i)}
					>
						{day}
					</Button>
				{/each}
			</div>
		{/if}
	</section>

	{#if spec.when.type !== 'manual'}
		<section class="flex flex-col gap-3">
			<h2 class="font-medium">Only if</h2>
			{#each spec.onlyIf, i (i)}
				<div class="flex items-center gap-2">
					<ComparisonFields bind:value={spec.onlyIf[i]} {devices} />
					<Button
						size="icon-sm"
						variant="ghost"
						aria-label="Remove condition"
						onclick={() => spec.onlyIf.splice(i, 1)}
					>
						<Trash2 />
					</Button>
				</div>
			{/each}
			<div class="flex flex-wrap items-center gap-3">
				<Button size="sm" variant="outline" onclick={() => spec.onlyIf.push(blank())}>
					<Plus /> Condition
				</Button>
				<label class="flex items-center gap-2 text-sm">
					<Switch
						checked={spec.between !== null}
						onCheckedChange={(on) =>
							(spec.between = on ? { after: '22:00', before: '06:00' } : null)}
					/>
					Only between
				</label>
				{#if spec.between}
					<Input type="time" class="w-32" bind:value={spec.between.after} />
					<span class="text-sm text-muted-foreground">and</span>
					<Input type="time" class="w-32" bind:value={spec.between.before} />
				{/if}
			</div>
		</section>
	{/if}

	<section class="flex flex-col gap-3">
		<h2 class="font-medium">Do</h2>
		{#each spec.actions as action, i (i)}
			<div class="flex flex-wrap items-center gap-2 rounded-lg border p-3">
				<span class="w-6 font-mono text-xs text-muted-foreground">{i + 1}</span>
				{#if action.type === 'control'}
					{@const device = devices.find((d) => d.id === action.deviceId)}
					<Choice
						value={action.deviceId ? String(action.deviceId) : undefined}
						options={controllable.map((d) => ({ value: String(d.id), label: displayName(d) }))}
						placeholder="Device"
						onchange={(v) => {
							action.deviceId = Number(v);
							action.component = '';
						}}
						class="w-40"
					/>
					{#if device}
						<Choice
							value={action.component || undefined}
							options={device.components
								.filter((c) => c.function)
								.map((c) => ({ value: c.name, label: c.name }))}
							placeholder="Component"
							onchange={(v) => (action.component = v)}
							class="w-36"
						/>
					{/if}
					{#if action.component}
						<Input
							class="w-40"
							bind:value={action.command}
							placeholder="Command"
							list="hints-{i}"
						/>
						<datalist id="hints-{i}">
							{#each commandHints(action.deviceId, action.component) as hint (hint)}<option
									value={hint}
								></option>{/each}
						</datalist>
					{/if}
				{:else if action.type === 'notify'}
					<Input class="w-48" bind:value={action.title} placeholder="Title" />
					<Input
						class="min-w-40 flex-1"
						bind:value={action.body}
						placeholder="Details (optional)"
					/>
				{:else}
					<span class="text-sm text-muted-foreground">Wait</span>
					<Input type="number" min="1" class="w-24" bind:value={action.seconds} />
					<span class="text-sm text-muted-foreground">seconds</span>
				{/if}
				<Button
					size="icon-sm"
					variant="ghost"
					class="ml-auto"
					aria-label="Remove action"
					onclick={() => spec.actions.splice(i, 1)}
				>
					<Trash2 />
				</Button>
			</div>
		{/each}
		<div class="flex gap-2">
			<Button size="sm" variant="outline" onclick={() => addAction('control')}>
				<Plus /> Control a device
			</Button>
			<Button size="sm" variant="outline" onclick={() => addAction('notify')}>
				<Plus /> Notify
			</Button>
			<Button size="sm" variant="outline" onclick={() => addAction('wait')}><Plus /> Wait</Button>
		</div>
	</section>

	<section class="flex items-center gap-2 text-sm text-muted-foreground">
		Run at most once every <Input
			type="number"
			min="0"
			class="w-24"
			bind:value={spec.cooldownSeconds}
		/> seconds
	</section>

	{#if errors.length}
		<ul class="rounded-lg border border-destructive/50 p-3 text-sm text-destructive">
			{#each errors as error, i (i)}<li>{error}</li>{/each}
		</ul>
	{/if}

	<div class="flex gap-2">
		<Button disabled={saving || !name.trim() || !spec.actions.length} onclick={save}>Save</Button>
		<Button variant="outline" href="/automations">Cancel</Button>
		{#if id !== null}<Button variant="destructive" class="ml-auto" onclick={remove}>
				Delete
			</Button>{/if}
	</div>
</div>
