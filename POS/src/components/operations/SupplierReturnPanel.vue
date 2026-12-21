<template>
	<section v-show="active" class="ops-panel" aria-label="Retur supplier">
		<div class="ops-scroll"><div class="ops-content">
			<div class="ops-row ops-between"><h1>{{ __(view === 'edit' ? 'Pengajuan retur supplier' : view === 'detail' ? 'Detail retur supplier' : 'Retur Supplier') }}</h1><button v-if="view !== 'list'" type="button" class="ops-button" :disabled="busy || reading" @click="view = 'list'">← {{ __('Daftar') }}</button></div>
			<p class="ops-muted">{{ __('Pengajuan dikirim ke purchasing untuk diperiksa. Stok belum dipindahkan saat mengajukan.') }}</p>
			<p v-if="error" role="alert" class="ops-error">{{ error }}</p>
			<p v-if="success" role="status" class="ops-success">{{ __('Pengajuan {0} berhasil dikirim.', [success]) }}</p>
			<template v-if="view === 'list'">
				<button type="button" class="ops-button ops-primary" data-test="new-supplier-return" :disabled="offline || loading" @click="start">{{ __(draft ? 'Lanjutkan isian retur' : '+ Ajukan retur supplier') }}</button>
				<form class="ops-stack" @submit.prevent="loadList()"><label class="ops-field">{{ __('Cari nomor retur, supplier, atau gudang') }}<input v-model="query" type="search" maxlength="80" /></label><button class="ops-button" :disabled="loading || offline">{{ __('Cari / Perbarui') }}</button></form>
				<p v-if="loading" role="status">{{ __('Memuat retur…') }}</p><p v-else-if="!rows.length" class="ops-muted">{{ __('Belum ada pengajuan retur yang cocok.') }}</p>
				<article v-for="row in rows" :key="row.name" class="ops-card"><strong>{{ row.name }}</strong><span class="ops-badge">{{ __(row.status) }}</span><p>{{ row.supplier }}</p><p class="ops-muted">{{ row.warehouse }} · {{ row.company }}</p><p class="ops-muted">{{ date(row.creation) }}</p><button type="button" class="ops-button" :disabled="loading || offline" @click="openDetail(row.name)">{{ __('Lihat pengajuan') }}</button></article>
				<button v-if="hasMore" type="button" class="ops-button" :disabled="loading || offline" @click="loadList(true)">{{ __('Muat berikutnya') }}</button>
			</template>
			<template v-else-if="view === 'detail' && detail">
				<strong>{{ detail.name }}</strong><span class="ops-badge">{{ __(detail.status) }}</span><p>{{ detail.supplier }}</p><p class="ops-muted">{{ detail.warehouse }} · {{ detail.company }} · {{ date(detail.creation) }}</p>
				<p v-if="detail.note" class="ops-notice">{{ __('Catatan purchasing') }}: {{ detail.note }}</p>
				<p v-if="detail.reviewed_at" class="ops-muted">{{ __('Ditinjau') }}: {{ date(detail.reviewed_at) }}</p>
				<article v-for="line in detail.lines" :key="line.item_code" class="ops-card"><strong>{{ line.item_name }}</strong><p class="ops-muted">{{ line.item_code }}</p><p>{{ formatAngkaId(line.qty) }} {{ line.uom }}</p><p>{{ line.reason }}</p><p class="ops-muted">{{ __('Diambil supplier') }}: {{ formatAngkaId(line.picked || 0) }} {{ line.uom }} · {{ __('Diselesaikan') }}: {{ formatAngkaId(line.released || 0) }} {{ line.uom }}</p></article>
				<button type="button" class="ops-button" :disabled="loading || offline" @click="openDetail(detail.name)">{{ __('Perbarui progres') }}</button>
			</template>
			<form v-else-if="view === 'edit' && draft" id="ops-supplier-return-form" ref="form" class="ops-stack" novalidate @submit.prevent="submit">
				<fieldset class="ops-stack" :disabled="busy || frozen || reading">
					<label class="ops-field">{{ __('Gudang asal') }}<select v-model="draft.warehouse" data-test="return-warehouse"><option value="">{{ __('Pilih gudang asal') }}</option><option v-for="w in warehouses" :key="w.name" :value="w.name">{{ w.name }} ({{ w.company }})</option></select></label>
					<p v-if="draft.supplier" class="ops-muted">{{ __('Supplier dipilih') }}: {{ draft.supplierName }}</p>
					<label class="ops-field">{{ __('Cari supplier') }}<input v-model="supplierQuery" type="search" autocomplete="off" data-test="return-supplier-search" @input="search('supplier')" /></label>
					<div class="ops-results"><button v-for="supplier in suppliers" :key="supplier.name" type="button" class="ops-button" data-test="return-choose-supplier" @click="chooseSupplier(supplier)">{{ supplier.supplier_name || supplier.name }} · {{ supplier.name }}</button></div>
					<label class="ops-field">{{ __('Tambah barang') }}<input v-model="itemQuery" type="search" autocomplete="off" data-test="return-item-search" @input="search('item')" /></label>
					<p v-if="searching" role="status" class="ops-muted">{{ __('Mencari…') }}</p><p v-if="searchHint" role="status" class="ops-muted">{{ searchHint }}</p>
					<div class="ops-results"><button v-for="item in items" :key="item.name" type="button" class="ops-button" data-test="return-choose-item" @click="chooseItem(item)"><strong>{{ item.item_name }}</strong><span>{{ item.name }}</span></button></div>
					<article v-for="row in draft.lines" :key="row.item.name" class="ops-card"><strong>{{ row.item.item_name }}</strong><p class="ops-muted">{{ row.item.name }}</p>
						<div class="ops-pair"><label class="ops-field">{{ __('Jumlah') }}<input v-model="row.qty" inputmode="decimal" data-test="return-qty" /></label><label class="ops-field">{{ __('Satuan') }}<select v-model="row.uom" data-test="return-uom"><option v-for="u in row.item.uoms" :key="u.uom" :value="u.uom">{{ u.uom }}</option></select></label></div>
						<label class="ops-field">{{ __('Alasan retur') }}<textarea v-model="row.reason" maxlength="1000" data-test="return-reason" /></label>
						<label class="ops-field">{{ __('Foto barang (opsional, JPG/PNG/WebP, maksimal 3 MB)') }}<input type="file" accept="image/jpeg,image/png,image/webp" @change="attachPhoto(row, $event)" /></label>
						<img v-if="row.photo" :src="row.photo" class="ops-photo" :alt="__('Foto barang retur')" />
						<button v-if="row.photo" type="button" class="ops-button" @click="row.photo = ''">{{ __('Hapus foto') }}</button><button type="button" class="ops-button" @click="draft.lines = draft.lines.filter(r => r !== row)">{{ __('Hapus barang') }}</button>
					</article>
				</fieldset>
				<p v-if="frozen" class="ops-notice">{{ __('Konfirmasi belum diterima. Coba kirim ulang isian yang sama untuk memastikan hasilnya.') }}</p>
				<button v-if="!frozen" type="button" class="ops-button" :disabled="busy || reading" @click="discard">{{ __('Buang isian retur') }}</button>
			</form>
		</div></div>
		<footer v-if="view === 'edit' && draft" class="ops-footer"><div class="ops-content"><p class="ops-muted">{{ draft.lines.length }} {{ __('jenis barang') }}</p><button type="submit" form="ops-supplier-return-form" class="ops-button ops-primary" data-test="send-supplier-return" :disabled="busy || reading || offline">{{ __(busy ? 'Mengirim…' : frozen ? 'Coba kirim ulang' : 'Kirim pengajuan') }}</button></div></footer>
	</section>
</template>

<script setup>
import { computed, onMounted, onUnmounted, ref, watch } from "vue";
import { onBeforeRouteLeave } from "vue-router";
import { formatAngkaId, parseAngkaId } from "@/utils/angkaId";
import { newRequestKey, operationError, purchasing, sendOperation } from "@/utils/purchasingOperations";
const props = defineProps({ active: Boolean, context: { type: Object, required: true }, offline: Boolean, defaultWarehouse: String });
const emit = defineEmits(["busy"]);
const warehouses = computed(() => props.context.supplier_return_warehouses || []);
const view = ref("list"), rows = ref([]), detail = ref(null), query = ref(""), hasMore = ref(false);
const draft = ref(null), loading = ref(false), busy = ref(false), frozen = ref(false), reading = ref(false), error = ref(""), success = ref(""), form = ref(null);
const itemQuery = ref(""), supplierQuery = ref(""), items = ref([]), suppliers = ref([]), searching = ref(false), searchHint = ref("");
let sequence = 0, lookup = 0, timer;
const date = value => String(value || "").replace("T", " ").slice(0, 16);
const endpoint = (method, args = {}) => purchasing(`supplier_returns_pos.${method}`, args);
function stopSearch() { clearTimeout(timer); ++lookup; searching.value = false; items.value = []; suppliers.value = []; }
async function loadList(more = false) {
	if (props.offline) return;
	const id = ++sequence; loading.value = true; error.value = "";
	try {
		const result = await endpoint("get_requests", { txt: query.value, offset: more ? rows.value.length : 0 });
		if (id !== sequence) return;
		rows.value = more ? [...rows.value, ...result.rows] : result.rows; hasMore.value = result.has_more;
	} catch (e) { if (id === sequence) error.value = operationError(e); }
	finally { if (id === sequence) loading.value = false; }
}
async function openDetail(name) {
	if (props.offline || loading.value) return;
	const id = ++sequence; loading.value = true; error.value = "";
	try { const result = await endpoint("get_request", { name }); if (id === sequence) { detail.value = result; view.value = "detail"; } }
	catch (e) { if (id === sequence) error.value = operationError(e); }
	finally { if (id === sequence) loading.value = false; }
}
function start() {
	if (!draft.value) draft.value = { warehouse: warehouses.value.find(w => w.name === props.defaultWarehouse)?.name || (warehouses.value.length === 1 ? warehouses.value[0].name : ""), supplier: "", supplierName: "", lines: [], request_key: newRequestKey() };
	error.value = ""; success.value = ""; view.value = "edit";
}
function search(kind) {
	stopSearch(); searchHint.value = "";
	const txt = (kind === "item" ? itemQuery.value : supplierQuery.value).trim();
	if (txt.length < 2 || props.offline) return;
	const id = lookup; searching.value = true;
	timer = setTimeout(async () => {
		try { const found = await endpoint("search", { kind, txt }); if (id !== lookup) return; (kind === "item" ? items : suppliers).value = found; if (!found.length) searchHint.value = __("Tidak ditemukan. Periksa nama atau kode."); }
		catch (e) { if (id === lookup) error.value = operationError(e); }
		finally { if (id === lookup) searching.value = false; }
	}, 250);
}
function chooseSupplier(row) { draft.value.supplier = row.name; draft.value.supplierName = row.supplier_name || row.name; supplierQuery.value = ""; stopSearch(); }
function chooseItem(item) {
	if (draft.value.lines.some(row => row.item.name === item.name)) { searchHint.value = __("Barang sudah ada. Ubah jumlah di baris yang tersedia."); return; }
	if (draft.value.lines.length >= 100) { error.value = __("Maksimal 100 barang per pengajuan."); return; }
	draft.value.lines.push({ item, qty: "1", uom: item.stock_uom, reason: "", photo: "" }); itemQuery.value = ""; stopSearch();
}
async function attachPhoto(row, event) {
	const file = event.target.files?.[0]; event.target.value = "";
	if (!file) return;
	if (!["image/jpeg", "image/png", "image/webp"].includes(file.type) || file.size > 3 * 1024 * 1024) { error.value = __("Pilih foto JPG, PNG atau WebP maksimal 3 MB."); return; }
	reading.value = true; emit("busy", true); error.value = "";
	try { row.photo = await new Promise((resolve, reject) => { const reader = new FileReader(); reader.onload = () => resolve(reader.result); reader.onerror = () => reject(new Error(__("Foto tidak dapat dibaca."))); reader.readAsDataURL(file); }); }
	catch (e) { error.value = operationError(e); }
	finally { reading.value = false; emit("busy", false); }
}
function discard() { if (window.confirm(__("Buang isian retur yang belum dikirim?"))) { draft.value = null; view.value = "list"; stopSearch(); } }
async function submit() {
	if (busy.value || reading.value || props.offline) return;
	error.value = "";
	const data = draft.value;
	if (!warehouses.value.some(w => w.name === data.warehouse) || !data.supplier || !data.lines.length) { error.value = __("Pilih gudang asal, supplier dari hasil pencarian, dan minimal satu barang."); return; }
	const lines = [];
	for (const row of data.lines) {
		const parsed = parseAngkaId(row.qty), unit = row.item.uoms.find(u => u.uom === row.uom);
		if (parsed.error || !Number.isFinite(parsed.nilai) || parsed.nilai <= 0 || !unit || (unit.must_be_whole_number && !Number.isInteger(parsed.nilai)) || !row.reason.trim()) { error.value = __("Isi jumlah positif, satuan yang valid, dan alasan retur untuk setiap barang."); return; }
		lines.push({ item_code: row.item.name, qty: parsed.nilai, uom: row.uom, reason: row.reason.trim(), photo: row.photo || undefined });
	}
	if (lines.reduce((n, r) => n + (r.photo?.length || 0), 0) > 14000000) { error.value = __("Total foto retur maksimal 10 MB. Kurangi ukuran atau jumlah foto."); return; }
	busy.value = true; emit("busy", true); stopSearch();
	try {
		const result = await sendOperation("supplier_returns_pos.submit_request", { payload: { warehouse: data.warehouse, supplier: data.supplier, lines, request_key: data.request_key } });
		if (!result?.name) throw Object.assign(new Error(__("Nomor pengajuan belum diterima. Coba kirim ulang.")), { uncertain: true });
		success.value = result.name; draft.value = null; frozen.value = false; view.value = "list"; await loadList();
	} catch (e) { error.value = operationError(e); frozen.value = !!e.uncertain; }
	finally { busy.value = false; emit("busy", false); }
}
watch(() => [props.active, props.offline], ([active, offline]) => { if (active && !offline && view.value === "list") loadList(); if (!active) stopSearch(); }, { immediate: true });
const dirty = () => !!draft.value && (!!draft.value.supplier || draft.value.lines.length > 0);
function beforeUnload(event) { if (dirty()) { event.preventDefault(); event.returnValue = ""; } }
onBeforeRouteLeave(() => !dirty() || window.confirm(__("Keluar dari POS dan membuang isian retur yang belum dikirim?")));
onMounted(() => window.addEventListener("beforeunload", beforeUnload));
onUnmounted(() => { stopSearch(); ++sequence; window.removeEventListener("beforeunload", beforeUnload); });
</script>
