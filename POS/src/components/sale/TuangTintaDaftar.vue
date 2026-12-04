<template>
	<div class="overflow-hidden rounded-lg border border-gray-200" data-test="daftar-tuang">
		<div v-if="loading && !items.length" class="px-4 py-8 text-center text-sm text-gray-500">
			{{ __("Memuat...") }}
		</div>
		<div v-else-if="!items.length" class="px-4 py-8 text-center text-sm text-gray-500" data-test="kosong">
			{{ kosong }}
		</div>
		<!-- Kartu bertumpuk: di HP tombol aksi pindah ke bawah, tidak terpotong seperti tabel. -->
		<ul v-else class="divide-y divide-gray-100">
			<li v-for="doc in items" :key="doc.name" class="px-3 py-3" :data-test="`tuang-${doc.name}`">
				<div class="flex flex-wrap items-start gap-x-4 gap-y-2">
					<div class="min-w-[8rem]">
						<div class="font-semibold text-gray-900">
							{{ doc.brand }}
							<span v-if="showCabang" class="ms-1 rounded bg-gray-100 px-1.5 py-0.5 text-xs font-normal text-gray-600">
								{{ doc.cabang }}
							</span>
						</div>
						<div class="text-xs text-gray-500">{{ waktu(doc) }} · {{ doc.diajukan_oleh }}</div>
						<div class="text-xs text-gray-400">{{ doc.name }}</div>
						<div v-if="doc.warehouse" class="text-xs text-gray-500" data-test="gudang">
							{{ __("Dari {0}", [doc.gudang || doc.warehouse]) }}
						</div>
						<div v-if="doc.diputuskan_oleh && doc.status !== 'Baru'" class="text-xs text-gray-500">
							{{
								doc.status === "Disetujui"
									? __("Disetujui {0}", [doc.diputuskan_oleh])
									: __("Dibatalkan {0}", [doc.diputuskan_oleh])
							}}
						</div>
					</div>
					<div class="flex flex-1 flex-wrap gap-1.5">
						<span
							v-for="row in doc.tinta"
							:key="row.item_code"
							class="rounded-md bg-gray-100 px-2 py-1 text-sm text-gray-800"
						>
							{{ shortName(row.item_name, doc.brand) }}
							<span class="font-semibold">{{ row.qty_kemasan }} {{ row.uom }}</span>
						</span>
						<FotoDaftar :foto="doc.foto" />
					</div>
					<div
						v-if="batal.name !== doc.name && (doc.bisa_setujui || doc.bisa_batal)"
						class="flex w-full justify-end gap-2 sm:w-auto"
					>
						<Button
							v-if="doc.bisa_batal"
							variant="subtle"
							data-test="batalkan"
							@click="Object.assign(batal, { name: doc.name, alasan: '' })"
						>
							{{ __("Batalkan") }}
						</Button>
						<Button
							v-if="doc.bisa_setujui"
							variant="solid"
							theme="blue"
							:loading="acting === doc.name"
							data-test="setujui"
							@click="setujui(doc)"
						>
							{{ __("Setujui") }}
						</Button>
					</div>
				</div>
				<div v-if="doc.alasan_batal" class="mt-1 text-xs text-gray-500">
					{{ __("Alasan: {0}", [doc.alasan_batal]) }}
				</div>
				<div
					v-if="batal.name === doc.name"
					class="mt-2 flex flex-wrap items-center gap-2 rounded-md bg-red-50 p-2"
					data-test="form-batal"
				>
					<input
						v-model="batal.alasan"
						class="h-9 min-w-0 flex-1 basis-full rounded-md border border-gray-300 px-2 text-sm sm:basis-auto"
						:placeholder="doc.perlu_alasan ? __('Alasan pembatalan (wajib)') : __('Alasan (boleh dikosongkan)')"
						:aria-label="__('Alasan')"
						data-test="alasan"
					/>
					<div class="flex w-full justify-end gap-2 sm:w-auto">
						<Button variant="subtle" @click="batal.name = ''">{{ __("Tidak jadi") }}</Button>
						<Button
							variant="solid"
							theme="red"
							:loading="acting === doc.name"
							:disabled="doc.perlu_alasan && !batal.alasan.trim()"
							data-test="konfirmasi-batal"
							@click="konfirmasiBatal(doc)"
						>
							{{ doc.status === "Disetujui" ? __("Batalkan & kembalikan stok") : __("Batalkan permohonan") }}
						</Button>
					</div>
				</div>
			</li>
		</ul>
	</div>
</template>

<script setup>
import { call } from "@/utils/apiWrapper";
import { Button } from "frappe-ui";
import { reactive, ref } from "vue";
import FotoDaftar from "./FotoDaftar.vue";

const METHOD = "nextend.tuang_tinta";

defineProps({
	items: { type: Array, default: () => [] },
	loading: Boolean,
	kosong: { type: String, default: "" },
	showCabang: Boolean,
});
// done: { message } setelah keputusan berhasil; error: pesan dari server.
const emit = defineEmits(["done", "error"]);

const acting = ref("");
const batal = reactive({ name: "", alasan: "" });

function waktu(doc) {
	const tanggal = new Date(`${doc.posting_date}T00:00:00`).toLocaleDateString("id-ID", {
		day: "numeric",
		month: "short",
	});
	return `${tanggal}, ${String(doc.posting_time || "").slice(0, 5)}`;
}

// "TINTA PROPAN  BLUE" -> "BLUE": nama brand sudah tampil di kolom pertama.
function shortName(name, brandName) {
	const words = String(name || "").split(/\s+/).filter(Boolean);
	const skip = new Set(["TINTA", String(brandName || "").toUpperCase()]);
	const rest = words.filter((word) => !skip.has(word.toUpperCase()));
	return rest.length ? rest.join(" ") : name;
}

function pesanDari(err) {
	return err?.messages?.join("\n") || err?.message || String(err);
}

async function aksi(doc, method, args, message) {
	acting.value = doc.name;
	try {
		await call(`${METHOD}.${method}`, { name: doc.name, ...args });
		batal.name = "";
		emit("done", { message });
	} catch (err) {
		emit("error", pesanDari(err));
	} finally {
		acting.value = "";
	}
}

function setujui(doc) {
	return aksi(doc, "setujui", {}, __("Tuang {0} disetujui, stok sudah dipotong.", [doc.name]));
}

function konfirmasiBatal(doc) {
	const message =
		doc.status === "Disetujui"
			? __("Tuang {0} dibatalkan, stok dikembalikan.", [doc.name])
			: __("Permohonan {0} dibatalkan.", [doc.name]);
	return aksi(doc, "batalkan", { alasan: batal.alasan.trim() }, message);
}
</script>
