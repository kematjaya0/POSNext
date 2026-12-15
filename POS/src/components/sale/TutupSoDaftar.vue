<template>
	<div class="overflow-hidden rounded-lg border border-gray-200" data-test="daftar-tutup-so">
		<div v-if="loading && !items.length" class="px-4 py-8 text-center text-sm text-gray-500">{{ __("Memuat...") }}</div>
		<div v-else-if="!items.length" class="px-4 py-8 text-center text-sm text-gray-500" data-test="kosong">
			{{ __("Tidak ada pengajuan tutup SO yang menunggu keputusan Anda.") }}
		</div>
		<ul v-else class="divide-y divide-gray-100">
			<li v-for="doc in items" :key="doc.kode_grup" class="flex flex-col gap-2 px-3 py-3" :data-test="`tutup-${doc.kode_grup}`">
				<div class="flex flex-wrap items-start gap-x-4 gap-y-1">
					<div class="min-w-[10rem] flex-1">
						<div class="font-semibold text-gray-900">
							{{ doc.customer_name || doc.customer }}
							<span class="ms-1 rounded bg-gray-100 px-1.5 py-0.5 text-xs font-normal text-gray-600">{{ doc.cabang }}</span>
						</div>
						<div class="text-xs text-gray-500">{{ doc.diajukan_oleh }} · {{ waktu(doc.diajukan_pada) }} · {{ doc.kode_grup }}</div>
					</div>
					<div class="text-end font-semibold text-gray-900">{{ uang(total(doc)) }}</div>
				</div>
				<p class="text-sm text-gray-700" data-test="alasan-pengajuan">{{ __("Alasan: {0}", [doc.alasan]) }}</p>
				<ul class="rounded-md bg-gray-50 px-3 py-2 text-xs text-gray-700">
					<li v-for="so in doc.orders" :key="so.name" class="flex gap-2">
						<span class="rounded bg-gray-100 px-1.5 leading-5 text-gray-600">{{ so.company }}</span>
						<span class="flex-1 truncate">{{ so.name }}</span>
						<span class="font-medium">{{ uang(so.grand_total) }}</span>
					</li>
				</ul>
				<ul v-if="doc.barang.length" class="rounded-md bg-gray-50 px-3 py-2 text-xs text-gray-700" data-test="barang">
					<li v-for="b in doc.barang" :key="b.item_name + b.uom" class="flex gap-2">
						<span class="flex-1 truncate">{{ b.item_name }}</span>
						<span>{{ __("Pesan {0} · terkirim {1}", [b.qty, b.terkirim]) }}</span>
						<span class="font-medium">{{ __("Sisa {0} {1}", [b.sisa, b.uom]) }}</span>
					</li>
				</ul>
				<PilihanDana
					v-if="doc.perlu_pilihan_dana"
					v-model="pilihan[doc.kode_grup]"
					:nominal="uang(doc.sisa_uang_muka)"
					:name="`tutup-${doc.kode_grup}`"
				/>
				<div v-if="tolak.kode === doc.kode_grup" class="flex flex-col gap-2">
					<textarea
						v-model="tolak.alasan"
						data-test="alasan"
						rows="2"
						class="w-full rounded border border-gray-300 px-2 py-1 text-sm"
						:placeholder="__('Alasan penolakan (wajib, diteruskan ke kasir)')"
					/>
					<div class="flex justify-end gap-2">
						<Button variant="subtle" @click="tolak.kode = ''">{{ __("Batal") }}</Button>
						<Button
							variant="solid"
							theme="red"
							data-test="konfirmasi-tolak"
							:loading="acting === doc.kode_grup"
							:disabled="!tolak.alasan.trim()"
							@click="putuskan(doc, 'tolak')"
						>
							{{ __("Tolak Penutupan") }}
						</Button>
					</div>
				</div>
				<div v-else class="flex flex-wrap items-center justify-end gap-3">
					<span v-if="alasanNonaktif(doc)" class="text-xs text-amber-700" data-test="alasan-nonaktif">
						{{ alasanNonaktif(doc) }}
					</span>
					<Button variant="subtle" data-test="tolak" @click="Object.assign(tolak, { kode: doc.kode_grup, alasan: '' })">
						{{ __("Tolak") }}
					</Button>
					<Button
						variant="solid"
						theme="blue"
						data-test="setuju"
						:loading="acting === doc.kode_grup"
						:disabled="Boolean(alasanNonaktif(doc))"
						@click="putuskan(doc, 'setuju')"
					>
						{{ __("Setujui & Tutup Pesanan") }}
					</Button>
				</div>
			</li>
		</ul>
	</div>
</template>

<script setup>
/**
 * Kotak Persetujuan: pengajuan kasir menutup paksa Sales Order (nextend.penjualan_grup.tutup).
 * Satu baris = satu kode grup (SO PT + CV). Bila masih ada sisa uang muka, penyetuju wajib
 * memilih Dikembalikan / Dititip; menolak wajib beralasan.
 */
import { pesanDari, tutupAlasanNonaktif, tutupSetujui, tutupSetujuiPesan, tutupTolak, tutupTolakPesan } from "@/composables/approvalActions";
import { formatRupiah } from "@/utils/angkaId";
import { Button } from "frappe-ui";
import { reactive, ref } from "vue";
import PilihanDana from "./PilihanDana.vue";

defineProps({ items: { type: Array, default: () => [] }, loading: Boolean });
const emit = defineEmits(["done", "error"]);

const acting = ref("");
const pilihan = reactive({});
const tolak = reactive({ kode: "", alasan: "" });

const uang = formatRupiah;
const total = (doc) => doc.orders.reduce((sum, so) => sum + Number(so.grand_total || 0), 0);
const waktu = (value) =>
	value ? new Date(value.replace(" ", "T")).toLocaleString("id-ID", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }) : "";
const alasanNonaktif = (doc) => tutupAlasanNonaktif(doc, pilihan[doc.kode_grup]);

async function putuskan(doc, keputusan) {
	acting.value = doc.kode_grup;
	try {
		if (keputusan === "setuju") {
			await tutupSetujui(doc.kode_grup, pilihan[doc.kode_grup]);
			emit("done", { message: tutupSetujuiPesan(doc) });
		} else {
			await tutupTolak(doc.kode_grup, tolak.alasan.trim());
			tolak.kode = "";
			emit("done", { message: tutupTolakPesan(doc) });
		}
	} catch (err) {
		emit("error", pesanDari(err));
	} finally {
		acting.value = "";
	}
}
</script>
