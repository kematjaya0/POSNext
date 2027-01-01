<template>
	<div class="overflow-hidden rounded-lg border border-gray-200" data-test="daftar-shift-otomatis">
		<div v-if="loading && !items.length" class="px-4 py-8 text-center text-sm text-gray-500">{{ __("Memuat...") }}</div>
		<div v-else-if="!items.length" class="px-4 py-8 text-center text-sm text-gray-500" data-test="kosong">
			{{ __("Tidak ada shift yang perlu diperiksa.") }}
		</div>
		<ul v-else class="divide-y divide-gray-100">
			<li v-for="doc in items" :key="doc.name" class="flex flex-col gap-2 px-3 py-3" :data-test="`shift-${doc.opening_shift}`">
				<div class="flex flex-wrap items-start justify-between gap-x-4 gap-y-1">
					<div>
						<div class="font-semibold text-gray-900">
							{{ doc.kasir_nama }}
							<span class="ms-1 rounded bg-gray-100 px-1.5 py-0.5 text-xs font-normal text-gray-600">{{ doc.pos_profile }}</span>
						</div>
						<div class="text-xs text-gray-500">{{ __("Dibuka {0}", [doc.dibuka.slice(0, 16)]) }}</div>
					</div>
					<div class="text-end text-sm">
						<div>{{ __("Omset") }} <b>{{ formatRupiah(doc.omset) }}</b></div>
						<div>{{ __("Total cash") }} <b>{{ formatRupiah(doc.tunai) }}</b></div>
					</div>
				</div>
				<div v-if="doc.belum_selesai.length" class="rounded-md bg-amber-50 px-3 py-2 text-xs text-amber-900">
					<div class="font-semibold">
						{{ __("Belum selesai (uang tunai {0})", [formatRupiah(doc.tunai_belum_selesai)]) }}
					</div>
					<div v-for="b in doc.belum_selesai" :key="b.names.join()" class="flex justify-between gap-2">
						<span class="truncate">{{ b.pelanggan }} · {{ b.cara.join(", ") }}</span>
						<span>{{ formatRupiah(b.total) }}</span>
					</div>
				</div>
				<div class="flex justify-end">
					<Button variant="solid" theme="blue" data-test="diperiksa" :loading="acting === doc.name" @click="periksa(doc)">
						{{ __("Sudah diperiksa") }}
					</Button>
				</div>
			</li>
		</ul>
	</div>
</template>

<script setup>
/** Kotak Persetujuan: shift yang ditutup otomatis jam 12 malam (nextend.tutup_otomatis). */
import { pesanDari, shiftDiperiksa, shiftDiperiksaPesan } from "@/composables/approvalActions";
import { formatRupiah } from "@/utils/angkaId";
import { Button } from "frappe-ui";
import { ref } from "vue";

defineProps({ items: { type: Array, default: () => [] }, loading: Boolean });
const emit = defineEmits(["done", "error"]);

const acting = ref("");

async function periksa(doc) {
	acting.value = doc.name;
	try {
		await shiftDiperiksa(doc.name);
		emit("done", { message: shiftDiperiksaPesan(doc) });
	} catch (err) {
		emit("error", pesanDari(err));
	} finally {
		acting.value = "";
	}
}
</script>
