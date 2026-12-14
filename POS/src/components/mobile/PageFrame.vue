<template>
	<!-- Stand-in for frappe-ui Dialog when a dialog component is rendered as a full page (asPage) -->
	<div class="page-frame" :class="options?.title ? 'p-4' : ''" data-test="page-frame">
		<h2 v-if="options?.title" class="mb-3 text-base font-semibold text-[#36414C]">
			{{ options.title }}
		</h2>
		<slot name="body-content" />
	</div>
</template>

<script setup>
defineProps({
	modelValue: { type: Boolean, default: true },
	options: { type: Object, default: () => ({}) },
})
</script>

<style scoped>
/* Dialog bodies cap their own height; on a page the shell body scrolls instead */
.page-frame :deep(.max-h-\[65vh\]) {
	max-height: none;
	overflow: visible;
}
</style>
