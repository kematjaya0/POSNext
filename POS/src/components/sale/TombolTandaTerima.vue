<!-- Tombol cetak tanda terima Sales Order: gabungan/terpisah untuk PT+CV, satu tombol bila
     hanya satu company. Pencetakannya milik pemanggil (event print). -->
<template>
	<div class="flex flex-wrap items-center gap-2">
		<Button
			v-for="pilihan in pilihanCetak"
			:key="pilihan.mode"
			:variant="pilihan.mode === 'terpisah' ? 'outline' : 'solid'"
			:theme="pilihan.mode === 'terpisah' ? 'gray' : 'blue'"
			size="lg"
			:class="{ '!bg-[#B83A23]': hp && !alasan && pilihan.mode !== 'terpisah' }"
			:disabled="Boolean(alasan)"
			@click="emit('print', pilihan.mode)"
		>
			<template #prefix><FeatherIcon name="printer" class="h-4 w-4" /></template>
			{{ pilihan.label }}
		</Button>
		<span v-if="alasan" data-test="tanda-terima-alasan" class="text-sm text-gray-600">{{
			alasan
		}}</span>
	</div>
</template>

<script setup>
import { isMobileUiActive } from "@/composables/useMotion";
import { Button, FeatherIcon } from "frappe-ui";
import { computed } from "vue";

const props = defineProps({
	terpisah: Boolean,
	printing: Boolean,
	offline: Boolean,
});
const emit = defineEmits(["print"]);
const hp = isMobileUiActive();

const pilihanCetak = computed(() =>
	props.terpisah
		? [
				{ mode: "gabungan", label: __("Cetak gabungan") },
				{ mode: "terpisah", label: __("Cetak terpisah") },
			]
		: [{ mode: "gabungan", label: __("Cetak tanda terima") }]
);
const alasan = computed(() => {
	if (props.offline) return __("Sedang offline. Cetak setelah tersambung lagi.");
	return props.printing ? __("Sedang menyiapkan cetakan…") : "";
});
</script>
