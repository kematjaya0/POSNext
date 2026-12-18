<template>
	<div class="shrink-0 space-y-2" data-test="payment-steps">
		<div class="flex gap-1.5 overflow-x-auto pb-1" role="tablist" :aria-label="__('Langkah pembayaran')">
			<button
				v-for="(step, index) in steps"
				:key="step.id"
				type="button"
				role="tab"
				:aria-selected="step.id === active"
				:data-step="step.id"
				:class="[
					'flex min-h-[52px] shrink-0 flex-col items-start rounded-lg border px-3 py-1 text-left',
					step.id === active ? 'border-orange-500 bg-orange-50' : 'border-gray-200 bg-white',
					!step.ok ? 'border-red-400' : '',
				]"
				@click="$emit('go', step.id)"
			>
				<span class="text-sm font-semibold text-gray-900">{{ index + 1 }}. {{ __(step.label) }}</span>
				<span :class="['text-xs', step.ok ? 'text-gray-500' : 'text-red-700']">
					{{ step.ok ? step.summary : __("Belum: {0}", [__(step.problem)]) }}
				</span>
			</button>
		</div>
	</div>
</template>

<script setup>
defineProps({
	steps: { type: Array, required: true },
	active: { type: String, required: true },
});
defineEmits(["go"]);
</script>
