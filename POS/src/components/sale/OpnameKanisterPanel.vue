<template>
	<div class="flex flex-col gap-3" :class="{ 'flex-1': mobile }" data-test="opname-panel">
		<p
			v-if="error"
			class="rounded-md bg-red-50 px-3 py-2 text-sm text-red-700 whitespace-pre-line"
			data-test="opname-error"
		>
			{{ error }}
		</p>
		<p v-if="loaded && !context.allowed && !error" class="text-sm text-gray-600">
			{{ __("Anda tidak berhak mencatat opname kanister.") }}
		</p>

		<template v-if="context.allowed">
			<!-- ===== Daftar opname ===== -->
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
						{{ __(item.label) }}
					</button>
				</div>
				<div v-else class="flex flex-wrap items-center gap-2">
					<select
						v-model="status"
						class="h-9 min-w-[9rem] rounded-md border border-gray-300 pe-8 ps-3 text-sm"
						:aria-label="__('Status')"
						data-test="filter-status"
					>
						<option value="Baru">{{ __("Baru") }}</option>
						<option value="Disetujui">{{ __("Disetujui") }}</option>
						<option value="Batal">{{ __("Batal") }}</option>
					</select>
					<div class="flex-1" />
					<Button variant="solid" theme="blue" data-test="opname-baru" @click="bukaForm">
						{{ __("Opname Baru") }}
					</Button>
				</div>

				<p
					v-if="notice"
					class="rounded-md bg-green-50 px-3 py-2 text-sm text-green-800"
					data-test="opname-notice"
				>
					{{ notice }}
				</p>

				<div
					:class="mobile ? 'flex flex-col gap-3' : 'overflow-hidden rounded-lg border border-gray-200'"
					data-test="daftar-opname"
				>
					<div
						v-if="loadingList && !list.length"
						class="px-4 py-8 text-center text-sm text-gray-500"
						:class="{ 'rounded-2xl border border-[#ECEEF1] bg-white': mobile }"
					>
						{{ __("Memuat...") }}
					</div>
					<div
						v-else-if="!list.length"
						class="px-4 py-8 text-center text-sm text-gray-500"
						:class="{ 'rounded-2xl border border-[#ECEEF1] bg-white text-[#5F6B78]': mobile }"
						data-test="kosong"
					>
						{{ __(KOSONG[status]) }}
					</div>
					<!-- HP: kartu satu kolom - judul + status, sisa per tinta, foto + nomor, Tarik -->
					<ul v-else-if="mobile" class="flex flex-col gap-3">
						<li
							v-for="doc in list"
							:key="doc.name"
							class="rounded-2xl border border-[#ECEEF1] bg-white p-4 text-[#36414C]"
							:data-test="`opname-${doc.name}`"
						>
							<div class="flex items-start justify-between gap-3">
								<div class="min-w-0">
									<div class="text-base font-semibold">
										{{ doc.brand }}
										<span class="ms-1 text-sm font-normal text-[#5F6B78]">· {{ doc.cabang }}</span>
									</div>
									<div class="mt-0.5 text-[13px] text-[#5F6B78]">
										{{ waktu(doc) }} · {{ doc.diajukan_oleh }}
									</div>
								</div>
								<span
									class="shrink-0 rounded-full px-2.5 py-1 text-xs font-semibold"
									:class="STATUS_TAMPIL[doc.status || status]?.kelas"
									data-test="status"
								>
									{{ __(STATUS_TAMPIL[doc.status || status]?.label || doc.status) }}
								</span>
							</div>
							<dl class="mt-3 divide-y divide-[#ECEEF1] border-y border-[#ECEEF1]">
								<div v-for="row in doc.tinta" :key="row.item_code" class="py-2 text-sm">
									<div class="flex items-baseline justify-between gap-3">
										<dt class="min-w-0">{{ shortName(row.item_name, doc.brand) }}</dt>
										<dd class="shrink-0 font-semibold tabular-nums">
											{{ __("Sisa {0} ml", [angka(row.sisa_ml)]) }}
										</dd>
									</div>
									<p v-if="row.saldo_awal" class="mt-0.5 text-xs text-[#5F6B78]" data-test="saldo-awal">
										{{ __("Saldo awal (isi kanister saat mulai dicatat)") }}
									</p>
									<p
										v-else-if="row.saldo_ml !== undefined && row.saldo_ml !== null"
										class="mt-0.5 text-xs text-[#5F6B78]"
									>
										{{ __("Komputer {0} ml · Susut {1} ml · Jadi biaya penyesuaian {2}", [angka(row.saldo_ml), angka(row.susut_ml), rupiah(row.rp_reklas)]) }}
									</p>
								</div>
							</dl>
							<p v-if="doc.alasan_batal" class="mt-3 text-[13px] text-[#5F6B78]">
								{{ __("Alasan: {0}", [doc.alasan_batal]) }}
							</p>
							<div class="mt-3 flex items-end justify-between gap-3">
								<div class="min-w-0 flex-1"><FotoDaftar :foto="doc.foto" /></div>
								<span class="shrink-0 text-xs tabular-nums text-[#5F6B78]">{{ doc.name }}</span>
							</div>
							<button
								v-if="doc.bisa_tarik"
								type="button"
								class="mt-3 flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl border border-[#D9DDE3] bg-white text-sm font-semibold text-[#36414C] active:bg-gray-100"
								:disabled="acting === doc.name"
								:aria-busy="acting === doc.name"
								data-test="tarik"
								@click="tarik(doc)"
							>
								<MobileSpinner v-if="acting === doc.name" />
								{{ __("Tarik") }}
							</button>
						</li>
					</ul>
					<ul v-else class="divide-y divide-gray-100">
						<li v-for="doc in list" :key="doc.name" class="px-3 py-3" :data-test="`opname-${doc.name}`">
							<div class="flex flex-wrap items-start gap-x-4 gap-y-2">
								<div class="min-w-[9rem]">
									<div class="font-semibold text-gray-900">
										{{ doc.brand }}
										<span class="ms-1 rounded bg-gray-100 px-1.5 py-0.5 text-xs font-normal text-gray-600">
											{{ doc.cabang }}
										</span>
									</div>
									<div class="text-xs text-gray-500">{{ waktu(doc) }} · {{ doc.diajukan_oleh }}</div>
									<div class="text-xs text-gray-500">{{ doc.name }}</div>
								</div>
								<div class="flex flex-1 flex-col gap-1">
									<div
										v-for="row in doc.tinta"
										:key="row.item_code"
										class="flex flex-wrap items-baseline gap-x-3 gap-y-1 text-sm text-gray-800"
									>
										<span class="font-medium">{{ shortName(row.item_name, doc.brand) }}</span>
										<span>{{ __("Sisa {0} ml", [angka(row.sisa_ml)]) }}</span>
										<span v-if="row.saldo_awal" class="text-xs text-gray-500" data-test="saldo-awal">
											{{ __("Saldo awal (isi kanister saat mulai dicatat)") }}
										</span>
										<span v-else-if="row.saldo_ml !== undefined && row.saldo_ml !== null" class="text-xs text-gray-500">
											{{ __("Komputer {0} ml · Susut {1} ml · Jadi biaya penyesuaian {2}", [angka(row.saldo_ml), angka(row.susut_ml), rupiah(row.rp_reklas)]) }}
										</span>
									</div>
									<FotoDaftar :foto="doc.foto" />
								</div>
								<div v-if="doc.bisa_tarik" class="flex w-full justify-end sm:w-auto">
									<Button
										variant="subtle"
										:loading="acting === doc.name"
										data-test="tarik"
										@click="tarik(doc)"
									>
										{{ __("Tarik") }}
									</Button>
								</div>
							</div>
							<div v-if="doc.alasan_batal" class="mt-1 text-xs text-gray-500">
								{{ __("Alasan: {0}", [doc.alasan_batal]) }}
							</div>
						</li>
					</ul>
				</div>

				<div v-if="mobile" class="sticky bottom-0 -mx-4 mt-auto border-t border-gray-200 bg-white px-4 py-3">
					<button
						type="button"
						class="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-[#DC4C31] text-base font-semibold text-white active:bg-[#B83A23]"
						data-test="opname-baru-mobile"
						@click="bukaForm"
					>
						<FeatherIcon name="plus" class="h-5 w-5" />
						{{ __("Opname baru") }}
					</button>
				</div>
			</template>

			<!-- ===== Form opname baru ===== -->
			<template v-else>
				<div v-if="!mobile" class="flex items-center gap-2">
					<Button variant="ghost" data-test="kembali" @click="tutupForm">
						<template #prefix><FeatherIcon name="chevron-left" class="h-4 w-4" /></template>
						{{ __("Kembali") }}
					</Button>
					<span class="text-base font-semibold text-gray-900">{{ __("Opname Baru") }}</span>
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

				<p class="rounded-md bg-blue-50 px-3 py-2 text-sm text-blue-900">
					{{ __("Hentikan mesin selama opname. Isi sisa tinta di tiap kanister dalam ml. Tinta yang tidak diisi tidak ikut opname.") }}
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

				<ul
					v-if="brand && mobile"
					class="divide-y divide-gray-100 overflow-hidden rounded-xl border border-gray-200 bg-white"
					data-test="tinta-list"
				>
					<li v-for="row in tinta" :key="row.item_code" :data-test="`tinta-${row.item_code}`" class="px-3 py-2.5">
						<label class="flex items-center gap-3">
							<span class="min-w-0 flex-1">
								<span class="block truncate text-[15px] font-semibold text-[#36414C]">{{ shortName(row.item_name, brand) }}</span>
								<span class="block text-xs text-[#5F6B78]">{{ row.item_code }}</span>
							</span>
							<span
								class="flex h-11 w-32 items-center gap-1 rounded-xl border bg-white px-3"
								:class="bacaan[row.item_code]?.error ? 'border-red-500' : isi[row.item_code] ? 'border-[#DC4C31]' : 'border-gray-300'"
							>
								<input
									v-model="isi[row.item_code]"
									type="text"
									inputmode="decimal"
									placeholder="—"
									class="w-full min-w-0 border-0 bg-transparent p-0 text-end text-base font-semibold focus:ring-0"
									:aria-label="__('Sisa {0} (ml)', [shortName(row.item_name, brand)])"
									:data-test="`isi-${row.item_code}`"
								/>
								<span class="text-sm text-[#5F6B78]">ml</span>
							</span>
						</label>
						<p v-if="bacaan[row.item_code]?.error" class="mt-1 text-xs text-red-700" :data-test="`salah-${row.item_code}`">
							{{ bacaan[row.item_code].error }}
						</p>
					</li>
				</ul>
				<div v-else-if="brand" class="grid grid-cols-2 gap-2 md:grid-cols-3" data-test="tinta-grid">
					<label
						v-for="row in tinta"
						:key="row.item_code"
						:data-test="`tinta-${row.item_code}`"
						class="flex min-h-[5.5rem] flex-col justify-between rounded-lg border border-gray-200 bg-white p-3"
					>
						<div>
							<div class="font-semibold text-gray-900">{{ shortName(row.item_name, brand) }}</div>
							<div class="text-xs text-gray-400">{{ row.item_code }}</div>
						</div>
						<div class="mt-2 flex items-center gap-2">
							<input
								v-model="isi[row.item_code]"
								type="text"
								inputmode="decimal"
								class="h-9 w-full min-w-0 rounded-md border border-gray-300 px-2 text-sm"
								:aria-label="__('Sisa {0} (ml)', [shortName(row.item_name, brand)])"
								:data-test="`isi-${row.item_code}`"
							/>
							<span class="text-xs text-gray-500">ml</span>
						</div>
						<p
							v-if="bacaan[row.item_code]?.error"
							class="mt-1 text-xs text-red-700"
							:data-test="`salah-${row.item_code}`"
						>
							{{ bacaan[row.item_code].error }}
						</p>
					</label>
				</div>

				<FotoDokumentasi
					v-if="brand"
					v-model="foto"
					:judul="__('Foto kanister saat opname ({0}, minimal {1})', [foto.length, dipilih.length || 1])"
					:maks="MAKS_FOTO"
					@error="(pesan) => (error = pesan)"
				/>

				<div
					v-if="mobile"
					class="sticky bottom-0 -mx-4 mt-auto flex flex-col gap-2 border-t border-gray-200 bg-white px-4 py-3"
					data-test="ringkasan"
				>
					<div class="text-sm">
						<div v-if="alasanNonaktif" :class="salah.length ? 'text-red-700' : 'text-[#5F6B78]'" data-test="alasan-nonaktif">
							{{ alasanNonaktif }}
						</div>
						<div v-else class="font-semibold text-[#36414C]">{{ __("{0} tinta diisi.", [dipilih.length]) }}</div>
						<div class="text-xs text-[#5F6B78]">{{ __("Opname diputuskan Auditor.") }}</div>
					</div>
					<button
						type="button"
						class="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-[#DC4C31] text-base font-semibold text-white active:bg-[#B83A23] disabled:bg-gray-200 disabled:text-gray-500"
						:disabled="saving || Boolean(alasanNonaktif)"
						:aria-busy="saving"
						data-test="ajukan-opname"
						@click="ajukan"
					>
						<MobileSpinner v-if="saving" class="h-5 w-5" />
						{{ __("Ajukan opname") }}
					</button>
				</div>
				<div
					v-else
					class="sticky bottom-0 flex flex-col gap-2 rounded-lg border border-gray-200 bg-white px-3 py-2.5 shadow-sm"
					data-test="ringkasan"
				>
					<div class="flex flex-wrap items-center gap-3">
						<div class="flex-1 text-sm">
							<div v-if="alasanNonaktif" :class="salah.length ? 'text-red-700' : 'text-gray-500'" data-test="alasan-nonaktif">
								{{ alasanNonaktif }}
							</div>
							<div v-else class="font-medium text-gray-900">
								{{ __("{0} tinta diisi.", [dipilih.length]) }}
							</div>
							<div class="text-xs text-gray-500">{{ __("Opname diputuskan Auditor.") }}</div>
						</div>
						<Button
							variant="solid"
							theme="blue"
							:loading="saving"
							:disabled="saving || Boolean(alasanNonaktif)"
							data-test="ajukan-opname"
							@click="ajukan"
						>
							{{ __("Ajukan") }}
						</Button>
					</div>
				</div>
			</template>
		</template>
	</div>
</template>

<script setup>
import { formatJam } from "@/utils/formatJam";
import { parseAngkaId } from "@/utils/angkaId";
import { call } from "@/utils/apiWrapper";
import { Button, FeatherIcon } from "frappe-ui";
import { computed, reactive, ref, watch } from "vue";
import MobileSpinner from "@/components/mobile/MobileSpinner.vue";
import FotoDaftar from "./FotoDaftar.vue";
import FotoDokumentasi from "./FotoDokumentasi.vue";

const CONTEXT = "nextend.tuang_tinta";
const METHOD = "nextend.opname_kanister";
const KOSONG = {
	Baru: "Tidak ada opname yang menunggu persetujuan.",
	Disetujui: "Belum ada opname yang disetujui.",
	Batal: "Tidak ada opname yang batal.",
};

// Server: minimal satu foto per tinta yang diisi, maksimal 30.
const MAKS_FOTO = 30;

const STATUS_TAMPIL = {
	Baru: { label: "Menunggu Auditor", kelas: "bg-[#FFF4DB] text-[#7A5200]" },
	Disetujui: { label: "Disetujui", kelas: "bg-[#E3F4E8] text-[#1F6B3A]" },
	Batal: { label: "Dibatalkan", kelas: "bg-[#FBE4E0] text-[#8F2C1A]" },
};

const STATUS_MOBILE = [
	{ value: "Baru", label: "Menunggu" },
	{ value: "Disetujui", label: "Disetujui" },
	{ value: "Batal", label: "Batal" },
];

// mobile: phone page (components/mobile/tinta) - segmented status, one-column rows, full-width sticky action.
const props = defineProps({ active: Boolean, mobile: Boolean });

const context = ref({ allowed: false, warehouse_groups: [], labels: {} });
const loaded = ref(false);
const mode = ref("daftar");
const cabang = ref("");
const status = ref("Baru");
const list = ref([]);
const loadingList = ref(false);
const brands = ref([]);
const brand = ref("");
const tinta = ref([]);
const isi = reactive({});
const foto = ref([]);
const saving = ref(false);
const acting = ref("");
const error = ref("");
const notice = ref("");
// Satu ID per isi form: kirim ulang (tombol ganda, jaringan putus) tidak membuat opname baru.
let requestId = newRequestId();

// Isian dibaca format Indonesia (titik ribuan, koma desimal); kosong = tinta tidak ikut opname.
const bacaan = computed(() => Object.fromEntries(tinta.value.map((row) => [row.item_code, parseAngkaId(isi[row.item_code])])));
const dipilih = computed(() => tinta.value.filter((row) => bacaan.value[row.item_code].nilai !== null));
const fotoSiap = computed(() => foto.value.filter((row) => row.name));
const salah = computed(() => tinta.value.filter((row) => bacaan.value[row.item_code].error));
const alasanNonaktif = computed(() => {
	if (salah.value.length) {
		const row = salah.value[0];
		return __("Isian {0} belum bisa dibaca: {1}", [shortName(row.item_name, brand.value), bacaan.value[row.item_code].error]);
	}
	if (!dipilih.value.length) return __("Isi sisa fisik minimal satu tinta dulu.");
	if (foto.value.some((row) => row.uploading)) return __("Tunggu foto selesai diunggah.");
	const kurang = dipilih.value.length - fotoSiap.value.length;
	return kurang > 0 ? __("Lampirkan {0} foto lagi: minimal satu foto per tinta yang diisi.", [kurang]) : "";
});

watch(
	() => props.active,
	(value) => {
		if (!value) return;
		if (!loaded.value) init();
		else if (context.value.allowed && mode.value === "daftar") muatDaftar();
	},
	{ immediate: true }
);
watch(cabang, async () => {
	brands.value = [];
	brand.value = "";
	tinta.value = [];
	kosongkanIsi();
	if (mode.value === "form") await muatBrand();
});
watch(status, () => muatDaftar());
watch(brand, async (value) => {
	tinta.value = [];
	kosongkanIsi();
	if (value && mode.value === "form") await muatTinta();
});
watch(
	[isi, foto],
	() => {
		requestId = newRequestId();
	},
	{ deep: true }
);

function newRequestId() {
	return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
}

function angka(value) {
	return Number(value || 0).toLocaleString("id-ID", { maximumFractionDigits: 3 });
}

function rupiah(value) {
	return `Rp ${Number(value || 0).toLocaleString("id-ID", { maximumFractionDigits: 0 })}`;
}

// "TINTA PROPAN  BLUE" -> "BLUE": nama brand sudah tampil di atasnya.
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
	return `${tanggal}, ${formatJam(doc.posting_time)}`;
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
	context.value = (await aman(() => call(`${CONTEXT}.get_context`), null)) || context.value;
	loaded.value = true;
	cabang.value = context.value.warehouse_groups[0] || "";
	if (context.value.allowed) await muatDaftar();
}

async function muatDaftar() {
	loadingList.value = true;
	list.value = (await aman(() => call(`${METHOD}.riwayat`, { status: status.value }), [])) || [];
	loadingList.value = false;
}

async function bukaForm() {
	error.value = "";
	notice.value = "";
	mode.value = "form";
	if (!brands.value.length) await muatBrand();
	else if (brand.value && !tinta.value.length) await muatTinta();
}

async function muatBrand() {
	brands.value = (await aman(() => call(`${CONTEXT}.get_brands`, { warehouse_group: cabang.value }), [])) || [];
	if (!brand.value && brands.value.length === 1) brand.value = brands.value[0];
}

async function muatTinta() {
	tinta.value =
		(await aman(
			() => call(`${METHOD}.get_tinta`, { warehouse_group: cabang.value, brand: brand.value }),
			[]
		)) || [];
}

function tutupForm() {
	mode.value = "daftar";
	error.value = "";
}

function kosongkanIsi() {
	for (const code of Object.keys(isi)) delete isi[code];
}

async function ajukan() {
	if (saving.value || alasanNonaktif.value) return;
	saving.value = true;
	error.value = "";
	try {
		const name = await call(`${METHOD}.simpan`, {
			warehouse_group: cabang.value,
			brand: brand.value,
			items: JSON.stringify(
				dipilih.value.map((row) => ({ item_code: row.item_code, sisa_ml: bacaan.value[row.item_code].nilai }))
			),
			client_request_id: requestId,
			foto: JSON.stringify(fotoSiap.value.map((row) => row.name)),
		});
		requestId = newRequestId();
		kosongkanIsi();
		foto.value = [];
		notice.value = __("Opname {0} diajukan, menunggu persetujuan Auditor.", [name]);
		mode.value = "daftar";
		if (status.value === "Baru") await muatDaftar();
		else status.value = "Baru";
	} catch (err) {
		error.value = pesanDari(err);
	} finally {
		saving.value = false;
	}
}

defineExpose({ mode, tutupForm });

async function tarik(doc) {
	acting.value = doc.name;
	error.value = "";
	try {
		await call(`${METHOD}.batalkan`, { name: doc.name });
		notice.value = __("Permohonan {0} ditarik.", [doc.name]);
		await muatDaftar();
	} catch (err) {
		error.value = pesanDari(err);
	} finally {
		acting.value = "";
	}
}
</script>
