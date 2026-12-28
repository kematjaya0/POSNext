<template>
	<div v-if="video?.length" class="flex w-full flex-wrap gap-2" data-test="daftar-video">
		<div v-for="(url, index) in video" :key="url" class="flex w-36 flex-col">
			<!-- #t=0.1: tanpa itu Safari menampilkan kotak kosong sebelum diputar -->
			<video
				:src="`${url}#t=0.1`"
				class="h-24 w-36 rounded-md bg-black object-contain"
				controls
				playsinline
				preload="metadata"
				:aria-label="__('Video {0}', [index + 1])"
			/>
			<a
				:href="url"
				target="_blank"
				rel="noopener"
				class="flex min-h-[44px] items-center text-xs underline"
			>
				{{ __("Buka video {0}", [index + 1]) }}
			</a>
		</div>
	</div>
</template>

<script setup>
// Video bukti di daftar/persetujuan. Hanya metadata yang diunduh sampai diputar.
defineProps({ video: { type: Array, default: () => [] } });
</script>
