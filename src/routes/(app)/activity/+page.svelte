<script lang="ts">
	import { invalidate } from '$app/navigation';
	import { Badge } from '#lib/components/ui/badge/index.js';
	import { getLive } from '#lib/live.svelte.js';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
	const live = getLive();
	$effect(() => {
		if (live.runs) void invalidate('app:runs');
	});

	const when = (at: number) =>
		new Date(at).toLocaleString([], {
			month: 'short',
			day: 'numeric',
			hour: '2-digit',
			minute: '2-digit'
		});
</script>

<svelte:head><title>Activity · Atom Home</title></svelte:head>

<h1 class="mb-8 text-2xl font-semibold tracking-tight">Activity</h1>

<div class="grid gap-10 lg:grid-cols-2">
	<section>
		<h2 class="mb-3 text-sm font-medium text-muted-foreground">Notifications</h2>
		{#each data.notifications as n (n.id)}
			<div class="border-b py-3">
				<div class="flex justify-between gap-3">
					<span class="font-medium">{n.title}</span>
					<span class="shrink-0 font-mono text-xs text-muted-foreground">{when(n.at)}</span>
				</div>
				{#if n.body}<p class="text-sm text-muted-foreground">{n.body}</p>{/if}
			</div>
		{:else}
			<p class="text-sm text-muted-foreground">Automations with a Notify step post here.</p>
		{/each}
	</section>

	<section>
		<h2 class="mb-3 text-sm font-medium text-muted-foreground">Automation runs</h2>
		{#each data.runs as run (run.id)}
			<div class="border-b py-3">
				<div class="flex items-center justify-between gap-3">
					<a href="/automations/{run.automationId}" class="font-medium hover:underline">
						{run.name}
					</a>
					<span class="shrink-0 font-mono text-xs text-muted-foreground">{when(run.at)}</span>
				</div>
				<div class="mt-1 flex items-center gap-2 text-sm text-muted-foreground">
					<Badge variant={run.status === 'ok' ? 'outline' : 'destructive'}>
						{run.status === 'ok' ? 'Ran' : 'Failed'}
					</Badge>
					{run.trigger}
				</div>
				<ul class="mt-1 font-mono text-xs text-muted-foreground">
					{#each run.detail as line, i (i)}<li>{line}</li>{/each}
				</ul>
			</div>
		{:else}
			<p class="text-sm text-muted-foreground">Nothing has run yet.</p>
		{/each}
	</section>
</div>
