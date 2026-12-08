<script lang="ts">
	import { invalidate } from '$app/navigation';
	import { Button } from '#lib/components/ui/button/index.js';
	import { Textarea } from '#lib/components/ui/textarea/index.js';
	import { describeOp } from '#lib/describe.js';
	import type { Op } from '#lib/server/ops.js';
	import type { DeviceView } from '#lib/types.js';
	import { toast } from 'svelte-sonner';
	import { ArrowUp, RotateCcw, Sparkles } from '@lucide/svelte';
	import { tick } from 'svelte';

	let {
		enabled,
		devices,
		automations,
		proposal
	}: {
		enabled: boolean;
		devices: DeviceView[];
		automations: { id: number; name: string }[];
		proposal: { id: number; summary: string; ops: Op[] } | null;
	} = $props();

	type Entry = { role: 'user' | 'assistant'; text: string; tools: string[] };
	let entries = $state<Entry[]>([]);
	let draft = $state('');
	let busy = $state(false);
	let applying = $state(false);
	let scroller: HTMLElement | undefined = $state();

	const TOOL_LABELS: Record<string, string> = {
		home_overview: 'Read the home',
		get_dashboard: 'Read a dashboard',
		recent_runs: 'Read recent runs',
		propose_changes: 'Proposed changes'
	};

	async function scrollDown() {
		await tick();
		scroller?.scrollTo({ top: scroller.scrollHeight });
	}

	async function submit(e?: Event) {
		e?.preventDefault();
		const message = draft.trim();
		if (!message || busy) return;
		draft = '';
		busy = true;
		entries.push({ role: 'user', text: message, tools: [] });
		entries.push({ role: 'assistant', text: '', tools: [] });
		void scrollDown();
		try {
			const res = await fetch('/api/assistant', {
				method: 'POST',
				headers: { 'content-type': 'application/json' },
				body: JSON.stringify({ message })
			});
			if (!res.ok || !res.body)
				throw new Error((await res.json().catch(() => null))?.message ?? res.statusText);
			const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
			let buffer = '';
			for (;;) {
				const { value, done } = await reader.read();
				if (done) break;
				buffer += value;
				const lines = buffer.split('\n');
				buffer = lines.pop() ?? '';
				for (const line of lines) {
					if (!line.trim()) continue;
					const event = JSON.parse(line) as {
						type: string;
						delta?: string;
						name?: string;
						isError?: boolean;
						error?: { message?: string };
					};
					const last = entries[entries.length - 1];
					if (event.type === 'text_delta' && event.delta) last.text += event.delta;
					else if (event.type === 'tool_start' && event.name)
						last.tools.push(TOOL_LABELS[event.name] ?? event.name);
					else if (event.type === 'turn_end' && event.error)
						last.text += `\n\n${event.error.message ?? 'The assistant stopped.'}`;
					void scrollDown();
				}
			}
		} catch (err) {
			entries[entries.length - 1].text = `Something went wrong: ${(err as Error).message}`;
		} finally {
			busy = false;
			await invalidate('app:home');
			void scrollDown();
		}
	}

	async function answer(action: 'apply' | 'discard') {
		if (!proposal) return;
		applying = true;
		const res = await fetch(`/api/proposals/${proposal.id}`, {
			method: 'POST',
			headers: { 'content-type': 'application/json' },
			body: JSON.stringify({ action })
		});
		const body = (await res.json().catch(() => ({}))) as { errors?: string[]; message?: string };
		applying = false;
		if (res.ok) toast.success(action === 'apply' ? 'Applied' : 'Discarded');
		else toast.error(body.errors?.join('\n') ?? body.message ?? 'Could not apply');
		await invalidate('app:home');
	}

	async function startOver() {
		await fetch('/api/assistant', { method: 'DELETE' });
		entries = [];
	}

	const examples = [
		'Turn the porch light on at sunset and off at 23:00',
		'Put every device with a temperature sensor in the living room',
		'Tell me when the garage door is open for 10 minutes after 22:00'
	];
</script>

<div class="flex h-full flex-col">
	<div class="flex items-center justify-between border-b px-4 py-3">
		<div class="flex items-center gap-2 font-medium"><Sparkles class="size-4" /> Assistant</div>
		{#if entries.length}
			<Button variant="ghost" size="sm" onclick={startOver}><RotateCcw /> New chat</Button>
		{/if}
	</div>

	<div class="flex-1 overflow-y-auto px-4 py-4" bind:this={scroller}>
		{#if !enabled}
			<p class="text-sm text-muted-foreground">
				The assistant is off on this server. Set <code class="font-mono">AI_GATEWAY_API_KEY</code>,
				or
				<code class="font-mono">AGENT_BASE_URL</code> for another model server, to turn it on. Everything
				else works without it.
			</p>
		{:else if entries.length === 0}
			<p class="mb-4 text-sm text-muted-foreground">
				Describe what you want. The assistant drafts the rooms, dashboards, and automations, and
				nothing changes until you press Apply.
			</p>
			<div class="flex flex-col gap-2">
				{#each examples as example (example)}
					<button
						class="rounded-md border px-3 py-2 text-left text-sm text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
						onclick={() => {
							draft = example;
							void submit();
						}}
					>
						{example}
					</button>
				{/each}
			</div>
		{/if}

		<div class="flex flex-col gap-4">
			{#each entries as entry, i (i)}
				{#if entry.role === 'user'}
					<div class="self-end rounded-lg bg-secondary px-3 py-2 text-sm whitespace-pre-wrap">
						{entry.text}
					</div>
				{:else}
					<div class="flex flex-col gap-1.5 text-sm">
						{#each entry.tools as tool, j (j)}
							<div class="font-mono text-xs text-muted-foreground">· {tool}</div>
						{/each}
						{#if entry.text}
							<div class="whitespace-pre-wrap">{entry.text}</div>
						{:else if busy && i === entries.length - 1}
							<div class="text-muted-foreground">Thinking…</div>
						{/if}
					</div>
				{/if}
			{/each}
		</div>
	</div>

	{#if proposal}
		<div class="mx-4 mb-3 rounded-lg border border-primary/40 bg-card p-3">
			<div class="mb-1 text-xs text-muted-foreground">Proposed changes</div>
			<div class="mb-2 text-sm font-medium">{proposal.summary}</div>
			<ul class="mb-3 flex max-h-48 flex-col gap-1 overflow-y-auto text-sm">
				{#each proposal.ops as op, i (i)}
					<li class="flex gap-2">
						<span class="text-muted-foreground">+</span><span>
							{describeOp({ devices, automations }, op)}
						</span>
					</li>
				{/each}
			</ul>
			<div class="flex gap-2">
				<Button size="sm" disabled={applying} onclick={() => answer('apply')}>Apply</Button>
				<Button size="sm" variant="outline" disabled={applying} onclick={() => answer('discard')}>
					Discard
				</Button>
			</div>
		</div>
	{/if}

	<form class="border-t p-3" onsubmit={submit}>
		<div class="relative">
			<Textarea
				bind:value={draft}
				rows={2}
				placeholder={enabled ? 'Ask for a change…' : 'Assistant is off'}
				disabled={!enabled}
				class="resize-none pr-12"
				onkeydown={(e) => {
					if (e.key === 'Enter' && !e.shiftKey) void submit(e);
				}}
			/>
			<Button
				type="submit"
				size="icon-sm"
				class="absolute right-2 bottom-2"
				disabled={!enabled || busy || !draft.trim()}
				aria-label="Send"
			>
				<ArrowUp />
			</Button>
		</div>
	</form>
</div>
