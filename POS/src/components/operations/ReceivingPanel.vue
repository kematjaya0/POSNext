<template>
	<section v-show="active" class="ops-panel" aria-label="Cek barang datang">
		<div class="ops-scroll"><div class="ops-content">
			<div class="ops-row ops-between"><h1>{{ __(view === 'edit' ? 'Periksa barang datang' : view === 'detail' ? 'Hasil pemeriksaan' : 'Cek Barang Datang') }}</h1><button v-if="view !== 'list'" type="button" class="ops-button" :disabled="busy || mediaBusy" @click="view = 'list'">← {{ __("Daftar") }}</button></div>
			<div v-if="success.length" class="ops-success ops-stack" role="status" data-test="receiving-success"><p>{{ __("Hasil pemeriksaan berhasil dikirim ke admin penerimaan.") }}</p><button v-for="check in success" :key="check.name" type="button" class="ops-button" @click="openCheck(check.name)">{{ check.name }} · {{ __("Lihat hasil") }}</button></div>
			<p v-if="error" class="ops-error" role="alert">{{ error }}</p>
			<template v-if="view === 'list'">
				<button v-if="draft" type="button" class="ops-button ops-primary" data-test="resume-check" @click="view = 'edit'">{{ __("Lanjutkan isian pemeriksaan") }} · {{ draft.order.name }}</button>
				<nav class="ops-receiving-tabs" aria-label="Daftar pengecekan barang" data-test="receiving-list-tabs"><button type="button" class="ops-button" aria-label="PO untuk diperiksa" :aria-pressed="mode === 'orders'" @click="setMode('orders')">{{ __("Periksa PO") }}</button><button type="button" class="ops-button" aria-label="Riwayat pemeriksaan" :aria-pressed="mode === 'history'" @click="setMode('history')">{{ __("Riwayat") }}</button></nav>
				<form class="ops-stack" @submit.prevent="loadList()"><label class="ops-field">{{ __(mode === 'orders' ? 'Cari PO, supplier, atau barang' : 'Cari pemeriksaan, PO, atau supplier') }}<input v-model="query" type="search" /></label><button class="ops-button" :disabled="loading || offline">{{ __("Cari / Perbarui") }}</button></form>
				<p v-if="loading" role="status">{{ __("Memuat daftar…") }}</p><p v-else-if="!rows.length" class="ops-muted">{{ __(offline ? 'Sambungkan internet untuk memuat daftar.' : 'Tidak ada dokumen yang cocok.') }}</p>
				<article v-for="row in rows" :key="`${row.name}:${row.warehouse}`" class="ops-card">
					<strong>{{ row.supplier_name }}</strong><p>{{ mode === 'orders' ? row.name : row.purchase_order }}</p><p class="ops-muted">{{ row.warehouse_name }}</p>
					<template v-if="mode === 'orders'"><p>{{ row.item_count }} {{ __("baris barang") }}</p><p v-if="row.check_count" class="ops-muted">{{ __("Sudah pernah diperiksa; masih ada sisa PO.") }}</p><button type="button" class="ops-button" :disabled="loading || offline" data-test="open-order" @click="openOrder(row)">{{ __("Periksa barang") }}</button></template>
					<template v-else><span class="ops-badge">{{ checkStatus(row) }}</span><p class="ops-muted">{{ row.name }} · {{ row.received_on }}</p><p v-if="row.delivery_note_no || row.sj_barcode" class="ops-muted" data-test="history-delivery-identity">{{ __("SJ") }}: <strong>{{ row.delivery_note_no || "—" }}</strong> · {{ __("Barcode") }}: {{ row.sj_barcode || "—" }}</p><p v-if="row.photo_count" class="ops-muted" data-test="history-photo-count">{{ __("{0} foto/berkas surat jalan", [row.photo_count]) }}</p><p v-if="row.rejected" class="ops-error">{{ row.rejection_reason }}</p><button type="button" class="ops-button" :disabled="loading || offline" @click="openCheck(row.name)">{{ __("Lihat hasil") }}</button></template>
				</article>
				<button v-if="hasMore" type="button" class="ops-button" :disabled="loading || offline" @click="loadList(true)">{{ __("Muat berikutnya") }}</button>
			</template>
			<template v-else-if="view === 'detail' && detail">
				<strong>{{ detail.supplier_name }}</strong><p>{{ detail.purchase_order }} · {{ detail.warehouse_name }}</p>
				<span class="ops-badge">{{ detail.rejected ? __('Ditolak') : detail.status === 'PR disahkan' ? __('Penerimaan disahkan') : __('Menunggu tindak lanjut admin penerimaan') }}</span>
				<p class="ops-muted">{{ detail.name }} · {{ detail.received_on }} · {{ detail.checked_by }}</p>
				<div class="ops-card">
					<strong>{{ __("Surat jalan") }}: {{ detail.delivery_note_no }}</strong><p>{{ __("Barcode") }}: {{ detail.sj_barcode }}</p><p>{{ __("Hasil SPG") }}: {{ __(detail.field_verdict === 'excess' ? 'Barang lebih' : 'Sesuai pesanan') }}</p><p v-if="detail.note">{{ detail.note }}</p><p v-if="detail.rejected" class="ops-error">{{ detail.rejection_reason }}</p>
					<p class="ops-muted">{{ __("Foto / PDF surat jalan ({0})", [detail.files.length]) }}</p>
					<div v-if="detail.files.length" class="ops-gallery" data-test="detail-photo-gallery">
						<a v-for="file in detail.files" :key="file.name" class="ops-gallery-item" :href="file.file_url" target="_blank" rel="noopener noreferrer">
							<img v-if="isImageFile(file)" :src="file.file_url" :alt="file.file_name" class="ops-photo" />
							<span v-else class="ops-file-chip">{{ __("PDF / BERKAS") }}</span>
							<span class="ops-gallery-cap">{{ file.file_name }}</span>
						</a>
					</div>
					<p v-else class="ops-muted">{{ __("Belum ada foto surat jalan.") }}</p>
				</div>
				<p class="ops-muted">{{ __("Jumlah datang dan pengesahan penerimaan ditangani oleh admin penerimaan.") }}</p>
				<button type="button" class="ops-button" :disabled="loading || offline" @click="openCheck(detail.name)">{{ __("Perbarui status") }}</button>
			</template>
			<form v-else-if="view === 'edit' && draft" ref="form" id="ops-receiving-form" novalidate class="ops-stack" @submit.prevent="submit">
				<div class="ops-card"><strong>{{ draft.order.supplier_name }}</strong><p>{{ draft.order.name }} · {{ draft.order.warehouse_name }}</p><p v-if="draft.order.last_delivery" class="ops-muted">{{ __("Kiriman lanjutan: isi nomor surat jalan yang baru.") }}</p>
					<section class="ops-stack" aria-label="Barang dan sisa pesanan" data-test="order-items"><h2>{{ __("Barang dan sisa pesanan") }}</h2><div v-for="row in draft.order.items" :key="row.row_name" class="ops-order-item"><strong>{{ row.item_name }}</strong><p class="ops-muted">{{ row.item_code }}</p><p>{{ __("Sisa pesanan") }}: <strong>{{ formatAngkaId(row.available_qty) }} {{ row.uom }}</strong></p></div></section>
				</div>
				<p class="ops-muted" data-test="delivery-number-note">{{ __("Satu penerimaan untuk satu surat jalan. Beberapa foto/lembar surat jalan dengan nomor yang sama cukup diunggah sebagai beberapa foto di penerimaan ini.") }}</p>
				<button type="button" class="ops-button" :disabled="busy || frozen || mediaBusy" @click="discardDraft">{{ __("Buang isian pemeriksaan") }}</button>
				<button v-if="stale" type="button" class="ops-button" :disabled="busy || loading || offline" @click="refreshOrder">{{ __("Perbarui sisa PO; pertahankan isian") }}</button>
				<fieldset class="ops-stack" :disabled="busy || frozen || mediaBusy">
					<label class="ops-field">{{ __("Tanggal diterima") }}<input v-model="draft.date" type="date" :max="context.today" :aria-invalid="!!errors.date" data-test="received-date" /><span v-if="errors.date" class="ops-error">{{ errors.date }}</span></label>
					<article v-if="draft.delivery" class="ops-card">
						<div class="ops-row ops-between"><h2>{{ __("Surat jalan") }}</h2></div>
						<label class="ops-field">{{ __("Nomor surat jalan") }}<input v-model="draft.delivery.number" maxlength="140" data-test="delivery-number" :aria-invalid="!!errors[`${draft.delivery.id}:number`]" /><span v-if="errors[`${draft.delivery.id}:number`]" class="ops-error">{{ errors[`${draft.delivery.id}:number`] }}</span></label>
						<label class="ops-field">{{ __("Barcode surat jalan") }}<input v-model="draft.delivery.barcode" maxlength="140" autocomplete="off" placeholder="Tekan Buat & cetak barcode" data-test="delivery-barcode" :aria-invalid="!!errors[`${draft.delivery.id}:barcode`]" /><span v-if="errors[`${draft.delivery.id}:barcode`]" class="ops-error">{{ errors[`${draft.delivery.id}:barcode`] }}</span></label>
						<button type="button" class="ops-button" :disabled="offline" data-test="print-delivery-barcode" @click="printBarcode">{{ __(draft.delivery.printing ? 'Menyiapkan cetakan…' : draft.delivery.barcode.trim() ? 'Cetak ulang barcode' : 'Buat & cetak barcode') }}</button>
						<p v-if="draft.delivery.printMessage" class="ops-muted" role="status">{{ draft.delivery.printMessage }}</p>
						<p v-if="draft.delivery.printError" class="ops-error" role="alert">{{ draft.delivery.printError }}</p>
						<p class="ops-muted">{{ __("Tempel stiker pada surat jalan.") }} <a href="/cetak-barcode" target="_blank" rel="noopener noreferrer">{{ __("Pengaturan printer") }}</a></p>
						<fieldset class="ops-stack"><legend>{{ __("Hasil pemeriksaan") }}</legend><div class="ops-pair" role="radiogroup" aria-label="Hasil pemeriksaan"><button type="button" class="ops-button ops-verdict-match" role="radio" :aria-checked="draft.delivery.verdict === 'match'" :aria-pressed="draft.delivery.verdict === 'match'" data-test="verdict-match" @click="draft.delivery.verdict = 'match'"><span aria-hidden="true">{{ draft.delivery.verdict === 'match' ? '●' : '○' }}</span><span>✓ {{ __("Sesuai pesanan") }}</span></button><button type="button" class="ops-button ops-verdict-excess" role="radio" :aria-checked="draft.delivery.verdict === 'excess'" :aria-pressed="draft.delivery.verdict === 'excess'" data-test="verdict-excess" @click="draft.delivery.verdict = 'excess'"><span aria-hidden="true">{{ draft.delivery.verdict === 'excess' ? '●' : '○' }}</span><span>! {{ __("Barang lebih") }}</span></button></div><span v-if="errors[`${draft.delivery.id}:verdict`]" class="ops-error">{{ errors[`${draft.delivery.id}:verdict`] }}</span></fieldset>
						<label class="ops-field">{{ __("Catatan untuk admin (opsional)") }}<textarea v-model="draft.delivery.note" maxlength="2000" /></label>
						<strong>{{ __("Foto / PDF surat jalan") }}</strong>
						<p class="ops-muted">{{ __("Unggah hingga 8 foto atau PDF. Beberapa foto/lembar surat jalan dengan nomor yang sama disimpan pada penerimaan ini.") }}</p>
						<div class="ops-row">
							<button type="button" class="ops-button" @click="capturePhoto()">{{ __("Ambil foto surat jalan") }}</button>
							<label class="ops-button ops-file-button">{{ __("Pilih foto / PDF") }}<input type="file" accept="image/*,application/pdf" multiple data-test="delivery-files" @change="chooseFiles" /></label>
						</div>
						<span v-if="errors[`${draft.delivery.id}:files`]" class="ops-error">{{ errors[`${draft.delivery.id}:files`] }}</span>
						<div v-if="draft.delivery.files.length" class="ops-gallery" data-test="delivery-gallery">
							<div v-for="(entry, fileIndex) in draft.delivery.files" :key="entry.url || entry.file.name + fileIndex" class="ops-gallery-item">
								<img v-if="entry.url" :src="entry.url" :alt="entry.file.name" class="ops-photo" />
								<span v-else class="ops-file-chip">{{ __("PDF / BERKAS") }}</span>
								<p class="ops-gallery-cap">{{ entry.file.name }}</p>
								<div class="ops-row">
									<button v-if="entry.url" type="button" class="ops-button" @click="zoomPhoto(entry)">{{ __("Perbesar") }}</button>
									<button v-if="entry.url" type="button" class="ops-button" @click="capturePhoto(fileIndex)">{{ __("Ambil ulang") }}</button>
									<button type="button" class="ops-button" @click="removeFile(fileIndex)">{{ __("Hapus lampiran") }}</button>
								</div>
							</div>
						</div>
					</article>
				</fieldset>
				<p v-if="frozen" class="ops-notice">{{ __("Konfirmasi belum diterima. Kirim ulang isian yang sama untuk memastikan hasilnya.") }}</p>
			</form>
		</div></div>
		<footer v-if="view === 'edit' && draft" class="ops-footer"><div class="ops-content"><p class="ops-muted">{{ __("Jumlah datang diisi admin penerimaan. Pengiriman ini belum mengesahkan stok masuk.") }}</p><button type="submit" form="ops-receiving-form" class="ops-button ops-primary" :disabled="busy || offline || mediaBusy || stale" data-test="send-check">{{ __(busy ? 'Mengirim…' : mediaBusy ? (draft.delivery?.printing ? 'Menyiapkan barcode…' : 'Menyiapkan foto…') : frozen ? 'Coba kirim ulang' : 'Kirim hasil pemeriksaan') }}</button></div></footer>
		<dialog ref="zoom" class="ops-zoom"><div class="ops-stack"><button type="button" class="ops-button" @click="zoom.close()">{{ __("Tutup foto") }}</button><img v-if="zoomEntry" :src="zoomEntry.url" :alt="zoomEntry.file.name" style="width:100%;object-fit:contain" /></div></dialog>
	</section>
</template>

<script setup>
import { nextTick, onUnmounted, ref, watch } from "vue";
import { formatAngkaId } from "@/utils/angkaId";
import { checkStatus, loadPurchasingMedia, loadReceivingBarcode, newRequestKey, operationError, purchasing, sendOperation } from "@/utils/purchasingOperations";

const props = defineProps({ active: Boolean, context: { type: Object, required: true }, offline: Boolean });
const emit = defineEmits(["busy"]);
const view = ref("list"), mode = ref("orders"), query = ref(""), rows = ref([]), hasMore = ref(false), loading = ref(false), detail = ref(null);
const draft = ref(null), busy = ref(false), frozen = ref(false), mediaBusy = ref(false), stale = ref(false), errors = ref({}), error = ref(""), success = ref([]);
const form = ref(null), zoom = ref(null), zoomEntry = ref(null);
let sequence = 0, offset = 0, scanner, mediaSequence = 0;
const newDelivery = () => ({ id: newRequestKey(), number: "", barcode: "", verdict: "", note: "", files: [], printing: false, printMessage: "", printError: "" });
const isImageFile = (file) => /\.(jpe?g|png|webp|gif|hei[cf])$/i.test(file?.file_name || file?.file_url || file?.name || "");
async function loadList(more = false) {
	if (props.offline) return;
	const current = ++sequence, selected = mode.value, nextOffset = more ? offset + 50 : 0;
	loading.value = true; error.value = "";
	try {
		const result = await purchasing(selected === "orders" ? "receiving.get_orders" : "receiving.get_checks", { txt: query.value, offset: nextOffset, ...(selected === "history" ? { mode: "field" } : {}) });
		if (current !== sequence) return;
		rows.value = more ? [...rows.value, ...result.rows] : result.rows; hasMore.value = result.has_more; offset = nextOffset;
	} catch (e) { if (current === sequence) error.value = operationError(e); }
	finally { if (current === sequence) loading.value = false; }
}
function setMode(value) { mode.value = value; rows.value = []; hasMore.value = false; loadList(); }
async function openOrder(row) {
	if (loading.value || props.offline) return;
	if (draft.value) {
		error.value = __("Masih ada isian pemeriksaan. Lanjutkan dan kirim isian tersebut terlebih dahulu."); return;
	}
	loading.value = true; error.value = "";
	try {
		const order = await purchasing("receiving.get_order", { name: row.name, warehouse: row.warehouse, only_remaining: 1 });
		if (!order.items.length) throw new Error("Sisa PO sudah diproses. Perbarui daftar PO.");
		draft.value = { order, date: order.today, request_key: newRequestKey(), delivery: newDelivery() };
		stale.value = false; errors.value = {}; success.value = []; view.value = "edit";
	} catch (e) { error.value = operationError(e); }
	finally { loading.value = false; }
}
async function refreshOrder() {
	loading.value = true; error.value = "";
	try {
		const order = await purchasing("receiving.get_order", { name: draft.value.order.name, warehouse: draft.value.order.warehouse, only_remaining: 1 });
		if (!order.items.length) throw new Error("Sisa PO sudah diproses. Periksa riwayat atau hubungi admin penerimaan.");
		draft.value.order = order; stale.value = false;
	} catch (e) { error.value = operationError(e); }
	finally { loading.value = false; }
}
async function openCheck(name) {
	if (loading.value || props.offline) return;
	loading.value = true; error.value = "";
	try { detail.value = await purchasing("receiving.get_check", { name }); view.value = "detail"; }
	catch (e) { error.value = operationError(e); }
	finally { loading.value = false; }
}
function release(entry) { if (entry.url) URL.revokeObjectURL(entry.url); }
function removeFile(index) { const delivery = draft.value?.delivery; if (!delivery) return; release(delivery.files[index]); delivery.files.splice(index, 1); }
function clearDraft() { draft.value?.delivery.files.forEach(release); draft.value = null; }
function discardDraft() {
	if (!window.confirm(__("Buang isian dan lampiran pemeriksaan ini?"))) return;
	closeMedia(); clearDraft(); errors.value = {}; error.value = ""; stale.value = false; view.value = "list"; loadList();
}
function addFile(file, replaceIndex) {
	const delivery = draft.value.delivery;
	const entry = { file, url: /\.(jpe?g|png|webp|gif)$/i.test(file.name) ? URL.createObjectURL(file) : null };
	if (replaceIndex !== undefined) { release(delivery.files[replaceIndex]); delivery.files.splice(replaceIndex, 1, entry); }
	else delivery.files.push(entry);
}
async function printBarcode() {
	const delivery = draft.value?.delivery;
	if (!delivery || busy.value || mediaBusy.value || frozen.value || props.offline) return;
	mediaBusy.value = true; emit("busy", true); delivery.printing = true; delivery.printMessage = ""; delivery.printError = "";
	try {
		const printer = await loadReceivingBarcode(props.context.receiving_barcode_asset);
		if (!delivery.barcode.trim()) delivery.barcode = await printer.create();
		delete errors.value[`${delivery.id}:barcode`];
		// Persist the generated code before printing: failure or cancellation
		// must reprint this SJ's code rather than allocating another barcode.
		const method = await printer.print(delivery.barcode.trim());
		delivery.printMessage = __(method === "qz" ? "Label barcode dikirim ke printer." : "Barcode siap. Pilih printer label pada dialog cetak.");
	} catch (e) { delivery.printError = operationError(e); }
	finally { delivery.printing = false; mediaBusy.value = false; emit("busy", false); }
}
async function capturePhoto(replaceIndex) {
	const delivery = draft.value?.delivery;
	if (!delivery) return;
	if (mediaBusy.value || (replaceIndex === undefined && delivery.files.length >= 8)) { error.value = __("Maksimal 8 lampiran per surat jalan."); return; }
	const current = ++mediaSequence;
	mediaBusy.value = true; error.value = "";
	try {
		await loadPurchasingMedia();
		if (!props.active || current !== mediaSequence) return;
		scanner ||= window.createDocumentScanner();
		const result = await scanner.capture({ allowFilePicker: false });
		if (result?.file && props.active && current === mediaSequence) addFile(result.file, replaceIndex);
	} catch (e) { error.value = operationError(e); }
	finally { mediaBusy.value = false; }
}
async function chooseFiles(event) {
	const delivery = draft.value?.delivery;
	if (!delivery) return;
	const files = [...(event.target.files || [])]; event.target.value = "";
	if (!files.length) return;
	if (delivery.files.length + files.length > 8) { error.value = __("Maksimal 8 lampiran per surat jalan."); return; }
	if (files.some(file => !/\.(jpe?g|png|webp|gif|hei[cf]|pdf)$/i.test(file.name))) { error.value = __("Pilih foto atau PDF surat jalan."); return; }
	const current = ++mediaSequence;
	mediaBusy.value = true; error.value = "";
	try {
		for (const file of files) {
			if (/\.pdf$/i.test(file.name)) { addFile(file); continue; }
			await loadPurchasingMedia();
			if (!props.active || current !== mediaSequence) break;
			scanner ||= window.createDocumentScanner();
			const result = await scanner.scan(file);
			if (result?.file && props.active && current === mediaSequence) addFile(result.file);
		}
	} catch (e) { error.value = operationError(e); }
	finally { mediaBusy.value = false; }
}
async function zoomPhoto(entry) { zoomEntry.value = entry; await nextTick(); zoom.value.showModal(); }
async function submit() {
	if (busy.value || mediaBusy.value || props.offline || stale.value) return;
	errors.value = {}; error.value = "";
	const data = draft.value, delivery = data.delivery;
	if (!data.date || data.date > props.context.today) errors.value.date = __("Pilih tanggal penerimaan sampai hari ini.");
	const number = delivery.number.trim();
	if (!number) errors.value[`${delivery.id}:number`] = __("Nomor surat jalan wajib diisi.");
	if (!delivery.barcode.trim()) errors.value[`${delivery.id}:barcode`] = __("Buat dan cetak barcode surat jalan terlebih dahulu.");
	if (!delivery.verdict) errors.value[`${delivery.id}:verdict`] = __("Pilih hasil pemeriksaan.");
	if (!delivery.files.length) errors.value[`${delivery.id}:files`] = __("Lampirkan setidaknya satu foto atau PDF surat jalan.");
	if (Object.keys(errors.value).length) { await nextTick(); form.value.querySelector('[aria-invalid="true"]')?.focus(); form.value.querySelector('.ops-error')?.scrollIntoView?.({ block: "center" }); return; }
	busy.value = true; emit("busy", true);
	try {
		const payload = { purchase_order: data.order.name, warehouse: data.order.warehouse, modified: data.order.modified, received_on: data.date, request_key: data.request_key,
			items: data.order.items.map(row => ({ row_name: row.row_name, qty: row.available_qty })),
			deliveries: [{ delivery_note_no: number, sj_barcode: delivery.barcode.trim(), verdict: delivery.verdict, note: delivery.note.trim() }],
		};
		const result = await sendOperation("receiving.submit_check", payload, [delivery.files.map(entry => entry.file)]);
		const checks = result.checks || [result];
		if (checks.length !== 1 || !checks[0]?.name) throw Object.assign(new Error("Konfirmasi pemeriksaan belum lengkap. Coba kirim ulang."), { uncertain: true });
		success.value = checks; frozen.value = false; clearDraft(); view.value = "list"; mode.value = "history";
		await loadList();
	} catch (e) {
		error.value = operationError(e); frozen.value = !!e.uncertain;
		stale.value = e.exc_type === "TimestampMismatchError";
	} finally { busy.value = false; emit("busy", false); }
}
function closeMedia() { ++mediaSequence; scanner?.cancel(); zoom.value?.close(); }
watch(() => [props.active, props.offline], ([active, offline]) => {
	if (!active) closeMedia();
	if (active && !offline && view.value === "list") loadList();
}, { immediate: true });
onUnmounted(() => { ++sequence; closeMedia(); clearDraft(); });
</script>

<style scoped>
.ops-zoom { width:min(96vw,900px); max-height:94dvh; padding:12.8px; border:0; border-radius:9.6px; background:#fff; color:#111827; }
.ops-zoom::backdrop { background:#0009; }
</style>
