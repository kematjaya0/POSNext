<template>
	<div
		v-if="visible"
		class="top-progress pointer-events-none absolute inset-x-0 top-0 z-10 h-[3px] overflow-hidden"
		role="progressbar"
		:aria-label="__('Memuat')"
		data-test="top-progress"
	>
		<div class="top-progress-bar h-full w-1/3 bg-[#DC4C31]"></div>
	</div>
</template>

<script setup>
import { useTopProgress } from "@/composables/useTopProgress"

const { visible } = useTopProgress()
</script>
