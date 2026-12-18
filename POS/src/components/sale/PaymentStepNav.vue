<template>
	<div class="flex shrink-0 flex-wrap items-center justify-between gap-2" data-test="step-nav">
		<button
			v-if="prev"
			type="button"
			class="min-h-[44px] rounded-lg border-2 border-gray-300 bg-white px-4 text-[15px] font-semibold text-gray-800"
			data-test="step-prev"
			@click="$emit('go', prev.id)"
		>
			{{ __("Sebelumnya: {0}", [prev.raw ? prev.label : __(prev.label)]) }}
		</button>
		<span v-else />
		<button
			v-if="next"
			type="button"
			class="min-h-[44px] rounded-lg bg-orange-600 px-4 text-[15px] font-semibold text-white"
			data-test="step-next"
			@click="$emit('go', next.id)"
		>
			{{ __("Berikutnya: {0}", [next.raw ? next.label : __(next.label)]) }}
		</button>
	</div>
</template>

<script setup>
defineProps({ prev: Object, next: Object });
defineEmits(["go"]);
</script>
