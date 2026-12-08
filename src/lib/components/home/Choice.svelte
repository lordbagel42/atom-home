<script lang="ts">
	import * as Select from '#lib/components/ui/select/index.js';

	let {
		value,
		options,
		onchange,
		placeholder = 'Choose…',
		class: className = '',
		disabled = false
	}: {
		value: string | undefined;
		options: { value: string; label: string }[];
		onchange: (value: string) => void;
		placeholder?: string;
		class?: string;
		disabled?: boolean;
	} = $props();

	const label = $derived(options.find((o) => o.value === value)?.label);
</script>

<Select.Root type="single" {value} {disabled} onValueChange={(v) => v && onchange(v)}>
	<Select.Trigger class={className}>{label ?? placeholder}</Select.Trigger>
	<Select.Content>
		{#each options as option (option.value)}
			<Select.Item value={option.value} label={option.label}>{option.label}</Select.Item>
		{/each}
	</Select.Content>
</Select.Root>
