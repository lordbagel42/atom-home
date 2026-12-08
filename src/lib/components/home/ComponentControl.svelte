<script lang="ts">
	import { Badge } from '#lib/components/ui/badge/index.js';
	import { Button } from '#lib/components/ui/button/index.js';
	import { Slider } from '#lib/components/ui/slider/index.js';
	import { Switch } from '#lib/components/ui/switch/index.js';
	import { Input } from '#lib/components/ui/input/index.js';
	import { send } from '#lib/control.js';
	import {
		asBool,
		asNumber,
		commandFor,
		formatValue,
		readState,
		text,
		typeInfo,
		type Component
	} from '#lib/model.js';
	import type { DeviceView } from '#lib/types.js';
	import Choice from './Choice.svelte';
	import { ChevronDown, ChevronUp, Minus, Plus } from '@lucide/svelte';

	let {
		device,
		component,
		compact = false
	}: { device: DeviceView; component: Component; compact?: boolean } = $props();

	const value = (role: string) => readState(device.variables, component, role);
	const has = (role: string) => component.states?.[role] !== undefined;
	const show = (role: string) => formatValue(component, role, value(role));
	const offline = $derived(!device.online);
	const attrs = $derived(component.attrs ?? {});
	const options = $derived(component.options ?? []);

	// A dragged slider keeps showing where it was dropped until the device reports back.
	let held = $state<Record<string, { value: number; until: number }>>({});
	function sliderValue(role: string, fallback = 0) {
		const h = held[role];
		if (h && h.until > Date.now()) return h.value;
		return asNumber(value(role)) ?? fallback;
	}
	async function commit(role: string, next: number) {
		held[role] = { value: next, until: Date.now() + 3000 };
		const ok = await send(device.id, component.name, commandFor(component, role, next));
		if (!ok) delete held[role];
	}
	const run = (command: string) => send(device.id, component.name, command);

	let textDraft = $state('');
</script>

{#snippet power()}
	<Switch
		checked={asBool(value('power'))}
		disabled={offline}
		aria-label={`${component.name} power`}
		onCheckedChange={(on) => run(on ? 'on' : 'off')}
	/>
{/snippet}

{#snippet slider(role: string, min: number, max: number, step = 1)}
	<Slider
		type="single"
		value={sliderValue(role, min)}
		{min}
		{max}
		{step}
		disabled={offline}
		aria-label={`${component.name} ${role}`}
		onValueCommit={(v: number) => commit(role, v)}
	/>
{/snippet}

{#snippet reading(role: string)}
	<span class="font-mono text-2xl tabular-nums">{show(role)}</span>
{/snippet}

{#if compact}
	<div class="flex min-h-9 items-center justify-between gap-3 [&>*:last-child]:shrink-0">
		<span class="min-w-0 truncate text-sm text-muted-foreground">{component.name}</span>
		{#if has('power') && component.function}
			{@render power()}
		{:else if component.type === 'cover' || component.type === 'valve'}
			<div class="flex items-center gap-1">
				<span class="mr-1 font-mono text-sm">{show('position')}</span>
				<Button
					size="icon-sm"
					variant="outline"
					aria-label="Open {component.name}"
					disabled={offline}
					onclick={() => run('open')}
				>
					<ChevronUp />
				</Button>
				<Button
					size="icon-sm"
					variant="outline"
					aria-label="Close {component.name}"
					disabled={offline}
					onclick={() => run('close')}
				>
					<ChevronDown />
				</Button>
			</div>
		{:else if component.type === 'thermostat'}
			<span class="font-mono text-sm">{show('temperature')} → {show('target')}</span>
		{:else if component.type === 'buzzer'}
			<Button size="sm" variant="outline" disabled={offline} onclick={() => run('beep')}>
				Beep
			</Button>
		{:else if component.type === 'state' && attrs.kind === 'bool'}
			<Switch
				checked={asBool(value('value'))}
				disabled={offline}
				onCheckedChange={(on) => run(on ? 'true' : 'false')}
			/>
		{:else}
			<span class="font-mono text-sm">{show(typeInfo(component.type).primary)}</span>
		{/if}
	</div>
{:else}
	<div class="flex flex-col gap-4">
		<div class="flex items-center justify-between gap-3">
			<div class="min-w-0">
				<div class="truncate font-medium">{component.name}</div>
				<div class="text-xs text-muted-foreground">{typeInfo(component.type).label}</div>
			</div>
			{#if has('power') && component.function}
				{@render power()}
			{/if}
		</div>

		{#if component.type === 'light'}
			{#if has('brightness')}
				<div class="flex items-center gap-3">
					{@render slider('brightness', 1, 100)}
					<span class="w-12 text-right font-mono text-sm">{show('brightness')}</span>
				</div>
			{/if}
			{#if has('color')}
				<label class="flex items-center gap-3 text-sm text-muted-foreground">
					Color
					<input
						type="color"
						class="h-8 w-14 cursor-pointer rounded border border-input bg-transparent"
						value={text(value('color')) || '#ffffff'}
						disabled={offline}
						onchange={(e) => run(e.currentTarget.value.toLowerCase())}
					/>
				</label>
			{/if}
			{#if has('effect') && options.length}
				<Choice
					value={text(value('effect'))}
					options={options.map((o) => ({ value: o, label: o }))}
					placeholder="Effect"
					disabled={offline}
					onchange={(o) => run(o)}
				/>
			{/if}
		{:else if component.type === 'fan'}
			<div class="flex items-center gap-3">
				{@render slider('speed', 1, 100)}
				<span class="w-12 text-right font-mono text-sm">{show('speed')}</span>
			</div>
			{#if options.length}
				<div class="flex gap-2">
					{#each options as preset (preset)}
						<Button size="sm" variant="outline" disabled={offline} onclick={() => run(preset)}>
							{preset}
						</Button>
					{/each}
				</div>
			{/if}
		{:else if component.type === 'thermostat'}
			{@const step = Number(attrs.step ?? 0.5)}
			<div class="flex items-end justify-between">
				<div>
					<div class="text-xs text-muted-foreground">Now</div>
					{@render reading('temperature')}
				</div>
				{#if has('action')}<Badge variant="outline">{show('action')}</Badge>{/if}
			</div>
			<div class="flex items-center gap-2">
				<span class="mr-auto text-sm text-muted-foreground">Target</span>
				<Button
					size="icon-sm"
					variant="outline"
					aria-label="Lower target"
					disabled={offline}
					onclick={() => run(String((asNumber(value('target')) ?? 20) - step))}
				>
					<Minus />
				</Button>
				<span class="w-16 text-center font-mono">{show('target')}</span>
				<Button
					size="icon-sm"
					variant="outline"
					aria-label="Raise target"
					disabled={offline}
					onclick={() => run(String((asNumber(value('target')) ?? 20) + step))}
				>
					<Plus />
				</Button>
			</div>
			{#if options.length}
				<Choice
					value={text(value('mode'))}
					options={options.map((o) => ({ value: o, label: o }))}
					disabled={offline}
					onchange={(o) => run(o)}
				/>
			{/if}
		{:else if component.type === 'cover' || component.type === 'valve'}
			<div class="flex items-center gap-3">
				{@render slider('position', 0, 100)}
				<span class="w-12 text-right font-mono text-sm">{show('position')}</span>
			</div>
			<div class="flex items-center gap-2">
				<Button size="sm" variant="outline" disabled={offline} onclick={() => run('open')}>
					Open
				</Button>
				<Button size="sm" variant="outline" disabled={offline} onclick={() => run('stop')}>
					Stop
				</Button>
				<Button size="sm" variant="outline" disabled={offline} onclick={() => run('close')}>
					Close
				</Button>
				{#if has('motion')}<span class="ml-auto text-xs text-muted-foreground">
						{show('motion')}
					</span>{/if}
			</div>
		{:else if component.type === 'servo'}
			{@const min = Number(attrs.min ?? 0)}
			{@const max = Number(attrs.max ?? 180)}
			<div class="flex items-center gap-3">
				{@render slider('angle', min, max)}
				<span class="w-12 text-right font-mono text-sm">{show('angle')}</span>
			</div>
			<div class="flex gap-2">
				{#each ['min', 'center', 'max'] as preset (preset)}
					<Button size="sm" variant="outline" disabled={offline} onclick={() => run(preset)}>
						{preset}
					</Button>
				{/each}
			</div>
		{:else if component.type === 'buzzer'}
			<div class="flex flex-wrap gap-2">
				{#each options.filter((o) => o !== 'off') as pattern (pattern)}
					<Button size="sm" variant="outline" disabled={offline} onclick={() => run(pattern)}>
						{pattern}
					</Button>
				{/each}
				<Button size="sm" variant="outline" disabled={offline} onclick={() => run('off')}>
					Stop
				</Button>
			</div>
		{:else if component.type === 'battery'}
			<div class="flex items-end justify-between">
				{@render reading('percent')}
				<span class="text-sm text-muted-foreground">
					{show('voltage')}{asBool(value('charging')) ? ' · charging' : ''}{asBool(value('low'))
						? ' · low'
						: ''}
				</span>
			</div>
		{:else if component.type === 'counter'}
			<div class="flex items-end justify-between">
				{@render reading('total')}
				{#if has('rate')}<span class="text-sm text-muted-foreground">{show('rate')}</span>{/if}
			</div>
			<Button
				size="sm"
				variant="outline"
				class="self-start"
				disabled={offline}
				onclick={() => run('reset')}
			>
				Reset
			</Button>
		{:else if component.type === 'state' && component.function}
			{#if attrs.kind === 'bool'}
				<Switch
					checked={asBool(value('value'))}
					disabled={offline}
					onCheckedChange={(on) => run(on ? 'true' : 'false')}
				/>
			{:else if attrs.kind === 'choice'}
				<Choice
					value={text(value('value'))}
					options={options.map((o) => ({ value: o, label: o }))}
					disabled={offline}
					onchange={(o) => run(o)}
				/>
			{:else if (attrs.kind === 'int' || attrs.kind === 'float') && attrs.min !== undefined && attrs.max !== undefined}
				<div class="flex items-center gap-3">
					{@render slider(
						'value',
						Number(attrs.min),
						Number(attrs.max),
						attrs.kind === 'int' ? 1 : 0.1
					)}
					<span class="w-14 text-right font-mono text-sm">{show('value')}</span>
				</div>
			{:else}
				<form
					class="flex gap-2"
					onsubmit={(e) => {
						e.preventDefault();
						if (textDraft.trim()) void run(textDraft.trim());
						textDraft = '';
					}}
				>
					<Input bind:value={textDraft} placeholder={show('value')} disabled={offline} />
					<Button type="submit" variant="outline" disabled={offline}>Set</Button>
				</form>
			{/if}
		{:else}
			{@render reading(typeInfo(component.type).primary)}
		{/if}
	</div>
{/if}
