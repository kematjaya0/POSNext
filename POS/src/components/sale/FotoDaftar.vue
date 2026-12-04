<template>
	<div v-if="foto?.length" class="flex w-full flex-wrap gap-1.5" data-test="daftar-foto">
		<a
			v-for="(url, index) in foto"
			:key="url"
			:href="url"
			target="_blank"
			rel="noopener"
			class="block h-14 w-14 overflow-hidden rounded-md border border-gray-200"
			:aria-label="__('Buka foto {0}', [index + 1])"
		>
			<img :src="url" class="h-full w-full object-cover" loading="lazy" alt="" />
		</a>
	</div>
</template>

<script setup>
// Thumbnail foto dokumentasi di daftar permohonan; ketuk untuk membuka ukuran penuh.
defineProps({ foto: { type: Array, default: () => [] } });
</script>
