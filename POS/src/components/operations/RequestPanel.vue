<template>
	<section v-show="active" class="ops-panel" aria-label="Permintaan barang">
		<div class="ops-scroll">
			<div class="ops-content">
				<div class="ops-row ops-between">
					<h1>{{ __(view === 'edit' ? 'Permintaan baru' : view === 'detail' ? 'Detail permintaan' : 'Permintaan Barang') }}</h1>
					<button v-if="view !== 'list'" type="button" class="ops-button" :disabled="busy" @click="view = 'list'">← {{ __("Daftar") }}</button>
				</div>
				<div v-if="success" class="ops-success ops-stack" role="status" data-test="request-success">
					<p>{{ __("Permintaan {0} berhasil dikirim ke pembelian.", [success]) }}</p>
					<button type="button" class="ops-button" @click="openDetail({ material_request: success })">{{ __("Lihat permintaan") }}</button>
				</div>
				<p v-if="error" class="ops-error" role="alert">{{ error }}</p>
				<template v-if="view === 'list'">
					<button type="button" class="ops-button ops-primary" :disabled="busy" data-test="new-request" @click="startRequest">{{ __(draft ? 'Lanjutkan isian permintaan' : '+ Buat permintaan') }}</button>
					<form class="ops-stack" @submit.prevent="loadList()">
						<label class="ops-field">{{ __("Cari permintaan atau barang") }}<input v-model="query" type="search" placeholder="Nomor permintaan, nama atau kode barang" /></label>
						<div class="ops-row">
							<select v-model="status" class="ops-search" aria-label="Status permintaan" @change="loadList()"><option value="all">{{ __("Semua permintaan") }}</option><option value="open">{{ __("Masih berjalan") }}</option><option value="completed">{{ __("Selesai dipesan / diterima") }}</option><option value="stopped">{{ __("Dihentikan") }}</option></select>
							<button class="ops-button" :disabled="loading || offline">{{ __("Cari / Perbarui") }}</button>
						</div>
					</form>
					<p v-if="loading" role="status">{{ __("Memuat permintaan…") }}</p>
					<p v-else-if="!rows.length" class="ops-muted">{{ __(offline ? 'Sambungkan internet untuk memuat permintaan.' : 'Belum ada permintaan yang cocok.') }}</p>
					<article v-for="row in rows" :key="`${row.material_request}:${row.warehouse_group}`" class="ops-card">
						<strong>{{ row.material_request }}</strong><span class="ops-badge">{{ requestStatus(row.status) }}</span>
						<p>{{ row.branch_label }} · {{ row.item_count }} {{ __("jenis barang") }}</p>
						<p class="ops-muted">{{ row.requested_by_name }} · {{ row.transaction_date }}</p>
						<button type="button" class="ops-button" :disabled="loading || offline" @click="openDetail(row)">{{ __("Lihat permintaan") }}</button>
					</article>
					<button v-if="hasMore" class="ops-button" :disabled="loading || offline" @click="loadList(true)">{{ __("Muat berikutnya") }}</button>
				</template>
				<template v-else-if="view === 'detail' && detail">
					<strong>{{ detail.name }}</strong><span class="ops-badge">{{ requestStatus(detail.status) }}</span>
					<p class="ops-muted">{{ detail.requested_by_name }} · {{ detail.transaction_date }}</p>
					<article v-for="row in detail.items" :key="row.row_name" class="ops-card">
						<strong>{{ row.item_name }}</strong><p class="ops-muted">{{ row.item_code }} · {{ row.warehouse_name }}</p>
						<p>{{ __("Diminta") }}: {{ formatAngkaId(row.requested_qty) }} {{ row.uom }}</p>
						<p>{{ __("Dipesan") }}: {{ formatAngkaId(row.ordered_qty) }} {{ row.uom }}</p>
						<p>{{ __("Diterima") }}: {{ formatAngkaId(row.received_qty) }} {{ row.uom }}</p>
						<p>{{ __("Disiapkan pembelian") }}: {{ formatAngkaId(row.draft_qty) }} {{ row.uom }}</p>
						<p>{{ __("Belum disiapkan") }}: {{ formatAngkaId(row.available_qty) }} {{ row.uom }}</p>
					</article>
					<button class="ops-button" :disabled="loading || offline" @click="openDetail({ material_request: detail.name, warehouse_group: detail.warehouse_group })">{{ __("Perbarui progres") }}</button>
				</template>
				<form v-else-if="view === 'edit' && draft" ref="form" id="ops-request-form" novalidate class="ops-stack" @submit.prevent="submit">
					<fieldset class="ops-stack" :disabled="busy || frozen">
						<label class="ops-field">{{ __("Gudang tujuan") }}
							<select v-model="draft.warehouse" data-test="request-warehouse" :aria-invalid="!!errors.warehouse"><option value="">{{ __("Pilih gudang tujuan") }}</option><option v-for="w in requestWarehouses" :key="w.name" :value="w.name">{{ w.warehouse_group_label }} · {{ w.warehouse_name }} ({{ w.company }})</option></select>
							<span v-if="errors.warehouse" class="ops-error">{{ errors.warehouse }}</span>
						</label>
						<label class="ops-field">{{ __("Tanggal dibutuhkan") }}<input v-model="draft.date" data-test="request-date" type="date" :min="context.today" :aria-invalid="!!errors.date" /><span v-if="errors.date" class="ops-error">{{ errors.date }}</span></label>
						<label class="ops-field">{{ __("Tambah barang") }}<input v-model="itemQuery" type="search" data-test="request-item-search" autocomplete="off" placeholder="Cari nama atau kode barang" @input="scheduleSearch" /></label>
						<p v-if="searching" class="ops-muted" role="status">{{ __("Mencari barang…") }}</p>
						<p v-if="searchError" class="ops-error" role="alert">{{ searchError }}</p>
						<div class="ops-results" aria-label="Hasil pencarian barang">
							<button v-for="item in results" :key="item.name" type="button" class="ops-button" data-test="choose-request-item" @click="chooseItem(item)"><strong>{{ item.item_name }}</strong><span class="ops-muted">{{ item.name }} · {{ item.purchase_uom || item.stock_uom }}</span></button>
						</div>
						<p v-if="errors.items" class="ops-error">{{ errors.items }}</p>
						<p v-if="hint" role="status" class="ops-muted">{{ hint }}</p>
						<article v-for="row in draft.items" :key="row.item.name" class="ops-card">
							<strong>{{ row.item.item_name }}</strong><p class="ops-muted">{{ row.item.name }}</p>
							<div class="ops-pair">
								<label class="ops-field">{{ __("Jumlah") }}<input v-model="row.qty" :data-qty="row.item.name" data-test="request-qty" inputmode="decimal" :aria-invalid="!!errors[row.item.name]" @input="delete errors[row.item.name]" /></label>
								<label class="ops-field">{{ __("Satuan") }}<select v-model="row.uom" data-test="request-uom"><option v-for="unit in row.item.uoms" :key="unit.uom" :value="unit.uom">{{ unit.uom }}</option></select></label>
							</div>
							<p v-if="errors[row.item.name]" class="ops-error">{{ errors[row.item.name] }}</p>
							<button type="button" class="ops-button" @click="draft.items = draft.items.filter(r => r !== row)">{{ __("Hapus barang") }}</button>
						</article>
					</fieldset>
					<p v-if="frozen" class="ops-notice">{{ __("Konfirmasi belum diterima. Kirim ulang isian yang sama untuk memastikan hasilnya.") }}</p>
				</form>
			</div>
		</div>
		<footer v-if="view === 'edit' && draft" class="ops-footer"><div class="ops-content"><p class="ops-muted">{{ draft.items.length }} {{ __("jenis barang") }}</p><button type="submit" form="ops-request-form" class="ops-button ops-primary" :disabled="busy || offline" data-test="send-request">{{ __(busy ? 'Mengirim…' : frozen ? 'Coba kirim ulang' : 'Kirim permintaan') }}</button></div></footer>
	</section>
</template>

<script setup>
import { computed, nextTick, onUnmounted, ref, watch } from "vue";
import { formatAngkaId, parseAngkaId } from "@/utils/angkaId";
import { newRequestKey, operationError, purchasing, requestStatus, sendOperation } from "@/utils/purchasingOperations";

const props = defineProps({ active: Boolean, context: { type: Object, required: true }, offline: Boolean, defaultWarehouse: String });
const emit = defineEmits(["busy"]);
const requestWarehouses = computed(() => props.context.request_warehouses || props.context.warehouses);
const view = ref("list"), rows = ref([]), hasMore = ref(false), query = ref(""), status = ref("all"), detail = ref(null);
const draft = ref(null), errors = ref({}), error = ref(""), success = ref(""), loading = ref(false), busy = ref(false), frozen = ref(false), form = ref(null);
const itemQuery = ref(""), results = ref([]), searching = ref(false), searchError = ref(""), hint = ref("");
let timer, searchSequence = 0, listSequence = 0, offset = 0;

async function loadList(more = false) {
	if (props.offline) return;
	const sequence = ++listSequence;
	loading.value = true; error.value = "";
	const nextOffset = more ? offset + 50 : 0;
	try {
		const result = await purchasing("api.get_request_groups", { offset: nextOffset, txt: query.value, include_completed: 1, status: status.value === "all" ? null : status.value, sort: "transaction_date" });
		if (sequence !== listSequence) return;
		rows.value = more ? [...rows.value, ...result.rows] : result.rows;
		hasMore.value = result.has_more; offset = nextOffset;
	} catch (e) { if (sequence === listSequence) error.value = operationError(e); }
	finally { if (sequence === listSequence) loading.value = false; }
}
async function openDetail(row) {
	if (props.offline || loading.value) return;
	loading.value = true; error.value = "";
	try {
		detail.value = await purchasing("api.get_request", { name: row.material_request, warehouse_group: row.warehouse_group || null });
		view.value = "detail";
	} catch (e) { error.value = operationError(e); }
	finally { loading.value = false; }
}
function startRequest() {
	if (!draft.value) {
		const allowed = requestWarehouses.value;
		const warehouse = allowed.find(w => w.name === props.defaultWarehouse)?.name || (allowed.length === 1 ? allowed[0].name : "");
		draft.value = { warehouse, date: props.context.today, items: [], request_key: newRequestKey() };
	}
	success.value = ""; error.value = ""; view.value = "edit";
}
function scheduleSearch() {
	clearTimeout(timer); const sequence = ++searchSequence;
	results.value = []; searchError.value = ""; searching.value = false;
	const txt = itemQuery.value.trim();
	if (txt.length < 2 || props.offline) return;
	searching.value = true;
	timer = setTimeout(async () => {
		try {
			const found = await purchasing("api.search", { kind: "item", txt });
			if (sequence !== searchSequence) return;
			results.value = found;
			if (!found.length) searchError.value = __("Barang tidak ditemukan. Periksa nama atau kodenya.");
		} catch (e) { if (sequence === searchSequence) searchError.value = operationError(e); }
		finally { if (sequence === searchSequence) searching.value = false; }
	}, 250);
}
async function chooseItem(item) {
	const existing = draft.value.items.find(r => r.item.name === item.name);
	if (!existing && draft.value.items.length >= 100) { searchError.value = __("Maksimal 100 barang per permintaan."); return; }
	if (!existing) draft.value.items.push({ item, qty: "1", uom: item.purchase_uom || item.stock_uom });
	hint.value = existing ? __("Barang sudah ada. Ubah jumlah pada isian yang tersedia.") : "";
	itemQuery.value = ""; results.value = []; ++searchSequence; clearTimeout(timer); searching.value = false;
	delete errors.value.items;
	await nextTick(); [...(form.value?.querySelectorAll("[data-qty]") || [])].find(input => input.dataset.qty === item.name)?.focus();
}
async function submit() {
	if (busy.value || props.offline) return;
	error.value = ""; errors.value = {};
	const data = draft.value, items = [];
	if (!requestWarehouses.value.some(w => w.name === data.warehouse)) errors.value.warehouse = __("Pilih gudang tujuan.");
	if (!data.date || data.date < props.context.today) errors.value.date = __("Pilih tanggal hari ini atau sesudahnya.");
	if (!data.items.length) errors.value.items = __("Tambahkan setidaknya satu barang.");
	for (const row of data.items) {
		const parsed = parseAngkaId(row.qty), unit = row.item.uoms.find(u => u.uom === row.uom);
		if (parsed.error || !Number.isFinite(parsed.nilai) || parsed.nilai <= 0) errors.value[row.item.name] = parsed.error || __("Jumlah harus lebih dari nol.");
		else if (!unit || (unit.must_be_whole_number && !Number.isInteger(parsed.nilai))) errors.value[row.item.name] = __("Jumlah dan satuan harus sesuai; satuan ini memerlukan bilangan bulat.");
		items.push({ item_code: row.item.name, uom: row.uom, qty: parsed.nilai });
	}
	if (Object.keys(errors.value).length) { await nextTick(); form.value?.querySelector('[aria-invalid="true"]')?.focus(); return; }
	busy.value = true; emit("busy", true);
	try {
		const result = await sendOperation("api.create_request", { warehouse: data.warehouse, schedule_date: data.date, items, request_key: data.request_key });
		if (!result.name) throw Object.assign(new Error("Nomor permintaan belum diterima. Coba kirim ulang."), { uncertain: true });
		success.value = result.name; draft.value = null; frozen.value = false; view.value = "list";
		await loadList();
	} catch (e) { error.value = operationError(e); frozen.value = !!e.uncertain; }
	finally { busy.value = false; emit("busy", false); }
}
watch(() => [props.active, props.offline], ([active, offline]) => { if (active && !offline && view.value === "list") loadList(); if (!active) { clearTimeout(timer); ++searchSequence; searching.value = false; } }, { immediate: true });
onUnmounted(() => { clearTimeout(timer); ++searchSequence; ++listSequence; });
</script>
