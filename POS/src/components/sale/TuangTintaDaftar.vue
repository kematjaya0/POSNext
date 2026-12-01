<template>
	<div class="overflow-hidden rounded-lg border border-gray-200" data-test="daftar-tuang">
		<div v-if="loading && !items.length" class="px-4 py-8 text-center text-sm text-gray-500">
			{{ __("Memuat...") }}
		</div>
		<div v-else-if="!items.length" class="px-4 py-8 text-center text-sm text-gray-500" data-test="kosong">
			{{ kosong }}
		</div>
		<table v-else class="w-full text-sm">
			<thead class="bg-gray-50 text-xs text-gray-500">
				<tr>
					<th class="px-3 py-2 text-start font-medium">{{ __("Permohonan") }}</th>
					<th class="px-3 py-2 text-start font-medium">{{ __("Tinta") }}</th>
					<th class="px-3 py-2 text-start font-medium">{{ __("Oleh") }}</th>
					<th class="px-3 py-2" />
				</tr>
			</thead>
			<tbody>
				<template v-for="doc in items" :key="doc.name">
					<tr class="border-t border-gray-100 align-top" :data-test="`tuang-${doc.name}`">
						<td class="px-3 py-2.5 whitespace-nowrap">
							<div class="font-medium text-gray-900">
								{{ doc.brand }}
								<span v-if="showCabang" class="ms-1 rounded bg-gray-100 px-1.5 py-0.5 text-xs font-normal text-gray-600">
									{{ doc.cabang }}
								</span>
							</div>
							<div class="text-xs text-gray-500">{{ waktu(doc) }}</div>
							<div class="text-xs text-gray-400">{{ doc.name }}</div>
						</td>
						<td class="px-3 py-2.5">
							<div v-for="row in doc.tinta" :key="row.item_code" class="text-gray-800">
								{{ shortName(row.item_name, doc.brand) }}
								<span class="text-gray-500">{{ row.qty_kemasan }} {{ row.uom }}</span>
							</div>
							<div v-if="doc.alasan_batal" class="mt-1 text-xs text-gray-500">
								{{ __("Alasan: {0}", [doc.alasan_batal]) }}
							</div>
						</td>
						<td class="px-3 py-2.5 text-gray-700">
							<div>{{ doc.diajukan_oleh }}</div>
							<div v-if="doc.diputuskan_oleh && doc.status !== 'Baru'" class="text-xs text-gray-500">
								{{
									doc.status === "Disetujui"
										? __("Disetujui {0}", [doc.diputuskan_oleh])
										: __("Dibatalkan {0}", [doc.diputuskan_oleh])
								}}
							</div>
						</td>
						<td class="px-3 py-2.5">
							<div class="flex justify-end gap-2">
								<Button
									v-if="doc.bisa_setujui && batal.name !== doc.name"
									variant="solid"
									theme="blue"
									:loading="acting === doc.name"
									data-test="setujui"
									@click="setujui(doc)"
								>
									{{ __("Setujui") }}
								</Button>
								<Button
									v-if="doc.bisa_batal && batal.name !== doc.name"
									variant="subtle"
									data-test="batalkan"
									@click="Object.assign(batal, { name: doc.name, alasan: '' })"
								>
									{{ __("Batalkan") }}
								</Button>
							</div>
						</td>
					</tr>
					<tr v-if="batal.name === doc.name" class="bg-red-50/50" data-test="form-batal">
						<td colspan="4" class="px-3 py-2.5">
							<div class="flex flex-wrap items-center gap-2">
								<input
									v-model="batal.alasan"
									class="h-9 min-w-[16rem] flex-1 rounded-md border border-gray-300 px-2 text-sm"
									:placeholder="doc.perlu_alasan ? __('Alasan pembatalan (wajib)') : __('Alasan (boleh dikosongkan)')"
									:aria-label="__('Alasan')"
									data-test="alasan"
								/>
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
						</td>
					</tr>
				</template>
			</tbody>
		</table>
	</div>
</template>

<script setup>
import { call } from "@/utils/apiWrapper";
import { Button } from "frappe-ui";
import { reactive, ref } from "vue";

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
