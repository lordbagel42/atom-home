<script lang="ts">
	import { page } from '$app/state';
	import { Button } from '#lib/components/ui/button/index.js';
	import * as Card from '#lib/components/ui/card/index.js';
</script>

<svelte:head><title>Sign in · Atom Home</title></svelte:head>

<main class="grid min-h-dvh place-items-center p-6">
	<Card.Root class="w-full max-w-sm">
		<Card.Header>
			<Card.Title class="text-xl">Atom Home</Card.Title>
			<Card.Description>
				Dashboards and automations for the devices on your Atom team. Sign in with Atom and approve
				access to your team.
			</Card.Description>
		</Card.Header>
		<Card.Content class="flex flex-col gap-3">
			{#if page.url.searchParams.has('denied')}
				<p class="text-sm text-destructive">Atom access was denied. Approve it to continue.</p>
			{/if}
			<Button href="/auth/atom" data-sveltekit-reload>Sign in with Atom</Button>
		</Card.Content>
	</Card.Root>
</main>
