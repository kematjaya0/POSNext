<template>
	<Dialog v-model="show" :options="{ size: 'lg' }">
		<template #body>
			<div class="p-6 text-start" data-test="cek-bayar-dialog">
				<div class="flex items-start gap-4">
					<div
						:class="['flex h-12 w-12 shrink-0 items-center justify-center rounded-full', tampilan.bg]"
					>
						<FeatherIcon :name="tampilan.icon" :class="['h-6 w-6', tampilan.fg]" />
					</div>

					<div class="min-w-0 flex-1">
						<h3 class="text-lg font-semibold text-gray-900">{{ tampilan.judul }}</h3>
						<p class="mt-1 text-base text-gray-600">{{ headline }}</p>
						<p v-if="progres" class="mt-1 text-sm font-semibold text-gray-800" data-test="cek-progres">
							{{ progres }}
						</p>

						<div class="mt-4 space-y-2 rounded-lg bg-gray-50 p-3 text-base">
							<div class="flex justify-between gap-4">
								<span class="text-gray-500">{{ __(jenisInfo.dokumen) }}</span>
								<span class="font-medium text-gray-900 text-end">{{ names.join(" + ") }}</span>
							</div>
							<div v-if="data.customer_name" class="flex justify-between gap-4">
								<span class="text-gray-500">{{ __("Customer") }}</span>
								<span class="font-medium text-gray-900 text-end">{{ data.customer_name }}</span>
							</div>
							<div class="flex justify-between gap-4">
								<span class="text-gray-500">{{ __(jenisInfo.total) }}</span>
								<span class="font-medium text-gray-900">{{ formatCurrency(data.grand_total) }}</span>
							</div>
							<div v-if="jenis === 'pesanan'" class="flex justify-between gap-4" data-test="cek-dp">
								<span class="text-gray-500">{{ __("DP") }}</span>
								<span class="font-medium text-gray-900">{{ formatCurrency(data.dibayar) }}</span>
							</div>
							<div v-if="tagihanText" class="flex justify-between gap-4" data-test="cek-tagihan">
								<span class="text-gray-500">{{ __("Untuk") }}</span>
								<span class="font-medium text-gray-900 text-end">{{ tagihanText }}</span>
							</div>
						</div>

						<div
							v-for="c in data.cek || []"
							:key="c.transfer"
							class="mt-2 space-y-1 rounded-lg border border-gray-200 p-3 text-sm"
							data-test="cek-row"
						>
							<div class="flex flex-wrap items-baseline justify-between gap-2">
								<span :class="['rounded-full px-2 text-xs font-bold', badge(c.keadaan)]">
									{{ __(label(c.keadaan)) }}
								</span>
							</div>
							<TransferDestination :company="c.rekening?.company" :account="c.rekening" :amount="Number(c.nominal)" />
							<div v-if="c.jam_transfer" class="text-gray-600">
								{{ __("Jam transfer") }}: {{ String(c.jam_transfer).slice(0, 5) }}
							</div>
							<div v-if="c.nama_pengirim" class="text-gray-600">
								{{ __("Pengirim") }}: {{ c.nama_pengirim }}
							</div>
							<div v-if="c.total_transfer > c.nominal" class="text-gray-500">
								{{ __("Digabung dengan transaksi lain: satu transfer {0}", [formatCurrency(c.total_transfer)]) }}
							</div>
							<div v-if="c.menunggu_kepala" class="font-medium text-amber-700" data-test="menunggu-kepala">
								{{ __("Menunggu persetujuan Kepala Toko: no. referensi transfer ini sudah pernah dipakai.") }}
							</div>
							<div v-if="c.keadaan === 'menunggu' && c.sejak" class="text-gray-600">
								{{ __("Sudah menunggu") }}: {{ lamaMenunggu(c.sejak, now) }}
							</div>
							<div v-if="c.alasan" class="font-medium text-red-700">
								{{ __("Alasan") }}: {{ c.alasan }}
							</div>
							<div v-if="bisaGantiBaris(data, c)" class="pt-1">
								<Button
									variant="solid"
									data-test="ganti-baris-btn"
									:loading="busy === 'info'"
									:disabled="offline"
									@click="bukaGantiBaris(c)"
								>
									{{ __("Ganti pembayaran") }}
								</Button>
							</div>
						</div>

						<!-- Ganti satu baris transfer yang ditolak -->
						<section
							v-if="baris"
							class="mt-3 flex flex-col gap-2 rounded-lg border border-orange-200 bg-orange-50 p-3"
							data-test="ganti-baris"
						>
							<span class="text-sm font-semibold text-gray-900">
								{{ __("Ganti transfer {0} yang ditolak", [formatCurrency(baris.info.nominal)]) }}
							</span>
							<p class="text-sm text-gray-700" data-test="ganti-baris-kurang">
								{{ __("Yang masih harus dibayar: {0}", [formatCurrency(baris.info.kurang)]) }}
							</p>
							<div v-for="(row, i) in baris.rows" :key="i" class="flex flex-wrap items-center gap-2" data-test="ganti-baris-row">
								<span class="w-20 text-sm font-bold">{{ row.kind === "tunai" ? __("Tunai") : __("Transfer") }}</span>
								<input
									:value="typed(row.amount)"
									type="text"
									inputmode="numeric"
									class="h-10 w-40 rounded border border-gray-300 px-2 text-end text-sm"
									:aria-label="__('Nominal')"
									@input="row.amount = digits($event)"
								/>
								<template v-if="row.kind === 'transfer'">
									<select
										v-if="companies.length > 1"
										v-model="row.company"
										class="h-10 rounded border border-gray-300 bg-white px-2 text-sm"
										:aria-label="__('Rekening tujuan')"
									>
										<option v-for="co in companies" :key="co" :value="co">{{ co }}</option>
									</select>
									<input
										v-model="row.pengirim"
										type="text"
										class="h-10 w-40 rounded border border-gray-300 px-2 text-sm"
										:placeholder="__('Nama pengirim')"
									/>
									<ToggleSwitch :checked="row.kembalian" @change="row.kembalian = $event">
										{{ __("Kembalian tunai") }}
									</ToggleSwitch>
								</template>
								<button
									type="button"
									class="rounded p-2 text-gray-500 hover:bg-orange-100"
									:aria-label="__('Hapus baris')"
									@click="baris.rows.splice(i, 1)"
								>
									<FeatherIcon name="x" class="h-4 w-4" />
								</button>
							</div>
							<div class="flex flex-wrap gap-3 text-sm font-medium text-orange-700">
								<button type="button" data-test="ganti-baris-tunai" @click="tambahBaris('tunai')">{{ __("+ Tunai") }}</button>
								<button type="button" data-test="ganti-baris-transfer" @click="tambahBaris('transfer')">{{ __("+ Transfer") }}</button>
							</div>
							<p v-if="barisReason" class="text-xs font-medium text-red-700" data-test="ganti-baris-reason">
								{{ barisReason }}
							</p>
							<div class="flex justify-end gap-2">
								<Button variant="subtle" @click="baris = null">{{ __("Batal") }}</Button>
								<Button
									variant="solid"
									data-test="ganti-baris-kirim"
									:loading="busy === 'ganti'"
									:disabled="Boolean(barisReason) || offline"
									@click="kirimGantiBaris"
								>
									{{ __("Simpan pembayaran pengganti") }}
								</Button>
							</div>
						</section>

						<p class="mt-4 text-sm text-gray-500">{{ catatan }}</p>
					</div>
				</div>

				<!-- Ganti cara bayar (setelah ditolak) -->
				<section
					v-if="gantiOpen && keadaan === 'ditolak'"
					class="mt-4 rounded-lg border border-blue-200 bg-blue-50 p-3 flex flex-col gap-2"
					data-test="ganti-form"
				>
					<span class="text-sm font-semibold text-gray-900">{{ __("Cara bayar baru") }}</span>
					<div v-for="(row, i) in gantiRows" :key="i" class="flex items-center gap-2">
						<select
							v-model="row.mode_of_payment"
							class="h-10 flex-1 rounded border border-gray-300 bg-white px-2 text-sm"
							:aria-label="__('Cara bayar')"
						>
							<option value="">{{ __("Pilih cara bayar") }}</option>
							<option v-for="m in methods" :key="m.mode_of_payment" :value="m.mode_of_payment">
								{{ __(m.mode_of_payment) }}
							</option>
						</select>
						<input
							v-model.number="row.amount"
							type="number"
							inputmode="decimal"
							min="0"
							class="h-10 w-40 rounded border border-gray-300 px-2 text-end text-sm"
							:aria-label="__('Nominal')"
						/>
						<button
							v-if="gantiRows.length > 1"
							type="button"
							class="rounded p-2 text-gray-500 hover:bg-blue-100"
							:aria-label="__('Hapus baris')"
							@click="gantiRows.splice(i, 1)"
						>
							<FeatherIcon name="x" class="h-4 w-4" />
						</button>
					</div>
					<div class="flex flex-wrap items-center justify-between gap-2 text-sm">
						<button
							v-if="!aturan.satuCara"
							type="button"
							class="font-medium text-blue-700 hover:underline"
							@click="gantiRows.push({ mode_of_payment: '', amount: 0 })"
						>
							{{ __("+ Tambah cara bayar") }}
						</button>
						<span v-else class="text-xs text-gray-600">{{ __("Satu cara bayar") }}</span>
						<span class="text-gray-700" data-test="ganti-total">{{ gantiTotalText }}</span>
					</div>
					<p v-if="perluCekDipilih" class="text-xs text-amber-800">
						{{ __("Cara bayar ini dicek treasury lagi; transaksi terbit setelah transfer barunya diterima.") }}
					</p>
					<p v-if="gantiReason" class="text-xs font-medium text-red-700" data-test="ganti-reason">
						{{ gantiReason }}
					</p>
					<div class="flex justify-end gap-2">
						<Button variant="subtle" @click="gantiOpen = false">{{ __("Batal") }}</Button>
						<Button
							variant="solid"
							:loading="busy === 'ganti'"
							:disabled="Boolean(gantiReason) || offline"
							@click="kirimGanti"
						>
							{{ __("Simpan cara bayar baru") }}
						</Button>
					</div>
				</section>

				<!-- Konfirmasi batal -->
				<section
					v-if="konfirmasiBatal"
					class="mt-4 rounded-lg border border-red-200 bg-red-50 p-3 flex flex-col gap-2"
					data-test="konfirmasi-batal"
				>
					<p class="text-sm text-red-800">
						{{ batalText }}
					</p>
					<p v-if="batalDiterima" class="text-sm font-medium text-red-900" data-test="batal-diterima">
						{{ batalDiterima }}
					</p>
					<div class="flex justify-end gap-2">
						<Button variant="subtle" @click="konfirmasiBatal = false">{{ __("Tidak") }}</Button>
						<Button theme="red" variant="solid" :loading="busy === 'batal'" :disabled="offline" @click="batal">
							{{ __("Ya, batalkan") }}
						</Button>
					</div>
				</section>

				<p
					v-if="keadaan === 'ditolak' && gantiReasonLock && !adaGantiBaris"
					class="mt-4 text-sm font-medium text-amber-700"
					data-test="ganti-terkunci"
				>
					{{ gantiReasonLock }}
				</p>
				<p v-if="offline && keadaan !== 'terbit'" class="mt-4 text-sm font-medium text-amber-700">
					{{ __("POS sedang offline. Status dan tombol aksi butuh internet; tunggu koneksi kembali.") }}
				</p>

				<div class="mt-6 flex flex-wrap justify-end gap-2">
					<Button
						v-if="bisaBatal && !konfirmasiBatal"
						theme="red"
						variant="subtle"
						:disabled="offline"
						@click="konfirmasiBatal = true"
					>
						{{ __("Batalkan transaksi") }}
					</Button>
					<Button
						v-if="keadaan === 'menunggu'"
						variant="subtle"
						:loading="busy === 'status'"
						:disabled="offline"
						@click="refresh"
					>
						{{ __("Cek status") }}
					</Button>
					<Button
						v-if="keadaan === 'ditolak' && !gantiOpen && !adaGantiBaris"
						variant="solid"
						:disabled="offline || Boolean(gantiReasonLock)"
						@click="bukaGanti"
					>
						{{ __("Ganti cara bayar") }}
					</Button>
					<Button
						v-if="keadaan === 'gagal_terbit'"
						variant="solid"
						:loading="busy === 'terbit'"
						:disabled="offline"
						@click="terbitUlang"
					>
						{{ __("Terbitkan ulang") }}
					</Button>
					<Button v-if="keadaan === 'terbit' && cetak.names.length" variant="solid" @click="print">
						<template #prefix><FeatherIcon name="printer" class="h-4 w-4" /></template>
						{{ __(jenisInfo.cetak) }}
					</Button>
					<Button v-if="keadaan !== 'terbit'" variant="ghost" @click="emit('open-list')">
						{{ __("Semua transaksi menunggu") }}
					</Button>
					<Button variant="subtle" @click="show = false">{{ __("Tutup") }}</Button>
				</div>
			</div>
		</template>
	</Dialog>
</template>

<script setup>
/**
 * "Menunggu cek treasury" (nextend.cek_bayar): the sale is a draft until treasury
 * accepts the transfer — no stock out, no receipt, the goods stay. Updates live on
 * the treasury events (polled as a fallback), then offers the print. Ditolak: the
 * cashier replaces the payment or cancels. Gagal terbit: treasury accepted but the
 * nota could not be submitted (e.g. stock sold meanwhile); the cashier retries.
 */
import ToggleSwitch from "@/components/sale/ToggleSwitch.vue";
import TransferDestination from "@/components/sale/TransferDestination.vue";
import { useCekBayar } from "@/composables/useCekBayar";
import { useToast } from "@/composables/useToast";
import { call } from "@/utils/apiWrapper";
import {
	JENIS,
	KEADAAN,
	batalDiterimaText,
	bisaGantiBaris,
	progresText,
	TRANSFER_DITERIMA_EVENT,
	TRANSFER_DITOLAK_EVENT,
	cetakan,
	doctypeOf,
	eventMenyangkut,
	gantiAturan,
	gantiBlockReason,
	gantiTerkunci,
	invoiceNames,
	jenisOf,
	keadaanOf,
	lamaMenunggu,
} from "@/utils/cekBayar";
import { formatRupiah } from "@/utils/angkaId";
import { Button, Dialog, FeatherIcon } from "frappe-ui";
import { computed, onUnmounted, ref, watch } from "vue";

const POLL_MS = 30_000;

const props = defineProps({
	modelValue: { type: Boolean, default: false },
	info: { type: Object, default: () => ({}) },
	posProfile: { type: String, default: "" },
	currency: { type: String, default: "IDR" },
	offline: { type: Boolean, default: false },
	/** Open straight on the replacement payment form (from the waiting list). */
	startGanti: { type: Boolean, default: false },
	/** Modes treasury must check (get_kasir_setup.perlu_cek), for the hint only. */
	perluCek: { type: Array, default: () => [] },
});

const emit = defineEmits(["update:modelValue", "changed", "cancelled", "print", "open-list"]);

const show = computed({
	get: () => props.modelValue,
	set: (value) => emit("update:modelValue", value),
});

const { showSuccess, showWarning } = useToast();
const { busy, statusCek, batalkan, terbitkanUlang, gantiCaraBayar, infoGanti, gantiBaris } = useCekBayar();

const data = ref({});
const now = ref(Date.now());
const konfirmasiBatal = ref(false);
const gantiOpen = ref(false);
const gantiRows = ref([]);
const methods = ref([]);

const formatCurrency = formatRupiah;
const label = (k) => KEADAAN[k]?.label || k;
const badge = (k) => KEADAAN[k]?.badge || "bg-gray-100 text-gray-700";

const names = computed(() => invoiceNames(data.value));
const progres = computed(() => progresText(data.value));
const adaGantiBaris = computed(() => (data.value.cek || []).some((c) => bisaGantiBaris(data.value, c)));
const keadaan = computed(() => keadaanOf(data.value));
// Nota, pesanan (Sales Order + DP), or pelunasan (payment of open bills / extra DP).
const jenis = computed(() => jenisOf(data.value));
const jenisInfo = computed(() => JENIS[jenis.value] || JENIS.nota);
const doctype = computed(() => doctypeOf(data.value));
const cetak = computed(() => cetakan(data.value));
const tagihanText = computed(() =>
	jenis.value === "pelunasan"
		? [...new Set((data.value.tagihan || []).map((t) => t.name))].join(", ") || __("uang muka customer")
		: ""
);
// Accepted money is not lost on cancel: it becomes the customer's advance and the store
// head decides refund or balance (nextend.dana_batal, Fase 7).
const bisaBatal = computed(() => ["menunggu", "ditolak", "gagal_terbit"].includes(keadaan.value));
const batalDiterima = computed(() => batalDiterimaText(data.value, formatCurrency));

const TAMPILAN = {
	menunggu: { icon: "clock", bg: "bg-amber-100", fg: "text-amber-600", judul: __("Menunggu cek treasury") },
	ditolak: { icon: "x-circle", bg: "bg-red-100", fg: "text-red-600", judul: __("Transfer ditolak treasury") },
	gagal_terbit: {
		icon: "alert-triangle",
		bg: "bg-orange-100",
		fg: "text-orange-600",
		judul: __("Transfer diterima, nota belum terbit"),
	},
	terbit: { icon: "check-circle", bg: "bg-green-100", fg: "text-green-600", judul: __("Transfer diterima, transaksi terbit") },
};
const tampilan = computed(() => {
	const base = TAMPILAN[keadaan.value] || TAMPILAN.menunggu;
	const kata = __(jenisInfo.value.dokumen).toLowerCase();
	if (keadaan.value === "terbit") return { ...base, judul: __("Transfer diterima, {0} terbit", [kata]) };
	if (keadaan.value === "gagal_terbit") return { ...base, judul: __("Transfer diterima, {0} belum terbit", [kata]) };
	return base;
});

const headline = computed(() => {
	if (keadaan.value === "terbit") {
		const nama = names.value.join(" + ");
		if (jenis.value === "pesanan") return __("Pesanan {0} dan DP-nya sudah terbit. Cetak tanda terimanya untuk customer.", [nama]);
		if (jenis.value === "pelunasan") return __("Pembayaran {0} sudah tercatat.", [nama]);
		return __("Nota {0} sudah terbit. Cetak struknya, lalu barang boleh dibawa customer.", [nama]);
	}
	return data.value.message || "";
});

const batalText = computed(() => {
	const nama = names.value.join(" + ");
	let teks;
	if (jenis.value === "pesanan") teks = __("Batalkan pesanan {0}? Pesanan dan DP draftnya dihapus.", [nama]);
	else if (jenis.value === "pelunasan") teks = __("Batalkan pembayaran {0}? Tagihannya kembali belum dibayar.", [nama]);
	else teks = __("Batalkan transaksi {0}? Nota draftnya dihapus dan barang tidak jadi dijual.", [nama]);
	// Accepted money gets its own exact sentence (batalDiterima) instead of this general one.
	if (batalDiterima.value) return teks;
	return `${teks} ${__("Kalau customer sudah terlanjur transfer, uangnya diurus treasury.")}`;
});

const catatan = computed(() => {
	switch (keadaan.value) {
		case "ditolak":
			return __(
				"Sampaikan alasan di atas ke customer. Kalau customer membayar dengan cara lain, tekan Ganti cara bayar; kalau tidak jadi beli, batalkan transaksinya."
			);
		case "gagal_terbit":
			return __(
				"Transfer sudah diterima treasury. Selesaikan masalahnya (misalnya stok), lalu tekan Terbitkan ulang. Kalau customer tidak jadi beli, batalkan transaksinya: uangnya menjadi uang muka customer dan Kepala Toko memilih dikembalikan atau dititip."
			);
		case "terbit":
			return cetak.value.names.length || jenis.value !== "pelunasan"
				? __("Transaksi selesai dan sudah masuk hitungan shift.")
				: __("Transaksi selesai dan sudah masuk hitungan shift. Tidak ada nota untuk dicetak: pembayaran ini untuk pesanan atau uang muka customer.");
		default:
			if (jenis.value === "pesanan") {
				return __(
					"Pesanan dan DP-nya tersimpan sebagai draft: tanda terima DP belum bisa dicetak. Pesanan terbit otomatis setelah treasury menerima transfer. Jendela ini boleh ditutup untuk melayani customer lain; transaksinya tetap ada di daftar transaksi menunggu."
				);
			}
			if (jenis.value === "pelunasan") {
				return __(
					"Pembayaran tersimpan sebagai draft: tagihannya masih tercatat belum dibayar dan notanya belum bisa dicetak ulang sebagai lunas. Pembayaran tercatat otomatis setelah treasury menerima transfer. Jendela ini boleh ditutup; transaksinya tetap ada di daftar transaksi menunggu."
				);
			}
			return __(
				"Nota tersimpan sebagai draft: stok belum keluar, struk belum bisa dicetak, dan barang belum boleh dibawa. Nota terbit otomatis setelah treasury menerima transfer. Jendela ini boleh ditutup untuk melayani customer lain; transaksinya tetap ada di daftar transaksi menunggu."
			);
	}
});

const aturan = computed(() => gantiAturan(data.value));
const gantiTotal = computed(() =>
	gantiRows.value.reduce((sum, r) => sum + (r.mode_of_payment ? Number(r.amount) || 0 : 0), 0)
);
const gantiTotalText = computed(() => {
	const total = formatCurrency(gantiTotal.value);
	if (jenis.value === "pesanan") {
		return __("Dibayar {0} · pesanan harus lunas {1}", [total, formatCurrency(aturan.value.min)]);
	}
	return __("Total {0} dari {1}", [total, formatCurrency(aturan.value.min)]);
});
const gantiReasonLock = computed(() => (keadaan.value === "ditolak" ? gantiTerkunci(data.value, formatCurrency) : null));
const gantiReason = computed(() => gantiBlockReason(gantiRows.value, aturan.value, formatCurrency));
const perluCekDipilih = computed(() =>
	gantiRows.value.some((r) => props.perluCek.includes(r.mode_of_payment) && Number(r.amount) > 0)
);

watch(
	() => props.info,
	(info) => {
		data.value = { ...(info || {}) };
		konfirmasiBatal.value = false;
		gantiOpen.value = false;
	},
	{ immediate: true }
);

let pollTimer = null;
let tickTimer = null;

watch(
	show,
	(open) => {
		if (open) {
			now.value = Date.now();
			window.frappe?.realtime?.on(TRANSFER_DITERIMA_EVENT, onTreasuryEvent);
			window.frappe?.realtime?.on(TRANSFER_DITOLAK_EVENT, onTreasuryEvent);
			// Fallback when the socket is down, and to keep "Sudah menunggu" current.
			pollTimer = setInterval(() => keadaan.value === "menunggu" && !props.offline && refresh(), POLL_MS);
			tickTimer = setInterval(() => {
				now.value = Date.now();
			}, POLL_MS);
			if (props.startGanti && keadaan.value === "ditolak" && !gantiReasonLock.value) bukaGanti();
		} else {
			stopListening();
		}
	},
	{ immediate: true }
);

onUnmounted(stopListening);

function stopListening() {
	window.frappe?.realtime?.off(TRANSFER_DITERIMA_EVENT, onTreasuryEvent);
	window.frappe?.realtime?.off(TRANSFER_DITOLAK_EVENT, onTreasuryEvent);
	clearInterval(pollTimer);
	clearInterval(tickTimer);
}

function onTreasuryEvent(payload) {
	if (eventMenyangkut(data.value, payload)) refresh();
}

function apply(result) {
	if (!result) return;
	data.value = result;
	emit("changed", result);
}

async function refresh() {
	if (!data.value.name) return;
	apply(await statusCek(data.value.name, { doctype: doctype.value }));
}

async function batal() {
	const result = await batalkan(data.value.name, doctype.value);
	if (!result) return;
	konfirmasiBatal.value = false;
	showWarning(result.message || __("Transaksi {0} dibatalkan.", [names.value.join(" + ")]));
	emit("cancelled", result.invoices || names.value);
	show.value = false;
}

async function terbitUlang() {
	const result = await terbitkanUlang(data.value.name, doctype.value);
	apply(result);
	if (result?.status === "terbit") showSuccess(__("{0} {1} terbit.", [__(jenisInfo.value.dokumen), result.name]));
}

async function loadMethods() {
	if (methods.value.length || !props.posProfile) return;
	try {
		const rows = await call("pos_next.api.pos_profile.get_payment_methods", { pos_profile: props.posProfile });
		methods.value = rows?.message || rows || [];
	} catch {
		methods.value = [];
	}
}

async function bukaGanti() {
	konfirmasiBatal.value = false;
	await loadMethods();
	// Start from a mode that needs no check (cash first), for the full amount.
	const usual = methods.value.find((m) => m.default && !props.perluCek.includes(m.mode_of_payment));
	const first = usual || methods.value.find((m) => !props.perluCek.includes(m.mode_of_payment));
	gantiRows.value = [{ mode_of_payment: first?.mode_of_payment || "", amount: aturan.value.awal }];
	gantiOpen.value = true;
}

async function kirimGanti() {
	const payments = gantiRows.value
		.filter((r) => r.mode_of_payment && Number(r.amount) > 0)
		.map((r) => ({ mode_of_payment: r.mode_of_payment, amount: Number(r.amount) }));
	const result = await gantiCaraBayar(data.value.name, payments, doctype.value);
	if (!result) return;
	gantiOpen.value = false;
	apply(result);
	if (result.status === "terbit") {
		showSuccess(__("Cara bayar diganti. {0} {1} terbit.", [__(jenisInfo.value.dokumen), result.name]));
	}
	else showSuccess(__("Cara bayar diganti."));
}

// --- Replace one rejected transfer row (cash and/or a new transfer; goes to treasury again) ---
const baris = ref(null);
const companies = computed(() => baris.value?.info?.per_company?.map((r) => r.company) || []);
const digits = (event) => Number(String(event.target.value).replace(/\D/g, "") || 0);
const typed = (value) => (value ? formatRupiah(Number(value)).replace(/^Rp\s?/, "") : "");

async function bukaGantiBaris(cek) {
	konfirmasiBatal.value = false;
	await loadMethods();
	const info = await infoGanti(data.value.name, cek.transfer, doctype.value);
	if (!info) return;
	baris.value = {
		info,
		rows: [{ kind: "tunai", amount: info.kurang, company: info.company, pengirim: "", kembalian: false }],
	};
}

function tambahBaris(kind) {
	const sisa = Math.max(0, baris.value.info.kurang - barisTotal.value);
	baris.value.rows.push({
		kind,
		amount: sisa,
		company: baris.value.info.company,
		pengirim: "",
		kembalian: false,
	});
}

const barisTotal = computed(() => (baris.value?.rows || []).reduce((sum, r) => sum + (Number(r.amount) || 0), 0));
const barisReason = computed(() => {
	if (!baris.value) return null;
	const kurang = Math.round((baris.value.info.kurang - barisTotal.value) * 100) / 100;
	if (!barisTotal.value) return __("Isi nominal pembayaran pengganti.");
	if (kurang > 0.005) return __("Masih kurang {0}.", [formatCurrency(kurang)]);
	return null;
});

async function kirimGantiBaris() {
	const { info, rows } = baris.value;
	const filled = rows.filter((r) => Number(r.amount) > 0);
	const tunai = filled.filter((r) => r.kind === "tunai");
	const mode = (methods.value.find((m) => m.default && !props.perluCek.includes(m.mode_of_payment))
		|| methods.value.find((m) => !props.perluCek.includes(m.mode_of_payment)))?.mode_of_payment;
	if (tunai.length && !methods.value.length) await loadMethods();
	const payments = tunai.map((r) => ({ mode_of_payment: mode, amount: Number(r.amount) }));
	const transfers = filled
		.filter((r) => r.kind === "transfer")
		.map((r, i) => ({
			id: `ganti-${Date.now()}-${i}`,
			company: r.company || info.company,
			mode: info.mode,
			amount: Number(r.amount),
			pengirim: r.pengirim || "",
			kembalian_tunai: r.kembalian ? 1 : 0,
		}));
	const result = await gantiBaris(data.value.name, info.transfer, payments, transfers, doctype.value);
	if (!result) return;
	baris.value = null;
	apply(result);
	if (result.status === "terbit") showSuccess(__("Pembayaran diganti. {0} {1} terbit.", [__(jenisInfo.value.dokumen), result.name]));
	else showSuccess(__("Pembayaran pengganti disimpan."));
}

function print() {
	emit("print", cetak.value.names, cetak.value.doctype);
}
</script>
