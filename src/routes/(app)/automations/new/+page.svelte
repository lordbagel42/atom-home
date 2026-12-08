<script lang="ts">
	import AutomationEditor from '#lib/components/home/AutomationEditor.svelte';
	import { getLive } from '#lib/live.svelte.js';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
	const live = getLive();
</script>

<svelte:head><title>New automation · Atom Home</title></svelte:head>

<h1 class="mb-8 text-2xl font-semibold tracking-tight">New automation</h1>
<AutomationEditor
	devices={live.devices}
	hasLocation={data.home.latitude !== null}
	initial={{
		name: '',
		enabled: true,
		spec: {
			when: { type: 'time', at: '07:00', days: [0, 1, 2, 3, 4, 5, 6] },
			onlyIf: [],
			between: null,
			actions: [],
			cooldownSeconds: 60
		}
	}}
/>
