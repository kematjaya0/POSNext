<template>
	<span
		v-if="faktur"
		class="text-xs font-medium"
		:class="faktur.kurang?.length ? 'text-amber-800' : 'text-gray-600'"
		data-test="spg-faktur-status"
	>
		{{ faktur.kurang?.length ? __("Faktur pajak · Data belum lengkap") : __("Faktur pajak diminta") }}
	</span>
</template>

<script setup>
defineProps({ faktur: Object });
</script>
