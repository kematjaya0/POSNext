<template>
	<Dialog v-model="show" :options="{ title: __('Transaksi belum selesai'), size: '3xl' }">
		<template #body-content>
			<div class="flex flex-col gap-3 text-start" data-test="transaksi-menunggu">
				<p class="text-xs text-gray-600">
					{{ __("Selesaikan semua sebelum tutup shift.") }}
				</p>

				<div class="flex items-center justify-between gap-2">
					<span class="text-xs text-gray-500">
						{{ loading ? __("Memuat…") : __("{0} transaksi", [rows.length]) }}
					</span>
					<Button variant="subtle" :loading="loading" :disabled="offline" @click="load">
						{{ __("Muat ulang") }}
					</Button>
				</div>

				<p v-if="offline" class="rounded bg-amber-50 p-2 text-xs font-medium text-amber-800">
					{{ __("POS sedang offline. Daftar dan tombol aksi butuh internet; tunggu koneksi kembali.") }}
				</p>

				<p v-if="!loading && !rows.length" class="rounded bg-gray-50 p-3 text-sm text-gray-500">
					{{ __("Semua transaksi di shift ini sudah selesai.") }}
				</p>

				<div
					v-for="r in rows"
					:key="r.name"
					class="flex flex-col gap-1.5 rounded-lg border border-gray-200 bg-white p-3"
					data-test="menunggu-row"
				>
					<div class="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
						<span class="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
							<span :class="['whitespace-nowrap rounded-full px-2 text-xs font-bold', badge(keadaanOf(r))]">
								{{ __(label(keadaanOf(r))) }}
							</span>
							<span
								v-if="r.dibawa"
								class="rounded bg-orange-100 px-1.5 text-xs font-medium text-orange-800"
								data-test="dari-kemarin"
							>
								{{ __("Dari kemarin") }}
							</span>
							<span
								v-if="jenisOf(r) !== 'nota'"
								class="rounded bg-gray-100 px-1.5 text-xs font-medium text-gray-700"
								data-test="menunggu-jenis"
							>
								{{ __(JENIS[jenisOf(r)].dokumen) }}
							</span>
							<span class="truncate text-sm font-semibold text-gray-900">
								{{ r.customer_name || r.name }}
							</span>
						</span>
						<span class="text-sm font-bold text-gray-900">{{ formatCurrency(r.grand_total) }}</span>
					</div>
					<div class="text-xs text-gray-500">
						<span class="font-mono">{{ invoiceNames(r).join(" + ") }}</span>
						<template v-for="c in r.cek || []" :key="c.transfer">
							· {{ __("Transfer {0}", [formatCurrency(c.nominal)]) }}
							<template v-if="c.nama_pengirim">{{ __("dari {0}", [c.nama_pengirim]) }}</template>
						</template>
						<template v-if="keadaanOf(r) === 'menunggu' && sejakPaling(r)">
							· {{ __("menunggu {0}", [lamaMenunggu(sejakPaling(r), now)]) }}
						</template>
					</div>
					<template v-if="tahanHarga(r)">
						<p v-if="keadaanOf(r) === 'persetujuan_harga'" class="text-sm font-medium text-amber-800">
							{{ __("Menunggu {0}", [r.persetujuan?.role]) }} · {{ lamaMenunggu(r.persetujuan?.sejak, now) }}
						</p>
						<template v-else>
							<p class="text-sm font-medium text-red-700">
								{{ __("Alasan") }}: {{ r.persetujuan?.alasan || __("tanpa alasan") }}
							</p>
							<p v-if="uangKembali(r)" class="text-sm font-semibold text-red-900" data-test="kembalikan-uang">
								{{ uangKembali(r) }}
							</p>
						</template>
					</template>
					<p v-if="menungguKepala(r)" class="text-xs font-medium text-amber-700" data-test="menunggu-kepala">
						{{ __("Menunggu persetujuan Kepala Toko: no. referensi transfer ini sudah pernah dipakai.") }}
					</p>
					<p v-if="!tahanHarga(r) && alasan(r)" class="text-xs font-medium text-red-700">
						{{ __("Alasan") }}: {{ alasan(r) }}
					</p>
					<p v-if="keadaanOf(r) === 'ditolak' && terkunci(r)" class="text-xs text-amber-700">
						{{ terkunci(r) }}
					</p>

					<div v-if="konfirmasi === r.name" class="rounded bg-red-50 p-2 text-xs text-red-800">
						{{ batalText(r) }}
						<p v-if="batalDiterimaText(r, formatCurrency)" class="mt-1 font-medium text-red-900" data-test="batal-diterima">
							{{ batalDiterimaText(r, formatCurrency) }}
						</p>
						<div class="mt-2 flex justify-end gap-2">
							<Button size="sm" variant="subtle" :class="TOMBOL" @click="konfirmasi = ''">{{ __("Tidak") }}</Button>
							<Button
								size="sm"
								:class="TOMBOL"
								theme="red"
								variant="solid"
								:loading="busy === 'batal'"
								:disabled="offline"
								@click="batal(r)"
							>
								{{ __("Ya, batalkan") }}
							</Button>
						</div>
					</div>

					<div v-else class="flex flex-wrap justify-end gap-2">
						<Button
							size="sm"
							:class="TOMBOL"
							theme="red"
							variant="subtle"
							:disabled="offline"
							@click="konfirmasi = r.name"
						>
							{{ __("Batalkan") }}
						</Button>
						<Button
							v-if="keadaanOf(r) === 'ditolak'"
							size="sm"
							:class="TOMBOL"
							variant="solid"
							:disabled="offline || Boolean(terkunci(r))"
							@click="emit('open', r, { ganti: true })"
						>
							{{ __("Ganti pembayaran") }}
						</Button>
						<Button
							v-if="keadaanOf(r) === 'gagal_terbit'"
							size="sm"
							:class="TOMBOL"
							variant="solid"
							:loading="busy === 'terbit' && aktif === r.name"
							:disabled="offline"
							@click="terbitUlang(r)"
						>
							{{ __("Terbitkan ulang") }}
						</Button>
						<Button
							v-if="keadaanOf(r) === 'persetujuan_harga'"
							size="sm"
							:class="TOMBOL"
							variant="solid"
							:loading="busy === 'kirim' && aktif === r.name"
							:disabled="offline"
							@click="kirim(r)"
						>
							{{ __("Kirim ulang") }}
						</Button>
						<Button
							v-if="!tahanHarga(r)"
							size="sm"
							variant="subtle"
							:class="TOMBOL"
							@click="emit('open', r, { ganti: false })"
						>
							{{ __("Lihat") }}
						</Button>
					</div>
				</div>
			</div>
		</template>
	</Dialog>
</template>

<script setup>
/**
 * Every sale of this shift not finished yet (nextend.cek_bayar.daftar_menunggu): held by
 * price approval (waiting or refused) or by treasury (waiting, refused, not issued).
 * The detail and the replacement payment form live in CekBayarDialog ("open").
 */
import { draftSoChanged } from "@/utils/draftSo";
import { useCekBayar } from "@/composables/useCekBayar";
import { useToast } from "@/composables/useToast";
import {
	JENIS,
	KEADAAN,
	batalDiterimaText,
	batalText,
	doctypeOf,
	gantiTerkunci,
	invoiceNames,
	jenisOf,
	keadaanOf,
	kembalikanUangText,
	lamaMenunggu,
	sejakPaling,
	tahanHarga,
} from "@/utils/cekBayar";
import { formatRupiah } from "@/utils/angkaId";
import { Button, Dialog } from "frappe-ui";
import { computed, ref, watch } from "vue";

const props = defineProps({
	modelValue: { type: Boolean, default: false },
	posProfile: { type: String, default: "" },
	currency: { type: String, default: "IDR" },
	offline: { type: Boolean, default: false },
	/** Bumped by the parent after a treasury event, to reload while open. */
	reloadKey: { type: Number, default: 0 },
});

const emit = defineEmits(["update:modelValue", "open", "changed", "terbit"]);

const show = computed({
	get: () => props.modelValue,
	set: (value) => emit("update:modelValue", value),
});

const { showSuccess, showWarning } = useToast();
const { busy, daftarMenunggu, batalkan, terbitkanUlang, kirimUlang, batalHarga } = useCekBayar();
// Big enough for a finger on a phone; the desktop keeps the usual size.
const TOMBOL = "min-h-[44px] sm:min-h-0";

const rows = ref([]);
const loading = ref(false);
const konfirmasi = ref("");
const aktif = ref("");
const now = ref(Date.now());

const formatCurrency = formatRupiah;
const label = (k) => KEADAAN[k]?.label || k;
const badge = (k) => KEADAAN[k]?.badge || "bg-gray-100 text-gray-700";
const menungguKepala = (r) => (r.cek || []).some((c) => c.menunggu_kepala);
const alasan = (r) =>
	r.gagal_terbit || (r.cek || []).find((c) => c.keadaan === keadaanOf(r) && c.alasan)?.alasan || "";

const terkunci = (r) => gantiTerkunci(r, formatCurrency);
const uangKembali = (r) => kembalikanUangText(r, formatCurrency);

watch(show, (open) => open && load());
watch(
	() => props.reloadKey,
	() => show.value && load()
);

async function load() {
	if (props.offline) return;
	loading.value = true;
	konfirmasi.value = "";
	now.value = Date.now();
	try {
		const data = await daftarMenunggu(props.posProfile);
		if (data) {
			rows.value = data.rows || [];
			emit("changed", data);
		}
	} finally {
		loading.value = false;
	}
}

async function batal(r) {
	const batalkanBaris = tahanHarga(r) ? batalHarga : batalkan;
	const result = await batalkanBaris(r.name, doctypeOf(r));
	if (!result) return;
	showWarning(result.message || __("Transaksi {0} dibatalkan.", [invoiceNames(r).join(" + ")]));
	// A Kepala Toko's Sales Order is not deleted: it is back on the unpaid list
	if (result.belum_dibayar) draftSoChanged();
	await load();
}

async function kirim(r) {
	aktif.value = r.name;
	const result = await kirimUlang(r.name, doctypeOf(r));
	aktif.value = "";
	if (!result) return load();
	const transaksi = result.transaction;
	if (result.invoice_submitted) {
		// No approval needed any more (or just given): issued, show it for printing.
		emit("terbit", transaksi);
		emit("open", { ...transaksi, disetujui: true }, { ganti: false });
		return;
	}
	if (result.status === "Approved" && transaksi?.status === "menunggu_cek") {
		emit("open", transaksi, { ganti: false });
		return;
	}
	showSuccess(__("Dikirim ulang ke {0}.", [result.pending_role || r.persetujuan?.role]));
	await load();
}

async function terbitUlang(r) {
	aktif.value = r.name;
	const result = await terbitkanUlang(r.name, doctypeOf(r));
	aktif.value = "";
	if (!result) return;
	if (result.status === "terbit") {
		showSuccess(__("{0} {1} terbit.", [__(JENIS[jenisOf(r)].dokumen), result.name]));
		emit("terbit", result);
	} else {
		showWarning(result.message || __("Transaksi belum bisa terbit."));
	}
	await load();
}

defineExpose({ load });
</script>
