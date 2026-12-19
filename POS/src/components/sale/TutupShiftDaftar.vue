<template>
	<div class="overflow-hidden rounded-lg border border-gray-200" data-test="daftar-tutup-shift">
		<div v-if="loading && !items.length" class="px-4 py-8 text-center text-sm text-gray-500">{{ __("Memuat...") }}</div>
		<div v-else-if="!items.length" class="px-4 py-8 text-center text-sm text-gray-500" data-test="kosong">
			{{ __("Tidak ada tutup shift yang menunggu persetujuan Anda.") }}
		</div>
		<ul v-else class="divide-y divide-gray-100">
			<li v-for="doc in items" :key="doc.opening_shift" class="flex flex-col gap-2 px-3 py-3" :data-test="`shift-${doc.opening_shift}`">
				<div class="flex flex-wrap items-start gap-x-4 gap-y-1">
					<div class="min-w-[10rem] flex-1">
						<div class="font-semibold text-gray-900">
							{{ doc.kasir_nama }}
							<span class="ms-1 rounded bg-gray-100 px-1.5 py-0.5 text-xs font-normal text-gray-600">{{ doc.pos_profile }}</span>
							<span v-if="doc.cadangan" class="ms-1 rounded bg-amber-50 px-1.5 py-0.5 text-xs font-normal text-amber-800">{{ __("Penyetuju cadangan") }}</span>
						</div>
						<div class="text-xs text-gray-500">{{ doc.opening_shift }}</div>
					</div>
					<div class="text-end">
						<div class="text-xs text-gray-500">{{ __("Total diserahkan") }}</div>
						<div class="font-semibold text-gray-900">{{ uang(totalDihitung(doc)) }}</div>
						<div class="text-xs" :class="doc.selisih ? 'text-red-700' : 'text-green-700'" data-test="selisih">
							{{ doc.selisih ? __("Selisih {0}", [uang(doc.selisih)]) : __("Selisih 0") }}
						</div>
					</div>
				</div>
				<ul class="rounded-md bg-gray-50 px-3 py-2 text-xs text-gray-700">
					<li v-for="m in doc.metode" :key="m.mode" class="flex gap-2">
						<span class="flex-1 truncate">{{ m.mode }}</span>
						<span class="text-gray-500">{{ __("Seharusnya {0}", [uang(m.seharusnya)]) }}</span>
						<span class="font-medium" :class="m.selisih ? 'text-red-700' : ''">{{ uang(m.dihitung) }}</span>
					</li>
				</ul>
				<p v-if="doc.catatan_selisih" class="text-sm text-gray-700" data-test="catatan">{{ __("Catatan kasir: {0}", [doc.catatan_selisih]) }}</p>
				<div v-if="tolak === doc.opening_shift" class="flex flex-col gap-2">
					<textarea
						v-model="alasan"
						data-test="alasan"
						rows="2"
						class="w-full rounded border border-gray-300 px-2 py-1 text-sm"
						:placeholder="__('Alasan (wajib, diteruskan ke kasir)')"
					/>
					<div class="flex justify-end gap-2">
						<Button variant="subtle" @click="tolak = ''">{{ __("Batal") }}</Button>
						<Button variant="solid" theme="red" data-test="konfirmasi-tolak" :loading="acting === doc.opening_shift" :disabled="!alasan.trim()" @click="putuskan(doc, 'tolak')">
							{{ __("Kirim ke kasir") }}
						</Button>
					</div>
				</div>
				<div v-else class="flex flex-wrap items-center justify-end gap-3">
					<Button variant="subtle" data-test="tolak" @click="mulaiTolak(doc)">{{ __("Minta hitung ulang") }}</Button>
					<Button variant="solid" theme="blue" data-test="setuju" :loading="acting === doc.opening_shift" @click="putuskan(doc, 'setuju')">
						{{ __("Setujui") }}
					</Button>
				</div>
			</li>
		</ul>
	</div>
</template>

<script setup>
/**
 * Kotak Persetujuan: hitungan tutup shift kasir yang dikirim ke HP (nextend.tutup_shift).
 * Satu baris = satu shift. Menolak wajib beralasan supaya kasir tahu harus apa.
 */
import { pesanDari, shiftSetujui, shiftSetujuiPesan, shiftTolak, shiftTolakPesan } from "@/composables/approvalActions";
import { formatRupiah } from "@/utils/angkaId";
import { Button } from "frappe-ui";
import { ref } from "vue";

defineProps({ items: { type: Array, default: () => [] }, loading: Boolean });
const emit = defineEmits(["done", "error"]);

const acting = ref("");
const tolak = ref("");
const alasan = ref("");

const uang = formatRupiah;
const totalDihitung = (doc) => doc.metode.reduce((sum, m) => sum + Number(m.dihitung || 0), 0);

function mulaiTolak(doc) {
	tolak.value = doc.opening_shift;
	alasan.value = "";
}

async function putuskan(doc, keputusan) {
	acting.value = doc.opening_shift;
	try {
		if (keputusan === "setuju") {
			await shiftSetujui(doc.opening_shift);
			emit("done", { message: shiftSetujuiPesan(doc) });
		} else {
			await shiftTolak(doc.opening_shift, alasan.value.trim());
			tolak.value = "";
			emit("done", { message: shiftTolakPesan(doc) });
		}
	} catch (err) {
		emit("error", pesanDari(err));
	} finally {
		acting.value = "";
	}
}
</script>
