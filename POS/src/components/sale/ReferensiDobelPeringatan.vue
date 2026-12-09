<template>
	<div class="flex flex-col gap-2 rounded-lg border border-amber-300 bg-amber-50 p-3 text-start" data-test="referensi-dobel">
		<div class="text-sm font-semibold text-amber-900">{{ __("No. referensi ini sudah pernah dipakai") }}</div>
		<p class="text-sm text-amber-900" data-test="referensi-dobel-pesan">{{ peringatan.pesan }}</p>
		<label class="flex flex-col gap-0.5 text-xs text-amber-900">
			{{ __("Catatan untuk Kepala Toko (opsional)") }}
			<input
				v-model="catatan"
				data-test="referensi-dobel-catatan"
				type="text"
				class="h-9 rounded border border-amber-300 bg-white px-2 text-sm"
				:placeholder="__('mis. customer transfer lagi, bukti baru')"
			/>
		</label>
		<div class="flex flex-wrap justify-end gap-2">
			<Button variant="subtle" data-test="referensi-dobel-ganti" @click="emit('ganti')">
				{{ __("Ganti no. referensi") }}
			</Button>
			<Button variant="solid" theme="blue" data-test="referensi-dobel-lanjut" @click="emit('lanjut', catatan.trim())">
				{{ __("Lanjutkan, minta persetujuan Kepala Toko") }}
			</Button>
		</div>
	</div>
</template>

<script setup>
import { Button } from "frappe-ui";
import { ref } from "vue";

defineProps({ peringatan: { type: Object, required: true } });
const emit = defineEmits(["lanjut", "ganti"]);
const catatan = ref("");
</script>
