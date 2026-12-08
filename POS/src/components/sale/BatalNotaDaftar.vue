<template>
	<div class="overflow-hidden rounded-lg border border-gray-200" data-test="daftar-batal-nota">
		<div v-if="loading && !items.length" class="px-4 py-8 text-center text-sm text-gray-500">{{ __("Memuat...") }}</div>
		<div v-else-if="!items.length" class="px-4 py-8 text-center text-sm text-gray-500" data-test="kosong">
			{{ __("Tidak ada permohonan batal nota yang menunggu persetujuan Anda.") }}
		</div>
		<ul v-else class="divide-y divide-gray-100">
			<li v-for="doc in items" :key="doc.name" class="flex flex-col gap-2 px-3 py-3" :data-test="`batal-${doc.name}`">
				<div class="flex flex-wrap items-start gap-x-4 gap-y-1">
					<div class="min-w-[10rem] flex-1">
						<div class="font-semibold text-gray-900">
							{{ doc.alasan }}
							<span class="ms-1 rounded bg-gray-100 px-1.5 py-0.5 text-xs font-normal text-gray-600">{{ doc.cabang }}</span>
						</div>
						<div class="text-xs text-gray-500">{{ doc.kasir }} · {{ waktu(doc.creation) }} · {{ doc.name }}</div>
						<div v-if="doc.keterangan" class="text-sm text-gray-700" data-test="keterangan">{{ doc.keterangan }}</div>
					</div>
					<div class="text-end text-xs text-gray-600">
						<div v-if="doc.total_tunai" data-test="tunai">{{ __("Tunai {0}", [uang(doc.total_tunai)]) }}</div>
						<div v-if="doc.total_non_tunai" data-test="non-tunai">{{ __("Transfer {0} (keuangan)", [uang(doc.total_non_tunai)]) }}</div>
					</div>
				</div>
				<ul class="text-sm">
					<li v-for="nota in doc.nota" :key="nota.name" class="flex gap-2">
						<span class="font-medium text-gray-900">{{ nota.name }}</span>
						<span class="rounded bg-gray-100 px-1.5 text-xs leading-5 text-gray-600">{{ nota.company }}</span>
						<span class="flex-1 truncate text-gray-500">{{ nota.customer_name }}</span>
						<span>{{ uang(nota.grand_total) }}</span>
					</li>
				</ul>
				<ul class="rounded-md bg-gray-50 px-3 py-2 text-xs text-gray-700" data-test="barang">
					<li v-for="(row, index) in doc.barang" :key="index" class="flex gap-2">
						<span class="flex-1 truncate">{{ row.item_name }}</span>
						<span>{{ __("Terjual {0} {1}", [row.qty, row.uom]) }}</span>
						<span class="font-medium">{{ __("Stok komputer {0} {1}", [row.stok_komputer, row.stock_uom]) }}</span>
					</li>
				</ul>
				<FotoDaftar :foto="doc.foto" />
				<PilihanDana
					v-if="doc.perlu_pilihan_dana && tolak.name !== doc.name"
					v-model="pilihan[doc.name]"
					:nominal="uang(doc.total_non_tunai)"
					:name="`dana-${doc.name}`"
				/>
				<div v-if="tolak.name !== doc.name" class="flex flex-wrap items-center justify-end gap-3">
					<label class="flex items-center gap-1.5 text-sm text-gray-700">
						<input v-model="audit[doc.name]" type="checkbox" data-test="perlu-audit" />
						{{ __("Perlu audit") }}
					</label>
					<Button variant="subtle" data-test="tolak" @click="Object.assign(tolak, { name: doc.name, alasan: '' })">
						{{ __("Tolak") }}
					</Button>
					<span v-if="alasanNonaktif(doc)" class="basis-full text-end text-xs text-amber-700" data-test="alasan-nonaktif">
						{{ alasanNonaktif(doc) }}
					</span>
					<Button
						variant="solid"
						theme="blue"
						:loading="acting === doc.name"
						:disabled="Boolean(alasanNonaktif(doc))"
						data-test="setujui"
						@click="setujui(doc)"
					>
						{{ __("Setujui & Batalkan Nota") }}
					</Button>
				</div>
				<div v-else class="flex flex-wrap items-center gap-2 rounded-md bg-red-50 p-2" data-test="form-tolak">
					<input
						v-model="tolak.alasan"
						class="h-9 min-w-0 flex-1 basis-full rounded-md border border-gray-300 px-2 text-sm sm:basis-auto"
						:placeholder="__('Alasan penolakan (wajib, diteruskan ke kasir)')"
						:aria-label="__('Alasan')"
						data-test="alasan"
					/>
					<Button variant="subtle" @click="tolak.name = ''">{{ __("Tidak jadi") }}</Button>
					<Button variant="solid" theme="red" :loading="acting === doc.name" :disabled="!tolak.alasan.trim()" data-test="konfirmasi-tolak" @click="konfirmasiTolak(doc)">
						{{ __("Tolak Permohonan") }}
					</Button>
				</div>
			</li>
		</ul>
	</div>
</template>

<script setup>
import { call } from "@/utils/apiWrapper";
import { formatCurrency } from "@/utils/currency";
import { Button } from "frappe-ui";
import { reactive, ref, watch } from "vue";
import FotoDaftar from "./FotoDaftar.vue";
import PilihanDana from "./PilihanDana.vue";

const METHOD = "nextend.batal_nota";

const props = defineProps({ items: { type: Array, default: () => [] }, loading: Boolean });
const emit = defineEmits(["done", "error"]);

const acting = ref("");
const tolak = reactive({ name: "", alasan: "" });
// "Perlu audit" tercentang dari awal; Kepala Toko boleh mematikannya per permohonan.
const audit = reactive({});
// Uang transfer: dikembalikan atau dititip, wajib dipilih (nextend.dana_batal).
const pilihan = reactive({});
const alasanNonaktif = (doc) =>
	doc.perlu_pilihan_dana && !pilihan[doc.name]
		? __("Pilih dulu uang transfer pelanggan dikembalikan atau dititip.")
		: "";
watch(
	() => props.items,
	(items) => {
		for (const doc of items) if (!(doc.name in audit)) audit[doc.name] = !!doc.perlu_audit;
	},
	{ immediate: true }
);

const uang = (value) => formatCurrency(Number.parseFloat(value || 0), "IDR");
const waktu = (value) =>
	value ? new Date(value).toLocaleString("id-ID", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }) : "";
const pesanDari = (err) => err?.messages?.join("\n") || err?.message || String(err);

async function aksi(doc, method, args, message) {
	acting.value = doc.name;
	try {
		await call(`${METHOD}.${method}`, { name: doc.name, ...args });
		tolak.name = "";
		emit("done", { message });
	} catch (err) {
		emit("error", pesanDari(err));
	} finally {
		acting.value = "";
	}
}

const setujui = (doc) =>
	aksi(
		doc,
		"setujui",
		{ perlu_audit: audit[doc.name] ? 1 : 0, perlakuan: pilihan[doc.name] || null },
		__("Nota {0} dibatalkan, stok kembali.", [doc.nota.map((n) => n.name).join(", ")])
	);
const konfirmasiTolak = (doc) =>
	aksi(doc, "tolak", { alasan: tolak.alasan.trim() }, __("Permohonan {0} ditolak.", [doc.name]));
</script>
