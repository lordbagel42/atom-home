<script lang="ts">
	import { onMount } from 'svelte';

	let {
		deviceId,
		stateKey,
		hours = 24,
		unit = '',
		step = false
	}: {
		deviceId: number;
		stateKey: string;
		hours?: number;
		unit?: string;
		step?: boolean;
	} = $props();

	let points = $state<{ at: number; value: number }[]>([]);
	let loaded = $state(false);

	async function load() {
		const res = await fetch(
			`/api/history?device=${deviceId}&key=${encodeURIComponent(stateKey)}&hours=${hours}`
		);
		if (res.ok) points = await res.json();
		loaded = true;
	}

	onMount(() => {
		void load();
		const timer = setInterval(() => void load(), 60_000);
		return () => clearInterval(timer);
	});

	const W = 600;
	const H = 160;
	const PAD = 4;

	const view = $derived.by(() => {
		const end = Date.now();
		// Until there is a full window of history, stretch what there is across the chart.
		const start = Math.max(end - hours * 3600_000, points[0]?.at ?? 0);
		const values = points.map((p) => p.value);
		let min = Math.min(...values);
		let max = Math.max(...values);
		if (min === max) {
			min -= 1;
			max += 1;
		}
		const x = (at: number) => PAD + ((at - start) / (end - start)) * (W - PAD * 2);
		const y = (v: number) => H - PAD - ((v - min) / (max - min)) * (H - PAD * 2);
		let line = '';
		points.forEach((p, i) => {
			if (i === 0) line += `M${x(p.at)},${y(p.value)}`;
			else if (step) line += `H${x(p.at)}V${y(p.value)}`;
			else line += `L${x(p.at)},${y(p.value)}`;
		});
		if (points.length) line += `H${x(end)}`;
		const area = points.length ? `${line}V${H}H${x(points[0].at)}Z` : '';
		return { line, area, min, max, start };
	});

	const fmt = (v: number) => `${Math.round(v * 10) / 10}${unit}`;
	const span = $derived.by(() => {
		const minutes = Math.round((Date.now() - view.start) / 60_000);
		if (minutes < 120) return `${minutes} min`;
		if (minutes < 48 * 60) return `${Math.round(minutes / 60)} h`;
		return `${Math.round(minutes / 1440)} days`;
	});
</script>

<div class="flex flex-col gap-1">
	{#if !loaded}
		<div class="h-40 animate-pulse rounded-md bg-muted/40"></div>
	{:else if points.length < 2}
		<div
			class="grid h-40 place-items-center rounded-md border border-dashed text-sm text-muted-foreground"
		>
			Recording… the chart fills in as readings arrive.
		</div>
	{:else}
		<svg
			viewBox="0 0 {W} {H}"
			class="h-40 w-full"
			preserveAspectRatio="none"
			role="img"
			aria-label="History chart"
		>
			<path d={view.area} class="fill-chart-1/15" />
			<path
				d={view.line}
				class="fill-none stroke-chart-1"
				stroke-width="2"
				vector-effect="non-scaling-stroke"
			/>
		</svg>
		<div class="flex justify-between font-mono text-xs text-muted-foreground">
			<span>{span} ago</span>
			<span>{step ? '' : `${fmt(view.min)} – ${fmt(view.max)}`}</span>
			<span>now</span>
		</div>
	{/if}
</div>
