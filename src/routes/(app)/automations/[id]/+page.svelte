<script lang="ts">
	import AutomationEditor from '#lib/components/home/AutomationEditor.svelte';
	import { getLive } from '#lib/live.svelte.js';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
	const live = getLive();
</script>

<svelte:head><title>{data.automation.name} · Atom Home</title></svelte:head>

<h1 class="mb-8 text-2xl font-semibold tracking-tight">{data.automation.name}</h1>
{#key data.automation.id}
	<AutomationEditor
		id={data.automation.id}
		devices={live.devices}
		hasLocation={data.home.latitude !== null}
		initial={data.automation}
	/>
{/key}
