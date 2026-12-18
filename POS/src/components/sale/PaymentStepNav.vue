<template>
	<div class="flex shrink-0 flex-wrap items-center justify-between gap-2" data-test="step-nav">
		<button
			v-if="prev"
			type="button"
			class="h-11 rounded-lg border border-gray-300 bg-white px-4 text-sm font-semibold text-gray-800"
			data-test="step-prev"
			@click="$emit('go', prev.id)"
		>
			{{ __("Sebelumnya: {0}", [__(prev.label)]) }}
		</button>
		<span v-else />
		<button
			v-if="next"
			type="button"
			class="h-11 rounded-lg bg-orange-600 px-4 text-sm font-semibold text-white"
			data-test="step-next"
			@click="$emit('go', next.id)"
		>
			{{ __("Berikutnya: {0}", [__(next.label)]) }}
		</button>
	</div>
</template>

<script setup>
defineProps({ prev: Object, next: Object });
defineEmits(["go"]);
</script>
