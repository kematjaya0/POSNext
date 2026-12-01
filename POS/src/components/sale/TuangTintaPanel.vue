<template>
	<div class="flex flex-col gap-3" data-test="tuang-panel">
		<p v-if="error" class="text-sm text-red-600 whitespace-pre-line" data-test="tuang-error">{{ error }}</p>
		<p v-if="!context.allowed && loaded && !error" class="text-sm text-gray-600">
			{{ __("Anda tidak punya akses mencatat tuang tinta.") }}
		</p>
		<template v-if="context.allowed">
			<div class="flex flex-wrap items-end gap-2">
				<label v-if="context.warehouse_groups.length > 1" class="text-xs text-gray-600 flex flex-col gap-1">
					{{ __("Cabang") }}
					<select
						v-model="cabang"
						class="h-8 text-sm border border-gray-300 rounded px-2"
						:aria-label="__('Cabang')"
					>
						<option v-for="name in context.warehouse_groups" :key="name" :value="name">
							{{ context.labels?.[name] || name }}
						</option>
					</select>
				</label>
				<div class="flex flex-wrap gap-1" role="group" :aria-label="__('Brand')">
					<button
						v-for="name in brands"
						:key="name"
						type="button"
						:data-test="`brand-${name}`"
						class="px-3 h-8 text-sm rounded-full border"
						:class="
							brand === name
								? 'bg-blue-600 border-blue-600 text-white font-semibold'
								: 'border-gray-300 text-gray-700 hover:bg-gray-50'
						"
						@click="brand = name"
					>
						{{ name }}
					</button>
				</div>
			</div>
			<p v-if="loaded && !brands.length" class="text-sm text-gray-500">
				{{ __("Belum ada tinta add on di cabang ini.") }}
			</p>
			<p v-if="notice" class="text-sm text-green-700" data-test="tuang-notice">{{ notice }}</p>

			<!-- Pilih tinta -->
			<div v-if="brand" class="grid grid-cols-2 sm:grid-cols-3 gap-2" data-test="tinta-grid">
				<button
					v-for="row in tinta"
					:key="row.item_code"
					type="button"
					:data-test="`tinta-${row.item_code}`"
					:disabled="Boolean(row.error) || row.stok_kemasan < 1"
					class="text-start border rounded-lg p-2 flex flex-col gap-0.5 disabled:opacity-60 disabled:cursor-not-allowed"
					:class="qty[row.item_code] ? 'border-blue-600 bg-blue-50' : 'border-gray-200 hover:bg-gray-50'"
					@click="add(row)"
				>
					<span class="text-sm font-semibold text-gray-900">{{ row.item_name }}</span>
					<span class="text-xs text-gray-500">{{ row.item_code }}</span>
					<span v-if="row.error" class="text-xs text-red-600">{{ row.error }}</span>
					<span v-else class="text-xs text-gray-600">
						{{ __("Stok {0} {1} ({2} ml per {1})", [row.stok_kemasan, row.uom, number(row.isi)]) }}
					</span>
				</button>
			</div>

			<!-- Ringkasan -->
			<div v-if="chosen.length" class="border border-gray-200 rounded-lg p-3 flex flex-col gap-2" data-test="ringkasan">
				<div class="text-sm font-semibold text-gray-900">{{ __("Yang dituang") }}</div>
				<div
					v-for="row in chosen"
					:key="row.item_code"
					class="flex items-center gap-2 text-sm"
					:data-test="`pilih-${row.item_code}`"
				>
					<span class="flex-1">{{ row.item_name }}</span>
					<button
						type="button"
						class="w-9 h-9 rounded border border-gray-300 text-lg"
						:aria-label="__('Kurangi')"
						@click="change(row, -1)"
					>
						&minus;
					</button>
					<span class="w-8 text-center font-semibold" data-test="qty">{{ qty[row.item_code] }}</span>
					<button
						type="button"
						class="w-9 h-9 rounded border border-gray-300 text-lg disabled:opacity-40"
						:aria-label="__('Tambah')"
						:disabled="qty[row.item_code] >= row.stok_kemasan"
						@click="change(row, 1)"
					>
						+
					</button>
					<span class="w-28 text-end text-gray-600">
						{{ row.uom }} = {{ number(qty[row.item_code] * row.isi) }} ml
					</span>
				</div>
				<p class="text-xs text-gray-500">
					{{ __("Stok baru dipotong setelah Kepala Toko menyetujui.") }}
				</p>
				<div class="flex justify-end">
					<Button variant="solid" :loading="saving" :disabled="saving" data-test="ajukan-tuang" @click="ajukan">
						{{ __("Ajukan Tuang") }}
					</Button>
				</div>
			</div>

			<!-- Daftar -->
			<div class="flex flex-col gap-2" data-test="daftar-tuang">
				<div class="flex items-center gap-2">
					<span class="text-sm font-semibold text-gray-900">{{ __("Tuang") }}</span>
					<select v-model="filter" class="h-8 text-sm border border-gray-300 rounded px-2" :aria-label="__('Tampilkan')">
						<option value="hari_ini">{{ __("Hari ini") }}</option>
						<option value="Diajukan">{{ __("Menunggu persetujuan") }}</option>
					</select>
					<Button variant="subtle" :loading="loadingList" @click="loadList">{{ __("Refresh") }}</Button>
				</div>
				<p v-if="loaded && !list.length" class="text-sm text-gray-500">{{ __("Belum ada tuang.") }}</p>
				<div
					v-for="doc in list"
					:key="doc.name"
					class="border border-gray-200 rounded-lg p-2 flex flex-col gap-1"
					:data-test="`tuang-${doc.name}`"
				>
					<div class="flex flex-wrap items-center gap-2 text-sm">
						<span class="font-semibold">{{ doc.name }}</span>
						<span class="text-gray-600">{{ doc.brand }} · {{ String(doc.posting_time || "").slice(0, 5) }}</span>
						<span class="px-2 py-0.5 rounded text-xs" :class="STATUS_CLASS[doc.status] || ''">{{ doc.status }}</span>
					</div>
					<div class="text-xs text-gray-600">
						{{ doc.tinta.map((row) => `${row.item_name} ${row.qty_kemasan} ${row.uom}`).join(", ") }}
					</div>
					<div v-if="doc.alasan_tolak" class="text-xs text-red-600">{{ __("Ditolak: {0}", [doc.alasan_tolak]) }}</div>
					<div v-if="doc.alasan_batal" class="text-xs text-gray-600">{{ __("Dibatalkan: {0}", [doc.alasan_batal]) }}</div>

					<div v-if="reason.name === doc.name" class="flex flex-wrap items-center gap-2">
						<input
							v-model="reason.text"
							class="flex-1 h-8 text-sm border border-gray-300 rounded px-2"
							:placeholder="__('Alasan')"
							:aria-label="__('Alasan')"
							data-test="alasan"
						/>
						<Button variant="solid" theme="red" :loading="acting === doc.name" :disabled="!reason.text.trim()" data-test="kirim-alasan" @click="confirmReason(doc)">
							{{ reason.action === "tolak" ? __("Tolak") : __("Batalkan Tuang") }}
						</Button>
						<Button variant="subtle" @click="reason.name = ''">{{ __("Kembali") }}</Button>
					</div>
					<div v-else class="flex flex-wrap gap-2">
						<Button v-if="doc.bisa_putuskan" variant="solid" :loading="acting === doc.name" data-test="setujui" @click="act(doc, 'setujui')">
							{{ __("Setujui") }}
						</Button>
						<Button v-if="doc.bisa_putuskan" variant="subtle" data-test="tolak" @click="askReason(doc, 'tolak')">
							{{ __("Tolak") }}
						</Button>
						<Button v-if="doc.bisa_tarik" variant="subtle" :loading="acting === doc.name" data-test="tarik" @click="act(doc, 'tarik')">
							{{ __("Tarik") }}
						</Button>
						<Button v-if="doc.bisa_batal" variant="subtle" data-test="batalkan" @click="askReason(doc, 'batalkan')">
							{{ __("Batalkan") }}
						</Button>
					</div>
				</div>
			</div>
		</template>
	</div>
</template>

<script setup>
import { call } from "@/utils/apiWrapper";
import { Button } from "frappe-ui";
import { computed, reactive, ref, watch } from "vue";

const METHOD = "nextend.tuang_tinta";
const STATUS_CLASS = {
	Diajukan: "bg-blue-100 text-blue-700",
	Disetujui: "bg-green-100 text-green-700",
	Ditolak: "bg-red-100 text-red-700",
	Ditarik: "bg-gray-200 text-gray-600",
	Dibatalkan: "bg-gray-200 text-gray-600",
};

const props = defineProps({ active: Boolean });

const context = ref({ allowed: false, warehouse_groups: [] });
const loaded = ref(false);
const cabang = ref("");
const brands = ref([]);
const brand = ref("");
const tinta = ref([]);
const qty = reactive({});
const saving = ref(false);
const error = ref("");
const notice = ref("");
const filter = ref("hari_ini");
const list = ref([]);
const loadingList = ref(false);
const acting = ref("");
const reason = reactive({ name: "", action: "", text: "" });
// Satu ID per isi form: kirim ulang (tombol ganda, jaringan putus) tidak membuat pengajuan baru.
let requestId = newRequestId();

const chosen = computed(() => tinta.value.filter((row) => qty[row.item_code]));

watch(
	() => props.active,
	(value) => value && !loaded.value && init(),
	{ immediate: true }
);
watch(cabang, async (value) => {
	if (!value) return;
	brand.value = "";
	brands.value = await safe(() => call(`${METHOD}.get_brands`, { warehouse_group: value }), []);
	if (brands.value.length === 1) brand.value = brands.value[0];
	loadList();
});
watch(brand, async (value) => {
	clearChosen();
	tinta.value = value
		? await safe(() => call(`${METHOD}.get_tinta`, { warehouse_group: cabang.value, brand: value }), [])
		: [];
});
watch(filter, () => loadList());

function newRequestId() {
	return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
}

function number(value) {
	return Number(value || 0).toLocaleString("id-ID", { maximumFractionDigits: 3 });
}

function messageOf(err) {
	return err?.messages?.join("\n") || err?.message || String(err);
}

async function safe(fn, fallback) {
	try {
		return await fn();
	} catch (err) {
		error.value = messageOf(err);
		return fallback;
	}
}

async function init() {
	error.value = "";
	context.value = (await safe(() => call(`${METHOD}.get_context`), null)) || context.value;
	loaded.value = true;
	cabang.value = context.value.warehouse_groups[0] || "";
}

function clearChosen() {
	for (const code of Object.keys(qty)) delete qty[code];
}

function add(row) {
	notice.value = "";
	if (!qty[row.item_code]) qty[row.item_code] = 1;
}

function change(row, step) {
	const next = (qty[row.item_code] || 0) + step;
	if (next < 1) delete qty[row.item_code];
	else qty[row.item_code] = Math.min(next, row.stok_kemasan);
}

async function ajukan() {
	if (saving.value) return;
	saving.value = true;
	error.value = "";
	notice.value = "";
	try {
		const name = await call(`${METHOD}.simpan`, {
			warehouse_group: cabang.value,
			brand: brand.value,
			items: JSON.stringify(chosen.value.map((row) => ({ item_code: row.item_code, qty_kemasan: qty[row.item_code] }))),
			client_request_id: requestId,
		});
		notice.value = __("Tuang {0} diajukan, menunggu persetujuan Kepala Toko.", [name]);
		clearChosen();
		requestId = newRequestId();
		await loadList();
	} catch (err) {
		error.value = messageOf(err);
	} finally {
		saving.value = false;
	}
}

async function loadList() {
	if (!cabang.value) return;
	loadingList.value = true;
	const args = { warehouse_group: cabang.value };
	if (filter.value !== "hari_ini") args.status = filter.value;
	list.value = await safe(() => call(`${METHOD}.riwayat`, args), []);
	loadingList.value = false;
}

function askReason(doc, action) {
	Object.assign(reason, { name: doc.name, action, text: "" });
}

async function act(doc, action, args = {}) {
	acting.value = doc.name;
	error.value = "";
	notice.value = "";
	try {
		await call(`${METHOD}.${action}`, { name: doc.name, ...args });
		reason.name = "";
		await loadList();
		if (brand.value) {
			tinta.value = await safe(
				() => call(`${METHOD}.get_tinta`, { warehouse_group: cabang.value, brand: brand.value }),
				tinta.value
			);
		}
	} catch (err) {
		error.value = messageOf(err);
	} finally {
		acting.value = "";
	}
}

function confirmReason(doc) {
	return act(doc, reason.action, { alasan: reason.text.trim() });
}
</script>
