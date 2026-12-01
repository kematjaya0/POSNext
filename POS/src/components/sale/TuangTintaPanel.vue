<template>
	<div class="flex flex-col gap-3" data-test="tuang-panel">
		<p v-if="error" class="rounded-md bg-red-50 px-3 py-2 text-sm text-red-700 whitespace-pre-line" data-test="tuang-error">
			{{ error }}
		</p>
		<p v-if="loaded && !context.allowed && !error" class="text-sm text-gray-600">
			{{ __("Anda tidak punya akses mencatat tuang tinta.") }}
		</p>

		<template v-if="context.allowed">
			<!-- ===== Daftar permohonan ===== -->
			<template v-if="mode === 'daftar'">
				<div class="flex flex-wrap items-center gap-2">
					<select
						v-if="context.warehouse_groups.length > 1"
						v-model="cabang"
						class="h-9 min-w-[9rem] rounded-md border border-gray-300 pe-8 ps-3 text-sm"
						:aria-label="__('Cabang')"
					>
						<option v-for="name in context.warehouse_groups" :key="name" :value="name">
							{{ context.labels?.[name] || name }}
						</option>
					</select>
					<select
						v-model="status"
						class="h-9 min-w-[9rem] rounded-md border border-gray-300 pe-8 ps-3 text-sm"
						:aria-label="__('Status')"
						data-test="filter-status"
					>
						<option value="Baru">{{ jumlahBaru ? __("Baru ({0})", [jumlahBaru]) : __("Baru") }}</option>
						<option value="Disetujui">{{ __("Disetujui") }}</option>
						<option value="Batal">{{ __("Batal") }}</option>
					</select>
					<div class="flex-1" />
					<Button variant="solid" theme="blue" data-test="tuang-baru" @click="bukaForm">
						{{ __("Tuang Baru") }}
					</Button>
				</div>

				<p v-if="notice" class="rounded-md bg-green-50 px-3 py-2 text-sm text-green-800" data-test="tuang-notice">
					{{ notice }}
				</p>

				<div class="overflow-hidden rounded-lg border border-gray-200" data-test="daftar-tuang">
					<div v-if="loadingList && !list.length" class="px-4 py-8 text-center text-sm text-gray-500">
						{{ __("Memuat...") }}
					</div>
					<div v-else-if="!list.length" class="px-4 py-8 text-center text-sm text-gray-500" data-test="kosong">
						{{ __(KOSONG[status]) }}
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
							<template v-for="doc in list" :key="doc.name">
								<tr class="border-t border-gray-100 align-top" :data-test="`tuang-${doc.name}`">
									<td class="px-3 py-2.5 whitespace-nowrap">
										<div class="font-medium text-gray-900">{{ doc.brand }}</div>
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
											{{ doc.status === "Disetujui" ? __("Disetujui {0}", [doc.diputuskan_oleh]) : __("Dibatalkan {0}", [doc.diputuskan_oleh]) }}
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
												@click="mintaBatal(doc)"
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

			<!-- ===== Form tuang baru ===== -->
			<template v-else>
				<div class="flex items-center gap-2">
					<Button variant="ghost" data-test="kembali" @click="tutupForm">
						<template #prefix><FeatherIcon name="chevron-left" class="h-4 w-4" /></template>
						{{ __("Kembali") }}
					</Button>
					<span class="text-base font-semibold text-gray-900">{{ __("Tuang Baru") }}</span>
					<span v-if="brands.length === 1" class="rounded bg-gray-100 px-2 py-0.5 text-sm font-medium text-gray-700">
						{{ brands[0] }}
					</span>
					<span v-if="context.warehouse_groups.length > 1" class="text-sm text-gray-500">
						{{ context.labels?.[cabang] || cabang }}
					</span>
				</div>

				<p v-if="loaded && !brands.length" class="text-sm text-gray-500">
					{{ __("Belum ada tinta add on di cabang ini.") }}
				</p>
				<div v-else-if="brands.length > 1" class="inline-flex w-fit rounded-lg bg-gray-100 p-1" role="group" :aria-label="__('Brand')">
					<button
						v-for="name in brands"
						:key="name"
						type="button"
						:data-test="`brand-${name}`"
						class="h-8 rounded-md px-4 text-sm"
						:class="brand === name ? 'bg-white font-semibold text-gray-900 shadow-sm' : 'text-gray-600 hover:text-gray-900'"
						@click="brand = name"
					>
						{{ name }}
					</button>
				</div>

				<div v-if="brand" class="grid grid-cols-2 gap-2 md:grid-cols-3" data-test="tinta-grid">
					<div
						v-for="row in tinta"
						:key="row.item_code"
						:data-test="`tinta-${row.item_code}`"
						class="flex min-h-[5.5rem] flex-col justify-between rounded-lg border p-3 transition-colors"
						:class="kartuClass(row)"
						:role="bisaDipilih(row) && !qty[row.item_code] ? 'button' : undefined"
						@click="bisaDipilih(row) && !qty[row.item_code] && tambah(row)"
					>
						<div>
							<div class="font-semibold text-gray-900">{{ shortName(row.item_name, brand) }}</div>
							<div class="text-xs text-gray-400">{{ row.item_code }}</div>
						</div>
						<div v-if="row.error" class="mt-1 text-xs text-red-600">{{ __("Kemasan belum diatur di data item") }}</div>
						<div v-else-if="!qty[row.item_code]" class="mt-1 text-xs text-gray-500">
							{{ row.stok_kemasan ? __("Stok {0} {1}", [row.stok_kemasan, row.uom]) : __("Stok habis") }}
						</div>
						<div v-else class="mt-2 flex items-center justify-between gap-2" :data-test="`pilih-${row.item_code}`">
							<button
								type="button"
								class="h-9 w-9 rounded-md border border-gray-300 bg-white text-lg leading-none"
								:aria-label="__('Kurangi')"
								@click.stop="ubah(row, -1)"
							>
								&minus;
							</button>
							<div class="text-center">
								<div class="text-lg font-semibold leading-none" data-test="qty">{{ qty[row.item_code] }}</div>
								<div class="text-xs text-gray-500">{{ row.uom }}</div>
							</div>
							<button
								type="button"
								class="h-9 w-9 rounded-md border border-gray-300 bg-white text-lg leading-none disabled:opacity-40"
								:aria-label="__('Tambah')"
								:disabled="qty[row.item_code] >= row.stok_kemasan"
								@click.stop="ubah(row, 1)"
							>
								+
							</button>
						</div>
					</div>
				</div>

				<div
					class="sticky bottom-0 flex flex-wrap items-center gap-3 rounded-lg border border-gray-200 bg-white px-3 py-2.5 shadow-sm"
					data-test="ringkasan"
				>
					<div class="flex-1 text-sm">
						<div v-if="dipilih.length" class="font-medium text-gray-900">
							{{ ringkasan }}
						</div>
						<div v-else class="text-gray-500">{{ __("Ketuk tinta yang dituang.") }}</div>
						<div class="text-xs text-gray-500">{{ __("Stok dipotong setelah disetujui Kepala Toko.") }}</div>
					</div>
					<Button
						variant="solid"
						theme="blue"
						:loading="saving"
						:disabled="saving || !dipilih.length"
						data-test="ajukan-tuang"
						@click="ajukan"
					>
						{{ __("Ajukan") }}
					</Button>
				</div>
			</template>
		</template>
	</div>
</template>

<script setup>
import { call } from "@/utils/apiWrapper";
import { Button, FeatherIcon } from "frappe-ui";
import { computed, reactive, ref, watch } from "vue";

const METHOD = "nextend.tuang_tinta";
const KOSONG = {
	Baru: "Tidak ada permohonan tuang yang menunggu.",
	Disetujui: "Belum ada tuang yang disetujui.",
	Batal: "Tidak ada tuang yang batal.",
};

const props = defineProps({ active: Boolean });

const context = ref({ allowed: false, warehouse_groups: [], labels: {} });
const loaded = ref(false);
const mode = ref("daftar");
const cabang = ref("");
const status = ref("Baru");
const list = ref([]);
const jumlahBaru = ref(0);
const loadingList = ref(false);
const acting = ref("");
const batal = reactive({ name: "", alasan: "" });
const brands = ref([]);
const brand = ref("");
const tinta = ref([]);
const qty = reactive({});
const saving = ref(false);
const error = ref("");
const notice = ref("");
// Satu ID per isi form: kirim ulang (tombol ganda, jaringan putus) tidak membuat permohonan baru.
let requestId = newRequestId();

const dipilih = computed(() => tinta.value.filter((row) => qty[row.item_code]));
const ringkasan = computed(() => {
	const perUom = {};
	let ml = 0;
	for (const row of dipilih.value) {
		perUom[row.uom] = (perUom[row.uom] || 0) + qty[row.item_code];
		ml += qty[row.item_code] * row.isi;
	}
	const kemasan = Object.entries(perUom)
		.map(([uom, n]) => `${n} ${uom}`)
		.join(", ");
	return __("{0} tinta · {1} ({2} ml)", [dipilih.value.length, kemasan, angka(ml)]);
});

watch(
	() => props.active,
	(value) => value && !loaded.value && init(),
	{ immediate: true }
);
watch(cabang, () => {
	brands.value = [];
	brand.value = "";
	muatDaftar();
});
watch(status, () => {
	batal.name = "";
	muatDaftar();
});
watch(brand, async (value) => {
	kosongkanPilihan();
	tinta.value = value
		? await aman(() => call(`${METHOD}.get_tinta`, { warehouse_group: cabang.value, brand: value }), [])
		: [];
});

function newRequestId() {
	return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
}

function angka(value) {
	return Number(value || 0).toLocaleString("id-ID", { maximumFractionDigits: 3 });
}

function waktu(doc) {
	const tanggal = new Date(`${doc.posting_date}T00:00:00`).toLocaleDateString("id-ID", {
		day: "numeric",
		month: "short",
	});
	return `${tanggal}, ${String(doc.posting_time || "").slice(0, 5)}`;
}

// "TINTA PROPAN  BLUE" -> "BLUE": nama brand sudah tampil di atasnya.
function shortName(name, brandName) {
	const words = String(name || "").split(/\s+/).filter(Boolean);
	const skip = new Set(["TINTA", String(brandName || "").toUpperCase()]);
	const rest = words.filter((word) => !skip.has(word.toUpperCase()));
	return rest.length ? rest.join(" ") : name;
}

function bisaDipilih(row) {
	return !row.error && row.stok_kemasan > 0;
}

function kartuClass(row) {
	if (qty[row.item_code]) return "border-blue-500 bg-blue-50";
	if (!bisaDipilih(row)) return "border-gray-200 bg-gray-50 opacity-70";
	return "cursor-pointer border-gray-200 bg-white hover:border-blue-300 hover:bg-blue-50/40";
}

function pesanDari(err) {
	return err?.messages?.join("\n") || err?.message || String(err);
}

async function aman(fn, fallback) {
	try {
		return await fn();
	} catch (err) {
		error.value = pesanDari(err);
		return fallback;
	}
}

async function init() {
	error.value = "";
	context.value = (await aman(() => call(`${METHOD}.get_context`), null)) || context.value;
	loaded.value = true;
	cabang.value = context.value.warehouse_groups[0] || "";
}

async function muatDaftar() {
	if (!cabang.value) return;
	loadingList.value = true;
	const result = await aman(
		() => call(`${METHOD}.riwayat`, { warehouse_group: cabang.value, status: status.value }),
		null
	);
	list.value = result?.items || [];
	jumlahBaru.value = result?.jumlah_baru || 0;
	loadingList.value = false;
}

async function bukaForm() {
	error.value = "";
	notice.value = "";
	mode.value = "form";
	if (!brands.value.length) {
		brands.value = await aman(() => call(`${METHOD}.get_brands`, { warehouse_group: cabang.value }), []);
	}
	if (!brand.value && brands.value.length === 1) brand.value = brands.value[0];
}

function tutupForm() {
	mode.value = "daftar";
	error.value = "";
}

function kosongkanPilihan() {
	for (const code of Object.keys(qty)) delete qty[code];
}

function tambah(row) {
	qty[row.item_code] = 1;
}

function ubah(row, step) {
	const next = (qty[row.item_code] || 0) + step;
	if (next < 1) delete qty[row.item_code];
	else qty[row.item_code] = Math.min(next, row.stok_kemasan);
}

async function ajukan() {
	if (saving.value) return;
	saving.value = true;
	error.value = "";
	try {
		const name = await call(`${METHOD}.simpan`, {
			warehouse_group: cabang.value,
			brand: brand.value,
			items: JSON.stringify(dipilih.value.map((row) => ({ item_code: row.item_code, qty_kemasan: qty[row.item_code] }))),
			client_request_id: requestId,
		});
		requestId = newRequestId();
		kosongkanPilihan();
		notice.value = __("Permohonan {0} terkirim, menunggu persetujuan Kepala Toko.", [name]);
		mode.value = "daftar";
		if (status.value === "Baru") await muatDaftar();
		else status.value = "Baru";
	} catch (err) {
		error.value = pesanDari(err);
	} finally {
		saving.value = false;
	}
}

async function aksi(doc, method, args) {
	acting.value = doc.name;
	error.value = "";
	notice.value = "";
	try {
		await call(`${METHOD}.${method}`, { name: doc.name, ...args });
		batal.name = "";
		await muatDaftar();
		return true;
	} catch (err) {
		error.value = pesanDari(err);
		return false;
	} finally {
		acting.value = "";
	}
}

async function setujui(doc) {
	if (await aksi(doc, "setujui", {})) {
		notice.value = __("Tuang {0} disetujui, stok sudah dipotong.", [doc.name]);
		tinta.value = [];
		brand.value = "";
	}
}

function mintaBatal(doc) {
	Object.assign(batal, { name: doc.name, alasan: "" });
}

async function konfirmasiBatal(doc) {
	if (await aksi(doc, "batalkan", { alasan: batal.alasan.trim() })) {
		notice.value =
			doc.status === "Disetujui"
				? __("Tuang {0} dibatalkan, stok dikembalikan.", [doc.name])
				: __("Permohonan {0} dibatalkan.", [doc.name]);
	}
}
</script>
