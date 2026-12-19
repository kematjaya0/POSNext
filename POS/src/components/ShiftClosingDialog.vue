<template>
	<Dialog v-model="open" :options="{ title: __('Tutup Shift'), size: '6xl' }">
		<template #body-content>
			<div class="flex flex-col gap-4 md:gap-5">
				<div v-if="closingDataResource.loading" class="py-8 text-center md:py-12">
					<div class="inline-block h-12 w-12 animate-spin rounded-full border-b-4 border-[#DC4C31]"></div>
					<p class="mt-3 text-base font-medium text-gray-600 md:text-lg">{{ __("Loading shift data...") }}</p>
					<p class="text-xs text-gray-500 md:text-sm">{{ __("Calculating totals and reconciliation...") }}</p>
				</div>

				<div v-else-if="closingData && !showSuccessReport" class="flex flex-col gap-4 md:gap-5">
					<div
						v-if="showIdleWarning"
						class="flex items-center gap-2 rounded-lg border border-amber-300 bg-amber-50 p-3"
					>
						<FeatherIcon name="alert-triangle" class="h-5 w-5 shrink-0 text-amber-600" />
						<p class="text-xs font-medium text-amber-800 md:text-sm">
							{{ __("This dialog has been open for over a minute. Please close the shift or close this dialog to resume the shift timer.") }}
						</p>
					</div>

					<header class="flex flex-wrap items-center gap-3 rounded-2xl border border-[#E6E8EB] bg-white px-5 py-3.5">
						<span class="flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px] bg-[#DC4C31]">
							<FeatherIcon name="lock" class="h-5 w-5 text-white" />
						</span>
						<p class="m-0 min-w-0 flex-1 text-start text-sm text-[#5F6B76]" data-test="shift-kepala">
							<b class="text-[#1F2933]">{{ closingData.pos_opening_shift }}</b>
							· {{ closingData.user }} · {{ closingData.pos_profile }} ·
							{{ formatDateTime(closingData.period_start_date) }} ({{ getShiftDuration() }})
						</p>
					</header>

					<ShiftSteps :steps="steps" :current="step" :max-step="maxStep" @pilih="pindah" />

					<TutupHitung
						v-if="step === 0"
						v-model="totalText"
						:held="heldApprovals"
						:urutan="labelCompany(closingData.companies[0].company)"
					/>
					<TutupRingkasan
						v-else-if="step === 1"
						:data="closingData"
						:hasil="hasil"
						:bagian-text="bagianText"
						:total-tunai="totalTunai"
						:cash-mode="cashMode"
						:held="heldApprovals"
						:menunggu="cekMenunggu"
						:kembalian="kembalian"
						:sembunyi="hideExpectedAmount"
						:label-company="labelCompany"
						@update-bagian="ubahBagian"
						@pilih-rekap="(i) => pindah(2 + i, true)"
						@buka-menunggu="emit('open-menunggu')"
					/>
					<TutupRekap
						v-else-if="rekapIndex >= 0"
						:company="closingData.companies[rekapIndex]"
						:ringkas="hasil.perCompany[rekapIndex]"
						:sembunyi="hideExpectedAmount"
						:label="labelCompany(closingData.companies[rekapIndex].company)"
					/>
					<TutupKirim
						v-else
						v-model:catatan="catatan"
						:opening-shift="openingShift"
						:total-tunai="totalTunai"
						:hasil="hasil"
						:saldo="saldo"
						:grant="grant"
						:menunggu="cekMenunggu"
						:kembalian-total="Number(closingData.change_total) || 0"
						:sembunyi="hideExpectedAmount"
						:bagian="bagian"
						:lokasi-selisih="lokasiSelisihTeks"
						:alasan-hp="alasanHp"
						@granted="(g) => (grant = g)"
						@batal-setuju="grant = null"
						@status-hp="(s) => (statusHp = s)"
						@hitung-ulang="hitungUlang"
						@buka-menunggu="emit('open-menunggu')"
					/>

					<div
						v-if="errorMessage"
						role="alert"
						class="flex items-start gap-3 rounded-lg border border-red-200 bg-red-50 p-3 md:p-4"
						data-test="tutup-galat"
					>
						<FeatherIcon name="alert-circle" class="mt-0.5 h-5 w-5 shrink-0 text-red-600" />
						<div class="flex-1">
							<h4 class="m-0 text-sm font-medium text-red-800">{{ __("Error Closing Shift") }}</h4>
							<p class="m-0 mt-1 text-sm text-red-700">{{ errorMessage }}</p>
						</div>
						<button type="button" class="min-h-[44px] px-2 text-sm text-red-700 underline" @click="errorMessage = ''">{{ __("Dismiss") }}</button>
					</div>
				</div>

				<!-- Setelah ditutup (mode sembunyikan jumlah seharusnya): hasilnya baru ditampilkan di sini. -->
				<div v-else-if="closingData && showSuccessReport" class="flex flex-col gap-4" data-test="tutup-selesai">
					<div class="flex items-center gap-3 rounded-2xl border border-[#067647] bg-[#E7F6EC] p-4">
						<FeatherIcon name="check-circle" class="h-6 w-6 shrink-0 text-[#067647]" />
						<p class="m-0 font-semibold text-[#067647]">{{ __("Shift berhasil ditutup") }}</p>
					</div>
					<div class="overflow-x-auto rounded-2xl border border-[#E6E8EB] bg-white">
						<table class="w-full min-w-[520px] border-separate border-spacing-0 text-sm">
							<thead>
								<tr class="bg-[#FAFAFB] text-xs font-semibold text-[#5F6B76]">
									<th class="p-2.5 text-start">{{ __("Metode bayar") }}</th>
									<th class="p-2.5 text-end">{{ __("Seharusnya") }}</th>
									<th class="p-2.5 text-end">{{ __("Dihitung") }}</th>
									<th class="p-2.5 text-end">{{ __("Selisih") }}</th>
								</tr>
							</thead>
							<tbody>
								<tr v-for="r in saldo" :key="r.mode_of_payment">
									<td class="border-b border-[#E6E8EB] p-2.5 font-semibold">{{ r.mode_of_payment }}</td>
									<td class="border-b border-[#E6E8EB] p-2.5 text-end tabular-nums">{{ formatRupiah(r.expected) }}</td>
									<td class="border-b border-[#E6E8EB] p-2.5 text-end tabular-nums">{{ formatRupiah(r.counted) }}</td>
									<td class="border-b border-[#E6E8EB] p-2.5 text-end font-bold tabular-nums" :class="sama(r.difference, 0) ? 'text-[#067647]' : 'text-[#B42318]'">{{ formatRupiah(r.difference) }}</td>
								</tr>
							</tbody>
						</table>
					</div>
				</div>

				<div
					v-else-if="closingDataResource.error || errorMessage"
					role="alert"
					class="rounded-lg border border-red-200 bg-red-50 p-3 md:p-4"
				>
					<h3 class="m-0 text-sm font-medium text-red-800">{{ __("Failed to Load Shift Data") }}</h3>
					<p class="m-0 mt-1 text-sm text-red-700">{{ errorMessage || closingDataResource.error }}</p>
				</div>
			</div>
		</template>

		<template #actions>
			<div class="flex w-full flex-col items-stretch gap-2 sm:flex-row sm:items-center sm:justify-between">
				<div class="order-2 flex gap-2 sm:order-1">
					<button
						type="button"
						class="min-h-[44px] rounded-[10px] border border-[#C9CED4] bg-white px-[18px] text-[15px] font-semibold text-[#36414C] disabled:opacity-50"
						:disabled="submitResource.loading"
						data-test="tutup-batal"
						@click="closeDialog"
					>
						{{ showSuccessReport ? __("Close") : __("Cancel") }}
					</button>
					<button
						v-if="closingData && !showSuccessReport && step > 0"
						type="button"
						class="min-h-[44px] rounded-[10px] border border-[#C9CED4] bg-white px-[18px] text-[15px] font-semibold text-[#36414C]"
						data-test="tutup-kembali"
						@click="pindah(step - 1)"
					>
						{{ __("Kembali") }}
					</button>
				</div>
				<div class="order-1 flex flex-col items-stretch gap-2 sm:order-2 sm:flex-row sm:items-center sm:gap-3">
					<span v-if="eodPrintFailed" class="text-center text-sm font-medium text-amber-600 sm:text-end">{{ __("EOD report pending print") }}</span>
					<button
						v-if="eodPrintFailed"
						type="button"
						class="min-h-[44px] rounded-[10px] bg-[#DC4C31] px-[22px] text-[15px] font-bold text-white"
						:disabled="retryPrintLoading"
						@click="retryEodPrint"
					>
						{{ __("Print EOD Report") }}
					</button>
					<template v-if="closingData && !showSuccessReport">
						<div v-if="!terakhir" class="flex flex-col items-end gap-1">
							<button
								type="button"
								class="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-[10px] bg-[#DC4C31] px-[22px] text-[15px] font-bold text-white disabled:bg-[#E9B5AA]"
								:disabled="!!alasanLanjut"
								data-test="tutup-lanjut"
								@click="pindah(step + 1)"
							>
								{{ __("Lanjut ke {0}", [steps[step + 1].label.toLowerCase()]) }}
								<FeatherIcon name="arrow-right" class="h-4 w-4" />
							</button>
							<span v-if="alasanLanjut" class="text-[13px] text-[#8A4B0F]" data-test="alasan-lanjut">{{ alasanLanjut }}</span>
						</div>
						<div v-else class="flex flex-col items-end gap-1">
							<button
								type="button"
								class="min-h-[44px] rounded-[10px] bg-[#DC4C31] px-[22px] text-[15px] font-bold text-white disabled:bg-[#E9B5AA]"
								:disabled="!!alasanKirim || submitResource.loading"
								data-test="tutup-kirim"
								@click="submitClosing"
							>
								{{ submitResource.loading ? __("Closing Shift...") : __("Setujui dan kirim") }}
							</button>
							<span v-if="alasanKirim" class="text-[13px] text-[#8A4B0F]" data-test="alasan-kirim">{{ alasanKirim }}</span>
						</div>
					</template>
				</div>
			</div>
		</template>
	</Dialog>
</template>

<script setup>
import { Dialog, FeatherIcon, createResource } from "frappe-ui";
import { storeToRefs } from "pinia";
import { computed, nextTick, onBeforeUnmount, reactive, ref, watch } from "vue";
import { useCekBayar } from "../composables/useCekBayar";
import { shiftState, useShift } from "../composables/useShift";
import { useFormatters } from "../composables/useFormatters";
import { useToast } from "../composables/useToast";
import { usePOSSettingsStore } from "../stores/posSettings";
import { usePOSShiftStore } from "../stores/posShift";
import { formatRupiah } from "../utils/angkaId";
import { call } from "../utils/apiWrapper";
import { serverMessage } from "../utils/errorHandler";
import { ringkasKembalian } from "../utils/kembalianShift";
import { printEODReport } from "../utils/printEod";
import {
	alasanBelumBisaKirim,
	lokasiSelisih,
	bacaRupiah,
	bagiTunai,
	hitungSelisih,
	saldoPerMetode,
	sama,
	tulisRupiah,
} from "../utils/tutupShift";
import ShiftSteps from "./shift/ShiftSteps.vue";
import TutupHitung from "./shift/TutupHitung.vue";
import TutupKirim from "./shift/TutupKirim.vue";
import TutupRekap from "./shift/TutupRekap.vue";
import TutupRingkasan from "./shift/TutupRingkasan.vue";

const props = defineProps({
	modelValue: { type: Boolean, required: true },
	openingShift: {
		type: String,
		required: true,
		validator: (value) => value && value.length > 0,
	},
});

const emit = defineEmits(["update:modelValue", "shift-closed", "open-menunggu"]);

const open = computed({
	get: () => props.modelValue,
	set: (value) => emit("update:modelValue", value),
});

const { submitClosingShift } = useShift();
const { formatDateTime } = useFormatters();
const { showSuccess, showWarning } = useToast();
const posSettingsStore = usePOSSettingsStore();
const { hideExpectedAmount } = storeToRefs(posSettingsStore);
const shiftStore = usePOSShiftStore();

const closingData = ref(null);
const closingDataResource = createResource({
	url: "nextend.tutup_shift.get_data",
	auto: false,
});
const submitResource = submitClosingShift;

/**
 * Sales from this shift still parked in the approval queue (nextend). Shown, never
 * blocking: their cash is in the drawer but the invoices are drafts, so nothing counts
 * them. Naming them lets whoever reconciles match the difference to a concrete list.
 */
const heldApprovals = ref({ count: 0, total: 0, rows: [] });
const heldApprovalsResource = createResource({
	url: "nextend.sales_approval.pos_next_bridge.get_shift_held_summary",
	auto: false,
});

async function loadHeldApprovals() {
	try {
		const result = await heldApprovalsResource.submit({ pos_opening_shift: props.openingShift });
		heldApprovals.value = result?.message || result || { count: 0, total: 0, rows: [] };
	} catch (error) {
		// Advisory only: a failure here must not stop a shift closing.
		console.debug("Held approval summary unavailable:", error);
		heldApprovals.value = { count: 0, total: 0, rows: [] };
	}
}

/**
 * Sales held for treasury's check (nextend.cek_bayar). Unlike the approval holds, these
 * block the closing (the server refuses it too): their notas are not issued.
 */
const { daftarMenunggu } = useCekBayar();
const cekMenunggu = ref({ jumlah: 0, rows: [] });

async function loadCekMenunggu() {
	const data = await daftarMenunggu(shiftStore.profileName, { silent: true });
	cekMenunggu.value = data || { jumlah: 0, rows: [] };
}

const showSuccessReport = ref(false);
const errorMessage = ref("");
const eodPrintFailed = ref(null);
const retryPrintLoading = ref(false);
const showIdleWarning = ref(false);
let _idleWarningTimer = null;

// -- Langkah dan isian --------------------------------------------------------

const step = ref(0);
const maxStep = ref(0);
const totalText = ref("");
const bagianText = reactive({});
const catatan = ref("");
const grant = ref(null);
const statusHp = ref("");

const companies = computed(() => closingData.value?.companies || []);
const cashMode = computed(() => closingData.value?.cash_mode || "Cash");
const totalTunai = computed(() => bacaRupiah(totalText.value) ?? 0);
const totalDiisi = computed(() => totalText.value !== "");
const bagian = computed(() =>
	Object.fromEntries(companies.value.map((c) => [c.company, bacaRupiah(bagianText[c.company]) ?? 0]))
);
const jumlahBagian = computed(() => Object.values(bagian.value).reduce((s, n) => s + n, 0));
const bagianCocok = computed(() => sama(jumlahBagian.value, totalTunai.value));

const hasil = computed(() => hitungSelisih(companies.value, cashMode.value, bagian.value));
const saldo = computed(() => saldoPerMetode(hasil.value));
const kembalian = computed(() => ringkasKembalian(closingData.value));

// "MAJU JAYA PT" -> "PT"; nama yang tidak berujung PT/CV (atau kembar) dipakai utuh.
function singkatan(nama) {
	const m = String(nama).match(/(?:^|[\s,])(PT|CV)\.?\s*$/i) || String(nama).match(/^(PT|CV)\.?\s/i);
	return m ? m[1].toUpperCase() : nama;
}
const labelCompany = (nama) => {
	const label = singkatan(nama);
	const kembar = companies.value.filter((c) => singkatan(c.company) === label).length > 1;
	return kembar ? nama : label;
};

const steps = computed(() => {
	if (!closingData.value) return [];
	const jumlahNota = companies.value.reduce((s, c) => s + (c.pos_transactions?.length || 0), 0);
	return [
		{ key: "hitung", label: __("Hitung uang"), sub: totalDiisi.value ? formatRupiah(totalTunai.value) : __("Belum diisi") },
		{ key: "ringkasan", label: __("Ringkasan"), sub: __("{0} nota", [jumlahNota]) },
		...companies.value.map((c, i) => ({
			key: `rekap-${i}`,
			label: __("Rekap {0}", [labelCompany(c.company)]),
			// Selisih tidak boleh terlihat di langkah 1: kasir bisa menyesuaikan angka hitungnya.
			sub: hideExpectedAmount.value || step.value < 1
				? __("{0} nota", [c.pos_transactions?.length || 0])
				: hasil.value.perCompany[i].adaSelisih
					? __("Selisih {0}", [formatRupiah(hasil.value.perCompany[i].difference)])
					: __("Selisih 0"),
		})),
		{ key: "kirim", label: __("Setujui & kirim"), sub: __("PIN Kepala Toko") },
	];
});

const terakhir = computed(() => step.value === steps.value.length - 1);
const rekapIndex = computed(() => (step.value >= 2 && !terakhir.value ? step.value - 2 : -1));

const alasanLanjut = computed(() =>
	step.value === 0 && !totalDiisi.value ? __("Isi total uang tunai di laci dulu") : ""
);
const lokasiSelisihTeks = computed(() => lokasiSelisih(hasil.value, (nama) => labelCompany(nama)));
const syaratKirim = computed(() => ({
	menunggu: cekMenunggu.value.jumlah,
	totalDiisi: totalDiisi.value,
	bagianCocok: bagianCocok.value,
	adaSelisih: hasil.value.adaSelisih,
	catatan: catatan.value,
	adaCompany: companies.value.length > 0,
	lokasiSelisih: lokasiSelisihTeks.value,
}));
const alasanKirim = computed(() =>
	alasanBelumBisaKirim({
		...syaratKirim.value,
		disetujui: !!grant.value && grant.value.berlakuSampai > nowMs.value,
		menungguHp: statusHp.value === "Menunggu",
	})
);
// Permohonan ke HP butuh syarat yang sama, kecuali persetujuannya sendiri.
const alasanHp = computed(() => alasanBelumBisaKirim({ ...syaratKirim.value, disetujui: true }));

const nowMs = ref(Date.now());
const tickTimer = setInterval(() => {
	nowMs.value = Date.now();
}, 1000);

// paksa: kartu "Lihat rekap" di Ringkasan boleh melompat ke rekap company mana pun.
function pindah(i, paksa = false) {
	if (i < 0 || i >= steps.value.length) return;
	if (!paksa && i > maxStep.value + 1) return;
	if (i > step.value && alasanLanjut.value) return;
	step.value = i;
	maxStep.value = Math.max(maxStep.value, i);
	errorMessage.value = "";
}

function ubahBagian(company, teks) {
	bagianText[company] = teks;
}

// Total berubah -> bagi ulang (PT dulu). Angka yang sudah disetujui tidak berlaku lagi.
watch(totalTunai, (total) => {
	const baru = bagiTunai(total, companies.value, cashMode.value);
	for (const c of companies.value) bagianText[c.company] = tulisRupiah(baru[c.company]);
});
watch([totalTunai, bagian, catatan], () => {
	grant.value = null;
});

// Permohonan ke HP yang masih berjalan (kasir menutup layar lalu membukanya lagi):
// isian dipulihkan supaya angkanya sama dengan yang diajukan, dan layar langsung ke langkah kirim.
async function pulihPermohonan() {
	try {
		const p = (await call("nextend.tutup_shift.status_permohonan", { opening_shift: props.openingShift })) || {};
		if (!["Menunggu", "Disetujui"].includes(p.status) || !companies.value.length) return;
		totalText.value = tulisRupiah(p.total_tunai);
		await nextTick();
		for (const c of companies.value) bagianText[c.company] = tulisRupiah(p.bagian?.[c.company] ?? 0);
		catatan.value = p.catatan_selisih || "";
		step.value = steps.value.length - 1;
		maxStep.value = step.value;
	} catch (error) {
		console.warn("[tutup-shift] status permohonan HP tidak bisa dimuat", error);
	}
}

async function hitungUlang() {
	// Hitung ulang membatalkan permohonan HP yang masih jalan (angkanya akan berubah).
	await call("nextend.tutup_shift.batalkan_permohonan", { opening_shift: props.openingShift }).catch(() => {});
	try {
		await call("nextend.tutup_shift.catat_hitung_ulang", {
			opening_shift: props.openingShift,
			catatan: catatan.value,
			selisih: hasil.value.difference,
		});
	} catch (error) {
		console.warn("[tutup-shift] riwayat hitung ulang gagal disimpan", error);
	}
	await loadClosingData();
	loadHeldApprovals();
	loadCekMenunggu();
}

function resetIsian() {
	step.value = 0;
	maxStep.value = 0;
	totalText.value = "";
	for (const key of Object.keys(bagianText)) bagianText[key] = "";
	catatan.value = "";
	grant.value = null;
	errorMessage.value = "";
}

watch(open, async (isOpen) => {
	if (isOpen && props.openingShift) {
		// Pause the shift duration counter in the header
		shiftStore.shiftTimerPaused = true;
		showIdleWarning.value = false;
		_idleWarningTimer = setTimeout(() => {
			showIdleWarning.value = true;
		}, 60_000);

		resetIsian();
		// Refresh POS settings to get latest hideExpectedAmount value
		await posSettingsStore.reloadSettings();
		loadHeldApprovals();
		loadCekMenunggu();
		await loadClosingData();
		pulihPermohonan();
	} else {
		shiftStore.shiftTimerPaused = false;
		showIdleWarning.value = false;
		if (_idleWarningTimer) {
			clearTimeout(_idleWarningTimer);
			_idleWarningTimer = null;
		}
		eodPrintFailed.value = null;
	}
});

onBeforeUnmount(() => {
	shiftStore.shiftTimerPaused = false;
	clearInterval(tickTimer);
	if (_idleWarningTimer) {
		clearTimeout(_idleWarningTimer);
		_idleWarningTimer = null;
	}
});

async function loadClosingData() {
	try {
		errorMessage.value = "";
		resetIsian();
		const data = await closingDataResource.submit({ opening_shift: props.openingShift });
		closingData.value = data;
	} catch (error) {
		console.error("Error loading closing data:", error);
		errorMessage.value =
			serverMessage(error) || __("Unable to load shift data. Please check your connection and try again.");
	}
}

async function submitClosing() {
	if (!closingData.value || alasanKirim.value) return;
	try {
		errorMessage.value = "";
		const payload = JSON.parse(JSON.stringify(closingData.value));
		for (const company of payload.companies) {
			company.rincian = undefined;
			for (const row of company.payment_reconciliation) {
				// Tunai = bagian kasir; transfer/QRIS diisi ulang server dari angka treasury.
				row.closing_amount =
					row.mode_of_payment === cashMode.value ? bagian.value[company.company] : row.expected_amount;
			}
		}
		payload.tutup = {
			total_tunai: totalTunai.value,
			catatan_selisih: catatan.value.trim(),
			grant_token: grant.value?.cara === "hp" ? undefined : grant.value?.token,
			permohonan: grant.value?.cara === "hp" ? true : undefined,
		};

		const result = await submitResource.submit({ closing_shift: payload });
		const closingShiftNames = result?.names ?? submitResource.data?.names ?? [];
		if (closingShiftNames.length) {
			try {
				await printEODReports(closingShiftNames);
				eodPrintFailed.value = null;
			} catch (err) {
				console.warn("[eod] print failed", err);
				showWarning(__("EOD report did not print. Use the Reprint button to retry."));
				eodPrintFailed.value = { closingShiftNames };
				showSuccessReport.value = true;
				return;
			}
		}

		if (hideExpectedAmount.value) {
			showSuccessReport.value = true;
		} else {
			emit("shift-closed");
			closeDialog();
		}
	} catch (error) {
		console.error("Error submitting closing shift:", error);
		errorMessage.value = serverMessage(error) || __("Failed to close shift. Please verify all amounts and try again.");
		// Persetujuan yang ditolak server (kedaluwarsa/angka berubah) tidak boleh dipakai lagi.
		grant.value = null;
	}
}

async function printEODReports(names) {
	for (const name of names) {
		await printEODReport(name);
	}
}

async function retryEodPrint() {
	const closingShiftNames = eodPrintFailed.value?.closingShiftNames;
	if (!closingShiftNames?.length) return;

	retryPrintLoading.value = true;
	try {
		await printEODReports(closingShiftNames);
		eodPrintFailed.value = null;
		showSuccess(__("EOD report printed successfully"));
		closeDialog();
	} catch (err) {
		console.warn("[eod] retry print failed", err);
		showWarning(__("EOD report did not print. Please check QZ Tray and retry."));
	} finally {
		retryPrintLoading.value = false;
	}
}

function closeDialog() {
	// Emit shift-closed event if we're closing from the success report
	if (showSuccessReport.value) {
		emit("shift-closed");
	}

	open.value = false;
	closingData.value = null;
	showSuccessReport.value = false;
	errorMessage.value = "";
	eodPrintFailed.value = null;
}

function getShiftDuration() {
	if (!closingData.value || !closingData.value.period_start_date) return __("N/A");

	// Same timezone-safe approach as the header timer
	const { _initialElapsedMs, _receivedAt } = shiftState.value;
	const diff = _initialElapsedMs + (Date.now() - (_receivedAt || Date.now()));
	if (diff < 0) return __("N/A");

	const days = Math.floor(diff / (1000 * 60 * 60 * 24));
	const hours = Math.floor((diff % (1000 * 60 * 60 * 24)) / (1000 * 60 * 60));
	const minutes = Math.floor((diff % (1000 * 60 * 60)) / (1000 * 60));

	if (days > 0) {
		const dayLabel = days === 1 ? __("Day") : __("Days");
		return __("{0} {1} {2}h {3}m", [days, dayLabel, hours, minutes]);
	}
	if (hours > 0) {
		return __("{0}h {1}m", [hours, minutes]);
	}
	return __("{0}m", [minutes]);
}
</script>
