<template>
	<span
		class="skeleton-block block"
		:style="{ width, height, borderRadius: radius }"
		aria-hidden="true"
		data-test="skeleton"
	></span>
</template>

<script setup>
// Grey placeholder with a shimmer (transform only; static for reduced motion).
// Give it the size of the real content so nothing jumps when the data arrives.
defineProps({
	width: { type: String, default: "100%" },
	height: { type: String, default: "16px" },
	radius: { type: String, default: "8px" },
})
</script>
