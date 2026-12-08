<script lang="ts">
	import { page } from '$app/state';
	import { Button } from '#lib/components/ui/button/index.js';
	import * as Sheet from '#lib/components/ui/sheet/index.js';
	import Assistant from '#lib/components/home/Assistant.svelte';
	import { Live, setLive } from '#lib/live.svelte.js';
	import { Bell, House, Menu, Settings, Sparkles, Workflow } from '@lucide/svelte';
	import { onMount, untrack } from 'svelte';
	import type { LayoutProps } from './$types';

	let { data, children }: LayoutProps = $props();

	const live = setLive(new Live(untrack(() => data.devices)));
	$effect(() => live.reset(data.devices));
	onMount(() => live.connect());

	let assistantOpen = $state(false);
	let navOpen = $state(false);

	const nav = [
		{ href: '/', label: 'Home', icon: House },
		{ href: '/automations', label: 'Automations', icon: Workflow },
		{ href: '/activity', label: 'Activity', icon: Bell },
		{ href: '/settings', label: 'Settings', icon: Settings }
	];
	const active = (href: string) =>
		href === '/'
			? page.url.pathname === '/' || page.url.pathname.startsWith('/devices')
			: page.url.pathname.startsWith(href);
</script>

{#snippet navLinks()}
	{#each nav as item (item.href)}
		<a
			href={item.href}
			onclick={() => (navOpen = false)}
			class="flex items-center gap-2.5 rounded-md px-3 py-2 text-sm transition-colors hover:bg-accent {active(
				item.href
			)
				? 'bg-accent text-foreground'
				: 'text-muted-foreground'}"
		>
			<item.icon class="size-4" />
			{item.label}
			{#if item.href === '/activity' && data.unread}
				<span
					class="ml-auto rounded-full bg-primary px-1.5 font-mono text-[11px] text-primary-foreground"
				>
					{data.unread}
				</span>
			{/if}
		</a>
	{/each}
{/snippet}

{#snippet assistant()}
	<Assistant
		enabled={data.assistantEnabled}
		devices={live.devices}
		automations={data.automationNames}
		proposal={data.proposal}
	/>
{/snippet}

<div class="flex min-h-dvh">
	<aside class="sticky top-0 hidden h-dvh w-56 shrink-0 flex-col border-r p-3 md:flex">
		<div class="mb-4 px-3 pt-2">
			<div class="font-semibold">{data.home.name}</div>
			<div class="flex items-center gap-1.5 text-xs text-muted-foreground">
				<span
					class="size-1.5 rounded-full {live.connected ? 'bg-emerald-500' : 'bg-muted-foreground'}"
				></span>
				{live.connected ? 'Live' : 'Connecting…'}
			</div>
		</div>
		<nav class="flex flex-col gap-0.5">{@render navLinks()}</nav>
		<form method="POST" action="/logout" class="mt-auto">
			<Button
				type="submit"
				variant="ghost"
				size="sm"
				class="w-full justify-start text-muted-foreground"
			>
				Sign out
			</Button>
		</form>
	</aside>

	<div class="flex min-w-0 flex-1 flex-col">
		<header
			class="sticky top-0 z-10 flex items-center gap-2 border-b bg-background/80 px-4 py-2 backdrop-blur md:hidden"
		>
			<Sheet.Root bind:open={navOpen}>
				<Sheet.Trigger>
					{#snippet child({ props })}<Button
							{...props}
							variant="ghost"
							size="icon"
							aria-label="Menu"
						>
							<Menu />
						</Button>{/snippet}
				</Sheet.Trigger>
				<Sheet.Content side="left" class="w-64 p-3">
					<div class="mb-4 px-3 pt-2 font-semibold">{data.home.name}</div>
					<nav class="flex flex-col gap-0.5">{@render navLinks()}</nav>
				</Sheet.Content>
			</Sheet.Root>
			<span class="font-semibold">{data.home.name}</span>
		</header>
		<main class="mx-auto w-full max-w-6xl flex-1 p-4 md:p-8">{@render children()}</main>
	</div>

	<aside class="sticky top-0 hidden h-dvh w-96 shrink-0 border-l xl:block">
		{@render assistant()}
	</aside>
</div>

<div class="fixed right-4 bottom-4 xl:hidden">
	<Sheet.Root bind:open={assistantOpen}>
		<Sheet.Trigger>
			{#snippet child({ props })}
				<Button {...props} size="lg" class="rounded-full shadow-lg">
					<Sparkles /> Assistant{data.proposal ? ' · 1' : ''}
				</Button>
			{/snippet}
		</Sheet.Trigger>
		<Sheet.Content side="right" class="w-full p-0 sm:max-w-md">{@render assistant()}</Sheet.Content>
	</Sheet.Root>
</div>
