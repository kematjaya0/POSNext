<template>
	<div class="overflow-hidden rounded-lg border border-gray-200" data-test="daftar-opname-persetujuan">
		<div v-if="loading && !items.length" class="px-4 py-8 text-center text-sm text-gray-500">
			{{ __("Memuat...") }}
		</div>
		<div v-else-if="!items.length" class="px-4 py-8 text-center text-sm text-gray-500" data-test="kosong">
			{{ __("Tidak ada opname yang menunggu persetujuan Anda.") }}
		</div>
		<ul v-else class="divide-y divide-gray-100">
			<li v-for="doc in items" :key="doc.name" class="px-3 py-3" :data-test="`opname-${doc.name}`">
				<div class="flex flex-wrap items-start gap-x-4 gap-y-2">
					<div class="min-w-[9rem]">
						<div class="font-semibold text-gray-900">
							{{ doc.brand }}
							<span class="ms-1 rounded bg-gray-100 px-1.5 py-0.5 text-xs font-normal text-gray-600">
								{{ doc.cabang }}
							</span>
						</div>
						<div class="text-xs text-gray-500">{{ waktu(doc) }} · {{ doc.diajukan_oleh }}</div>
						<div class="text-xs text-gray-400">{{ doc.name }}</div>
					</div>
					<div class="flex flex-1 flex-wrap gap-1.5">
						<span
							v-for="row in doc.tinta"
							:key="row.item_code"
							class="rounded-md bg-gray-100 px-2 py-1 text-sm text-gray-800"
						>
							{{ shortName(row.item_name, doc.brand) }}
							<span class="font-semibold">{{ angka(row.sisa_ml) }} ml</span>
						</span>
						<FotoDaftar :foto="doc.foto" />
					</div>
					<div class="flex w-full justify-end gap-2 sm:w-auto">
						<Button
							v-if="doc.bisa_setujui"
							variant="subtle"
							:loading="acting === doc.name"
							data-test="periksa"
							@click="periksa(doc)"
						>
							{{ __("Periksa") }}
						</Button>
						<Button
							v-if="doc.bisa_setujui && tolak.name !== doc.name"
							variant="subtle"
							data-test="tolak"
							@click="Object.assign(tolak, { name: doc.name, alasan: '' })"
						>
							{{ __("Tolak") }}
						</Button>
					</div>
				</div>

				<p v-if="doc.alasan_tidak_bisa" class="mt-2 text-sm text-red-700" data-test="alasan-tidak-bisa">
					{{ doc.alasan_tidak_bisa }}
				</p>

				<div
					v-if="tolak.name === doc.name"
					class="mt-2 flex flex-wrap items-center gap-2 rounded-md bg-red-50 p-2"
					data-test="form-tolak"
				>
					<input
						v-model="tolak.alasan"
						class="h-9 min-w-0 flex-1 basis-full rounded-md border border-gray-300 px-2 text-sm sm:basis-auto"
						:placeholder="__('Alasan penolakan (wajib)')"
						:aria-label="__('Alasan')"
						data-test="alasan"
					/>
					<div class="flex w-full justify-end gap-2 sm:w-auto">
						<Button variant="subtle" @click="tolak.name = ''">{{ __("Tidak jadi") }}</Button>
						<Button
							variant="solid"
							theme="red"
							:loading="acting === doc.name"
							:disabled="!tolak.alasan.trim()"
							data-test="konfirmasi-tolak"
							@click="konfirmasiTolak(doc)"
						>
							{{ __("Tolak opname") }}
						</Button>
					</div>
				</div>

				<div v-if="preview[doc.name]" class="mt-2 rounded-md border border-gray-200 p-2" data-test="pratinjau">
					<div v-if="preview[doc.name].hambatan.length" class="mb-2 rounded-md bg-yellow-50 p-2 text-sm text-yellow-900" data-test="hambatan">
						<div v-for="alasan in preview[doc.name].hambatan" :key="alasan">{{ alasan }}</div>
					</div>
					<div
						v-for="row in preview[doc.name].items"
						:key="row.item_code"
						:data-test="`baris-${row.item_code}`"
						class="border-b border-gray-100 py-2 last:border-0"
					>
						<div class="text-sm font-medium text-gray-900">{{ shortName(row.item_name, doc.brand) }}</div>
						<div v-if="row.saldo_awal" class="text-xs text-gray-600" data-test="saldo-awal">
							{{ __("Saldo awal {0} ml · {1}", [angka(row.sisa_ml), rupiah(nilaiAwal(doc, row))]) }}
							<span class="text-gray-400">{{ __("(isi kanister saat mulai dicatat, bukan susut)") }}</span>
						</div>
						<div v-else class="text-xs text-gray-600">
							{{ __("Fisik {0} ml · Komputer {1} ml · Susut {2} · {3}% · Jadi biaya penyesuaian {4}", [angka(row.sisa_ml), angka(row.saldo_ml), susut(row.susut_ml), angka(row.susut_persen), rupiah(row.rp_reklas)]) }}
						</div>
						<div class="mt-1 flex flex-wrap items-end gap-2">
							<label v-if="row.perlu_hpp || row.susut_ml < 0 || (row.saldo_awal && row.sisa_ml > 0)" class="flex flex-col gap-1 text-xs text-gray-600">
								{{ __("HPP per ml") }}
								<input
									v-model="hpp[doc.name][row.item_code]"
									type="text"
									inputmode="decimal"
									class="h-9 w-24 rounded-md border border-gray-300 px-2 text-sm"
									:aria-label="__('HPP per ml {0}', [row.item_name])"
									:data-test="`hpp-${row.item_code}`"
								/>
							</label>
							<label class="flex min-w-[12rem] flex-1 flex-col gap-1 text-xs text-gray-600">
								<span :class="row.perlu_catatan ? 'font-semibold text-red-700' : ''">
									{{ row.perlu_catatan ? __("Wajib: fisik lebih dari komputer") : __("Catatan") }}
								</span>
								<input
									v-model="catatan[doc.name][row.item_code]"
									type="text"
									class="h-9 w-full rounded-md border border-gray-300 px-2 text-sm"
									:aria-label="__('Catatan {0}', [row.item_name])"
									:data-test="`catatan-${row.item_code}`"
								/>
							</label>
						</div>
					</div>

					<p class="mt-2 text-xs text-gray-600" data-test="ambang">
						{{ __("Susut sampai {0}% tetap di HPP Tinta; kelebihannya dipindah ke Penyesuaian Persediaan.", [angka(preview[doc.name].ambang_persen)]) }}
					</p>
					<p v-if="alasanSetujui(doc)" class="mt-1 text-xs text-red-700" data-test="alasan-setujui">
						{{ alasanSetujui(doc) }}
					</p>
					<div class="mt-2 flex justify-end">
						<Button
							variant="solid"
							theme="blue"
							:loading="acting === doc.name"
							:disabled="Boolean(alasanSetujui(doc))"
							data-test="setujui"
							@click="setujui(doc)"
						>
							{{ __("Setujui") }}
						</Button>
					</div>
				</div>
			</li>
		</ul>
	</div>
</template>

<script setup>
import { formatAngkaId, parseAngkaId } from "@/utils/angkaId";
import { call } from "@/utils/apiWrapper";
import { Button } from "frappe-ui";
import { reactive, ref } from "vue";
import FotoDaftar from "./FotoDaftar.vue";

const METHOD = "nextend.opname_kanister";

defineProps({
	items: { type: Array, default: () => [] },
	loading: Boolean,
});
// done: { message } setelah keputusan berhasil; error: pesan dari server.
const emit = defineEmits(["done", "error"]);

const preview = reactive({});
const hpp = reactive({});
const catatan = reactive({});
const tolak = reactive({ name: "", alasan: "" });
const acting = ref("");

function angka(value) {
	return Number(value || 0).toLocaleString("id-ID", { maximumFractionDigits: 3 });
}

function rupiah(value) {
	return `Rp ${Number(value || 0).toLocaleString("id-ID", { maximumFractionDigits: 0 })}`;
}

function susut(value) {
	const ml = Number(value || 0);
	return ml < 0 ? __("Lebih {0} ml", [angka(-ml)]) : __("{0} ml", [angka(ml)]);
}

// Nilai saldo awal = sisa fisik x HPP per ml yang sedang diisi penyetuju.
function nilaiAwal(doc, row) {
	return Number(row.sisa_ml || 0) * (parseAngkaId(hpp[doc.name]?.[row.item_code]).nilai || 0);
}

function shortName(name, brandName) {
	const words = String(name || "").split(/\s+/).filter(Boolean);
	const skip = new Set(["TINTA", String(brandName || "").toUpperCase()]);
	const rest = words.filter((word) => !skip.has(word.toUpperCase()));
	return rest.length ? rest.join(" ") : name;
}

function waktu(doc) {
	const tanggal = new Date(`${doc.posting_date}T00:00:00`).toLocaleDateString("id-ID", {
		day: "numeric",
		month: "short",
	});
	return `${tanggal}, ${String(doc.posting_time || "").slice(0, 5)}`;
}

function pesanDari(err) {
	return err?.messages?.join("\n") || err?.message || String(err);
}

function alasanSetujui(doc) {
	const hasil = preview[doc.name];
	if (!hasil) return "";
	if (hasil.hambatan.length) return hasil.hambatan[0];
	for (const row of hasil.items) {
		const { error } = parseAngkaId(hpp[doc.name][row.item_code]);
		if (error) return __("HPP per ml {0} belum bisa dibaca: {1}", [shortName(row.item_name, doc.brand), error]);
		// Saldo awal dinilai dari HPP per ml; tanpa harga nilainya Rp 0.
		const perluHarga = row.perlu_hpp || (row.saldo_awal && row.sisa_ml > 0);
		if (perluHarga && !(parseAngkaId(hpp[doc.name][row.item_code]).nilai > 0))
			return __("Isi HPP per ml {0} untuk menilai isi kanisternya.", [shortName(row.item_name, doc.brand)]);
	}
	const kurang = hasil.items.find((row) => row.perlu_catatan && !(catatan[doc.name][row.item_code] || "").trim());
	if (kurang) return __("Wajib: catatan {0} diisi karena fisik lebih dari komputer.", [kurang.item_name || kurang.item_code]);
	return "";
}

async function periksa(doc) {
	acting.value = doc.name;
	try {
		const hasil = await call(`${METHOD}.pratinjau`, { name: doc.name });
		preview[doc.name] = hasil;
		hpp[doc.name] = {};
		catatan[doc.name] = {};
		for (const row of hasil.items) {
			hpp[doc.name][row.item_code] = formatAngkaId(row.hpp_per_ml);
			catatan[doc.name][row.item_code] = "";
		}
	} catch (err) {
		emit("error", pesanDari(err));
	} finally {
		acting.value = "";
	}
}

async function setujui(doc) {
	const hasil = preview[doc.name];
	if (!hasil || alasanSetujui(doc)) return;
	acting.value = doc.name;
	try {
		await call(`${METHOD}.setujui`, {
			name: doc.name,
			items: JSON.stringify(
				hasil.items.map((row) => ({
					item_code: row.item_code,
					hpp_per_ml: parseAngkaId(hpp[doc.name][row.item_code]).nilai || 0,
					catatan: (catatan[doc.name][row.item_code] || "").trim(),
				}))
			),
		});
		const reklas = hasil.items.reduce((total, row) => total + Number(row.rp_reklas || 0), 0);
		emit("done", {
			message: reklas
				? __("Opname {0} disetujui, Rp {1} dipindah ke Penyesuaian Persediaan.", [doc.name, angka(reklas)])
				: __("Opname {0} disetujui.", [doc.name]),
		});
	} catch (err) {
		emit("error", pesanDari(err));
	} finally {
		acting.value = "";
	}
}

async function konfirmasiTolak(doc) {
	const alasan = tolak.alasan.trim();
	if (!alasan) return;
	acting.value = doc.name;
	try {
		await call(`${METHOD}.batalkan`, { name: doc.name, alasan });
		tolak.name = "";
		emit("done", { message: __("Opname {0} ditolak.", [doc.name]) });
	} catch (err) {
		emit("error", pesanDari(err));
	} finally {
		acting.value = "";
	}
}
</script>
