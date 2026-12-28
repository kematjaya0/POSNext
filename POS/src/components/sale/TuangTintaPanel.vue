<template>
	<div class="flex flex-col gap-3" :class="{ 'flex-1': mobile }" data-test="tuang-panel">
		<p v-if="error" class="rounded-md bg-red-50 px-3 py-2 text-sm text-red-700 whitespace-pre-line" data-test="tuang-error">
			{{ error }}
		</p>
		<p v-if="loaded && !context.allowed && !error" class="text-sm text-gray-600">
			{{ __("Anda tidak punya akses mencatat tuang tinta.") }}
		</p>

		<template v-if="context.allowed">
			<!-- ===== Daftar permohonan ===== -->
			<template v-if="mode === 'daftar'">
				<div
					v-if="mobile"
					class="grid grid-cols-3 rounded-xl bg-gray-100 p-1"
					role="tablist"
					:aria-label="__('Status')"
					data-test="filter-status-mobile"
				>
					<button
						v-for="item in STATUS_MOBILE"
						:key="item.value"
						type="button"
						role="tab"
						:aria-selected="status === item.value"
						:data-test="`status-${item.value}`"
						class="min-h-[44px] rounded-lg text-sm"
						:class="status === item.value ? 'bg-white font-semibold text-[#36414C] shadow-sm' : 'text-[#5F6B78]'"
						@click="status = item.value"
					>
						{{ item.value === "Baru" && jumlahBaru ? __("{0} · {1}", [__(item.label), jumlahBaru]) : __(item.label) }}
					</button>
				</div>
				<div v-else class="flex flex-wrap items-center gap-2">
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

				<TuangTintaDaftar
					:items="list"
					:loading="loadingList"
					:kosong="__(KOSONG[status])"
					:show-cabang="context.warehouse_groups.length > 1"
					:mobile="mobile"
					@done="selesaiAksi"
					@error="(pesan) => (error = pesan)"
				/>

				<div v-if="mobile" class="sticky bottom-0 -mx-4 mt-auto border-t border-gray-200 bg-white px-4 py-3">
					<button
						type="button"
						class="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-[#DC4C31] text-base font-semibold text-white active:bg-[#B83A23]"
						data-test="tuang-baru-mobile"
						@click="bukaForm"
					>
						<FeatherIcon name="plus" class="h-5 w-5" />
						{{ __("Tuang baru") }}
					</button>
				</div>
			</template>

			<!-- ===== Form tuang baru ===== -->
			<template v-else>
				<div v-if="!mobile" class="flex items-center gap-2">
					<Button variant="ghost" data-test="kembali" @click="tutupForm">
						<template #prefix><FeatherIcon name="chevron-left" class="h-4 w-4" /></template>
						{{ __("Kembali") }}
					</Button>
					<span class="text-base font-semibold text-gray-900">{{ __("Tuang Baru") }}</span>
					<span v-if="brands.length === 1" class="rounded bg-gray-100 px-2 py-0.5 text-sm font-medium text-gray-700">
						{{ brands[0] }}
					</span>
				</div>

				<select
					v-if="context.warehouse_groups.length > 1"
					v-model="cabang"
					class="rounded-md border border-gray-300 pe-8 ps-3 text-sm"
					:class="mobile ? 'h-11 w-full rounded-xl' : 'h-9 w-fit min-w-[12rem]'"
					:aria-label="__('Cabang')"
					data-test="pilih-cabang"
				>
					<option v-for="name in context.warehouse_groups" :key="name" :value="name">
						{{ __("Cabang {0}", [context.labels?.[name] || name]) }}
					</option>
				</select>

				<label v-if="gudangList.length > 1" class="flex flex-col gap-1 text-sm text-gray-700">
					{{ __("Ambil dari gudang") }}
					<select
						v-model="gudang"
						class="rounded-md border border-gray-300 pe-8 ps-3 text-sm"
						:class="mobile ? 'h-11 w-full rounded-xl' : 'h-9 w-fit min-w-[12rem]'"
						data-test="pilih-gudang"
					>
						<option v-for="row in gudangList" :key="row.warehouse" :value="row.warehouse">
							{{ row.label }}
						</option>
					</select>
				</label>
				<p v-else-if="gudangList.length" class="text-sm text-gray-700" data-test="gudang-tunggal">
					{{ __("Ambil dari gudang {0}", [gudangLabel]) }}
				</p>

				<p v-if="loaded && !brands.length" class="text-sm text-gray-500">
					{{ __("Belum ada tinta add on di cabang ini.") }}
				</p>
				<div
					v-else-if="brands.length > 1"
					class="rounded-lg bg-gray-100 p-1"
					:class="mobile ? 'grid auto-cols-fr grid-flow-col rounded-xl' : 'inline-flex w-fit'"
					role="group"
					:aria-label="__('Brand')"
				>
					<button
						v-for="name in brands"
						:key="name"
						type="button"
						:data-test="`brand-${name}`"
						:aria-pressed="brand === name"
						class="rounded-md px-4 text-sm"
						:class="[
							mobile ? 'min-h-[44px] rounded-lg' : 'h-8',
							brand === name ? 'bg-white font-semibold text-gray-900 shadow-sm' : 'text-gray-600 hover:text-gray-900',
						]"
						@click="brand = name"
					>
						{{ name }}
					</button>
				</div>

				<p v-if="brand && tampilSaldo" class="text-xs text-gray-500" data-test="penjelasan-mesin">
					{{ __("Di mesin = perkiraan isi kanister: tinta yang sudah dituang dikurangi pemakaian di file mesin yang sudah diupload.") }}
				</p>
				<ul
					v-if="brand && mobile"
					class="divide-y divide-gray-100 overflow-hidden rounded-xl border border-gray-200 bg-white"
					data-test="tinta-list"
				>
					<li
						v-for="row in tinta"
						:key="row.item_code"
						:data-test="`tinta-${row.item_code}`"
						class="flex min-h-[64px] items-center gap-3 px-3 py-2"
						:class="qty[row.item_code] ? 'bg-[#FFF7F5]' : ''"
					>
						<div class="min-w-0 flex-1">
							<div class="truncate text-[15px] font-semibold text-[#36414C]">{{ shortName(row.item_name, brand) }}</div>
							<div v-if="row.error" class="text-xs text-red-700">{{ __("Kemasan tinta ini belum diatur. Minta admin mengisi Satuan Beli dan isinya di data barang.") }}</div>
							<div v-else class="text-xs" :class="hampirHabis(row) ? 'font-semibold text-[#B45309]' : 'text-[#5F6B78]'">
								<template v-if="ada(row)">{{ __("Di mesin ± {0} {1}", [isiMesin(row), satuan(row.stock_uom)]) }} · </template>
								<span v-if="hampirHabis(row)" data-test="hampir-habis">{{ __("Hampir habis") }} · </span>
								{{ row.stok_kemasan ? __("Stok {0} {1}", [row.stok_kemasan, row.uom]) : __("Stok habis") }}
							</div>
						</div>
						<div v-if="qty[row.item_code]" class="flex items-center gap-1" :data-test="`pilih-${row.item_code}`">
							<button
								type="button"
								class="flex h-11 w-11 items-center justify-center rounded-xl border border-gray-300 bg-white active:bg-gray-100"
								:aria-label="__('Kurangi')"
								@click="ubah(row, -1)"
							>
								<FeatherIcon name="minus" class="h-4 w-4" />
							</button>
							<div class="w-10 text-center">
								<div class="text-lg font-bold leading-none" data-test="qty">{{ qty[row.item_code] }}</div>
								<div class="text-[11px] text-[#5F6B78]">{{ row.uom }}</div>
							</div>
							<button
								type="button"
								class="flex h-11 w-11 items-center justify-center rounded-xl border border-gray-300 bg-white active:bg-gray-100 disabled:opacity-40"
								:aria-label="__('Tambah')"
								:disabled="qty[row.item_code] >= row.stok_kemasan"
								@click="ubah(row, 1)"
							>
								<FeatherIcon name="plus" class="h-4 w-4" />
							</button>
						</div>
						<button
							v-else-if="bisaDipilih(row)"
							type="button"
							class="min-h-[44px] rounded-xl border border-[#F1C2B8] bg-white px-4 text-sm font-semibold text-[#B83A23] active:bg-[#FFF7F5]"
							:data-test="`tambah-${row.item_code}`"
							@click="tambah(row)"
						>
							{{ __("Tambah") }}
						</button>
					</li>
				</ul>
				<div v-else-if="brand" class="grid grid-cols-2 gap-2 md:grid-cols-3" data-test="tinta-grid">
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
						<div v-if="row.error" class="mt-1 text-xs text-red-600">{{ __("Kemasan tinta ini belum diatur. Minta admin mengisi Satuan Beli dan isinya di data barang.") }}</div>
						<div v-else class="mt-1 text-xs leading-5">
							<div v-if="hampirHabis(row) || ada(row)" :class="hampirHabis(row) ? 'font-semibold text-orange-600' : 'text-gray-600'" data-test="isi-mesin">
								<template v-if="ada(row)">{{ __("Di mesin ± {0} {1}", [isiMesin(row), satuan(row.stock_uom)]) }}</template>
								<span v-if="hampirHabis(row)" :class="{ block: ada(row) }" data-test="hampir-habis">{{ __("Hampir habis") }}</span>
							</div>
							<div class="text-gray-500">
								{{ row.stok_kemasan ? __("Stok {0} {1}", [row.stok_kemasan, row.uom]) : __("Stok habis") }}
							</div>
						</div>
						<div v-if="qty[row.item_code]" class="mt-2 flex items-center justify-between gap-2" :data-test="`pilih-${row.item_code}`">
							<button
								type="button"
								class="flex h-9 w-9 items-center justify-center rounded-md border border-gray-300 bg-white"
								:aria-label="__('Kurangi')"
								@click.stop="ubah(row, -1)"
							>
								<FeatherIcon name="minus" class="h-4 w-4" />
							</button>
							<div class="text-center">
								<div class="text-lg font-semibold leading-none" data-test="qty">{{ qty[row.item_code] }}</div>
								<div class="text-xs text-gray-500">{{ row.uom }}</div>
							</div>
							<button
								type="button"
								class="flex h-9 w-9 items-center justify-center rounded-md border border-gray-300 bg-white disabled:opacity-40"
								:aria-label="__('Tambah')"
								:disabled="qty[row.item_code] >= row.stok_kemasan"
								@click.stop="ubah(row, 1)"
							>
								<FeatherIcon name="plus" class="h-4 w-4" />
							</button>
						</div>
					</div>
				</div>

				<VideoDokumentasi
					v-if="brand"
					v-model="video"
					v-model:sibuk="merekam"
					:judul="__('Video saat menuang ({0}/{1})', [video.length, MAKS_VIDEO])"
					:maks="MAKS_VIDEO"
					:aktif="active"
					:mobile="mobile"
				/>

				<div
					v-if="mobile"
					class="sticky bottom-0 -mx-4 mt-auto flex flex-col gap-2 border-t border-gray-200 bg-white px-4 py-3"
					data-test="ringkasan"
				>
					<div class="text-sm">
						<div v-if="dipilih.length" class="font-semibold text-[#36414C]">{{ ringkasan }}</div>
						<div v-else class="text-[#5F6B78]">{{ __("Ketuk Tambah pada tinta yang dituang.") }}</div>
						<div v-if="dipilih.length && halangan" class="text-xs text-[#B45309]" data-test="halangan">
							{{ halangan }}
						</div>
						<div class="text-xs text-[#5F6B78]">{{ __("Stok dipotong setelah disetujui Auditor.") }}</div>
					</div>
					<button
						type="button"
						class="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-[#DC4C31] text-base font-semibold text-white active:bg-[#B83A23] disabled:bg-gray-200 disabled:text-gray-500"
						:disabled="saving || !bisaAjukan"
						:aria-busy="saving"
						data-test="ajukan-tuang"
						@click="ajukan"
					>
						<MobileSpinner v-if="saving" class="h-5 w-5" />
						{{ __("Ajukan tuang") }}
					</button>
				</div>
				<div
					v-else
					class="sticky bottom-0 flex flex-wrap items-center gap-3 rounded-lg border border-gray-200 bg-white px-3 py-2.5 shadow-sm"
					data-test="ringkasan"
				>
					<div class="flex-1 text-sm">
						<div v-if="dipilih.length" class="font-medium text-gray-900">
							{{ ringkasan }}
						</div>
						<div v-else class="text-gray-500">{{ __("Ketuk tinta yang dituang.") }}</div>
						<div v-if="dipilih.length && halangan" class="text-xs text-orange-600" data-test="halangan">
							{{ halangan }}
						</div>
						<div class="text-xs text-gray-500">{{ __("Stok dipotong setelah disetujui Auditor.") }}</div>
					</div>
					<Button
						variant="solid"
						theme="blue"
						:loading="saving"
						:disabled="saving || !bisaAjukan"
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
import MobileSpinner from "@/components/mobile/MobileSpinner.vue";
import TuangTintaDaftar from "./TuangTintaDaftar.vue";
import VideoDokumentasi from "./VideoDokumentasi.vue";

const METHOD = "nextend.tuang_tinta";
const KOSONG = {
	Baru: "Tidak ada permohonan tuang yang menunggu.",
	Disetujui: "Belum ada tuang yang disetujui.",
	Batal: "Tidak ada tuang yang batal.",
};

const MAKS_VIDEO = 3;

const STATUS_MOBILE = [
	{ value: "Baru", label: "Menunggu" },
	{ value: "Disetujui", label: "Disetujui" },
	{ value: "Batal", label: "Batal" },
];

const props = defineProps({
	active: Boolean,
	defaultWarehouse: { type: String, default: "" },
	// Phone page (components/mobile/tinta): segmented status, one-column rows, full-width sticky action.
	mobile: Boolean,
});

const context = ref({ allowed: false, warehouse_groups: [], labels: {} });
const loaded = ref(false);
const mode = ref("daftar");
const cabang = ref("");
const status = ref("Baru");
const list = ref([]);
const jumlahBaru = ref(0);
const loadingList = ref(false);
const brands = ref([]);
const brand = ref("");
const tinta = ref([]);
const gudangList = ref([]);
const gudang = ref("");
const video = ref([]);
const merekam = ref(false);
const qty = reactive({});
const saving = ref(false);
const error = ref("");
const notice = ref("");
// Satu ID per isi form: kirim ulang (tombol ganda, jaringan putus) tidak membuat permohonan baru.
let requestId = newRequestId();

const dipilih = computed(() => tinta.value.filter((row) => qty[row.item_code]));
const gudangLabel = computed(() => gudangList.value.find((row) => row.warehouse === gudang.value)?.label || gudang.value);
// Angka saldo kanister hanya dikirim server ke penyetuju cabang; SPG cukup tanda "Hampir habis".
const tampilSaldo = computed(() => tinta.value.some(ada));
const videoSiap = computed(() => video.value.filter((row) => row.name));
// Alasan Ajukan belum bisa, selain belum memilih tinta.
const halangan = computed(() => {
	if (merekam.value) return __("Selesaikan atau batalkan rekaman dulu.");
	if (video.value.some((row) => row.uploading)) return __("Tunggu video selesai diunggah.");
	if (video.value.some((row) => row.error)) {
		return __("Ada video yang gagal diunggah. Ketuk Coba lagi, atau hapus videonya.");
	}
	return videoSiap.value.length ? "" : __("Rekam minimal 1 video saat menuang.");
});
const bisaAjukan = computed(() => dipilih.value.length > 0 && !halangan.value);
const ringkasan = computed(() => {
	const perUom = {};
	const isiPerSatuan = {};
	for (const row of dipilih.value) {
		const unit = satuan(row.stock_uom);
		perUom[row.uom] = (perUom[row.uom] || 0) + qty[row.item_code];
		isiPerSatuan[unit] = (isiPerSatuan[unit] || 0) + qty[row.item_code] * row.isi;
	}
	const gabung = (data, teks) => Object.entries(data).map(teks).join(", ");
	let kemasan = gabung(perUom, ([uom, n]) => `${n} ${uom}`);
	// Kemasan = satuan stok (mis. Kg): totalnya sama dengan jumlah kemasan, tidak perlu diulang.
	if (dipilih.value.some((row) => row.uom !== row.stock_uom)) {
		kemasan += ` (${gabung(isiPerSatuan, ([unit, n]) => `${angka(n)} ${unit}`)})`;
	}
	return __("{0} tinta · {1} dari {2}", [dipilih.value.length, kemasan, gudangLabel.value]);
});

watch(
	() => props.active,
	(value) => {
		if (!value) return;
		// Dibuka lagi: daftar disegarkan supaya permohonan terbaru ikut tampil.
		if (!loaded.value) init();
		else if (context.value.allowed && mode.value === "daftar") muatDaftar();
	},
	{ immediate: true }
);
watch(cabang, async () => {
	brands.value = [];
	brand.value = "";
	gudangList.value = [];
	gudang.value = "";
	if (mode.value === "form") await muatBrand();
});
watch(status, () => muatDaftar());
// Stok di kartu tinta ikut gudang yang dipilih.
watch([brand, gudang], async ([value, warehouse]) => {
	kosongkanPilihan();
	tinta.value =
		value && warehouse
			? await aman(
					() => call(`${METHOD}.get_tinta`, { warehouse_group: cabang.value, brand: value, warehouse }),
					[]
				)
			: [];
});

function newRequestId() {
	return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
}

function angka(value) {
	return Number(value || 0).toLocaleString("id-ID", { maximumFractionDigits: 3 });
}

function satuan(stockUom) {
	return !stockUom || stockUom === "Mililiter" ? "ml" : stockUom;
}

// "TINTA PROPAN  BLUE" -> "BLUE": nama brand sudah tampil di atasnya.
function shortName(name, brandName) {
	const words = String(name || "").split(/\s+/).filter(Boolean);
	const skip = new Set(["TINTA", String(brandName || "").toUpperCase()]);
	const rest = words.filter((word) => !skip.has(word.toUpperCase()));
	return rest.length ? rest.join(" ") : name;
}

function ada(row) {
	return row.saldo_kanister !== undefined && row.saldo_kanister !== null;
}

function isiMesin(row) {
	// Negatif = pemakaian mesin belum ada tuangannya; itu urusan laporan, bagi SPG kanister kosong.
	// Mililiter dibulatkan; satuan lain (Kg) tidak, supaya 0,4 Kg tidak tampil 0.
	const isi = Math.max(0, row.saldo_kanister || 0);
	return angka(satuan(row.stock_uom) === "ml" ? Math.round(isi) : isi);
}

// Dihitung server (kurang dari seperempat kemasan: saatnya menuang lagi).
function hampirHabis(row) {
	return !row.error && Boolean(row.hampir_habis);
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
	if (context.value.allowed) await muatDaftar();
}

async function muatDaftar() {
	loadingList.value = true;
	// Gabungan semua cabang user: cabang terdaftar dan cabang yang ia pimpin.
	const result = await aman(() => call(`${METHOD}.riwayat`, { status: status.value }), null);
	list.value = result?.items || [];
	jumlahBaru.value = result?.jumlah_baru || 0;
	loadingList.value = false;
}

async function bukaForm() {
	error.value = "";
	notice.value = "";
	mode.value = "form";
	if (!brands.value.length) await muatBrand();
	else if (!brand.value && brands.value.length === 1) brand.value = brands.value[0];
}

async function muatBrand() {
	const [daftarBrand, daftarGudang] = await Promise.all([
		aman(() => call(`${METHOD}.get_brands`, { warehouse_group: cabang.value }), []),
		aman(() => call(`${METHOD}.get_gudang`, { warehouse_group: cabang.value }), []),
	]);
	brands.value = daftarBrand || [];
	gudangList.value = daftarGudang || [];
	// Default gudang POS Profile bila ada di cabang ini.
	const names = gudangList.value.map((row) => row.warehouse);
	gudang.value = names.includes(props.defaultWarehouse) ? props.defaultWarehouse : names[0] || "";
	if (!brand.value && brands.value.length === 1) brand.value = brands.value[0];
}

async function selesaiAksi({ message }) {
	error.value = "";
	notice.value = message;
	await muatDaftar();
	// Stok berubah setelah disetujui/dibatalkan: muat ulang kartu tinta saat form dibuka lagi.
	tinta.value = [];
	brand.value = "";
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

defineExpose({ mode, tutupForm });

async function ajukan() {
	if (saving.value) return;
	saving.value = true;
	error.value = "";
	try {
		const name = await call(`${METHOD}.simpan`, {
			warehouse_group: cabang.value,
			warehouse: gudang.value,
			brand: brand.value,
			items: JSON.stringify(dipilih.value.map((row) => ({ item_code: row.item_code, qty_kemasan: qty[row.item_code] }))),
			client_request_id: requestId,
			video: JSON.stringify(videoSiap.value.map((row) => row.name)),
		});
		requestId = newRequestId();
		kosongkanPilihan();
		video.value = [];
		notice.value = __("Permohonan {0} terkirim, menunggu persetujuan Auditor.", [name]);
		mode.value = "daftar";
		if (status.value === "Baru") await muatDaftar();
		else status.value = "Baru";
	} catch (err) {
		error.value = pesanDari(err);
	} finally {
		saving.value = false;
	}
}
</script>
