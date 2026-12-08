<script lang="ts">
	import { invalidate } from '$app/navigation';
	import { Badge } from '#lib/components/ui/badge/index.js';
	import { Button } from '#lib/components/ui/button/index.js';
	import * as Card from '#lib/components/ui/card/index.js';
	import { Switch } from '#lib/components/ui/switch/index.js';
	import { applyOps } from '#lib/control.js';
	import { describeSpec } from '#lib/describe.js';
	import { getLive } from '#lib/live.svelte.js';
	import { Play, Plus } from '@lucide/svelte';
	import { toast } from 'svelte-sonner';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
	const live = getLive();
	$effect(() => {
		if (live.runs) void invalidate('app:runs');
	});

	async function setEnabled(id: number, enabled: boolean) {
		const errors = await applyOps([{ op: 'updateAutomation', id, enabled }]);
		if (errors.length) toast.error(errors.join('\n'));
		await invalidate('app:runs');
	}

	async function run(id: number) {
		const res = await fetch(`/api/automations/${id}/run`, { method: 'POST' });
		if (!res.ok) toast.error('Could not run it');
		await invalidate('app:runs');
	}

	const ago = (at: number) => {
		const s = Math.round((Date.now() - at) / 1000);
		if (s < 60) return 'just now';
		if (s < 3600) return `${Math.round(s / 60)} min ago`;
		if (s < 86400) return `${Math.round(s / 3600)} h ago`;
		return `${Math.round(s / 86400)} d ago`;
	};
</script>

<svelte:head><title>Automations · Atom Home</title></svelte:head>

<div class="mb-8 flex items-end justify-between gap-4">
	<div>
		<h1 class="text-2xl font-semibold tracking-tight">Automations</h1>
		<p class="text-sm text-muted-foreground">
			Rules that run on their own, and scenes you run with one tap.
		</p>
	</div>
	<Button href="/automations/new"><Plus /> New</Button>
</div>

{#if data.automations.length === 0}
	<div class="rounded-lg border border-dashed p-10 text-center text-sm text-muted-foreground">
		No automations yet. Make one here, or ask the assistant: “turn the porch light on at sunset”.
	</div>
{/if}

<div class="flex flex-col gap-3">
	{#each data.automations as a (a.id)}
		<Card.Root class="gap-2 py-4">
			<Card.Content class="flex items-start gap-4 px-4">
				<Switch
					checked={a.enabled}
					onCheckedChange={(on) => setEnabled(a.id, on)}
					aria-label="On"
					class="mt-0.5"
				/>
				<a href="/automations/{a.id}" class="min-w-0 flex-1">
					<div class="font-medium hover:underline">{a.name}</div>
					<div class="text-sm text-muted-foreground">
						{describeSpec({ devices: live.devices }, a.spec)}
					</div>
					{#if a.lastRun}
						<div class="mt-1 flex items-center gap-2 text-xs text-muted-foreground">
							<Badge variant={a.lastRun.status === 'ok' ? 'outline' : 'destructive'}>
								{a.lastRun.status === 'ok' ? 'Ran' : 'Failed'}
							</Badge>
							{ago(a.lastRun.at)}
						</div>
					{/if}
				</a>
				<Button size="sm" variant="outline" onclick={() => run(a.id)}><Play /> Run</Button>
			</Card.Content>
		</Card.Root>
	{/each}
</div>
