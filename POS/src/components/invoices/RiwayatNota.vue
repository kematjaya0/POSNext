<template>
	<div ref="akar" class="riwayat-nota" data-test="riwayat-nota">
		<!-- Kartu status: sekaligus penyaring -->
		<div v-if="!orderOnly" class="rn-status">
			<button
				v-for="k in KARTU"
				:key="k.id"
				type="button"
				:class="['rn-kartu', k.id]"
				:data-test="`kartu-${k.id}`"
				:aria-pressed="filter === k.id"
				:disabled="offline"
				@click="pilihFilter(k.id)"
			>
				<Ikon :nama="k.ikon" />
				<b>{{ offline ? "–" : data.hitung[k.id] }}</b>
				<span>{{ __(k.label) }}</span>
			</button>
		</div>
		<p v-if="offline" class="rn-info" data-test="offline">
			{{
				orderOnly
					? __("Sedang offline. Daftar di bawah dari simpanan perangkat.")
					: __(
							"Sedang offline: tanda treasury butuh internet, jadi kartu status tidak bisa dipakai. Daftar di bawah dari simpanan perangkat."
						)
			}}
		</p>

		<div class="rn-cari-baris">
			<label class="rn-cari">
				<Ikon nama="cari" />
				<input
					v-model="search"
					type="search"
					data-test="cari"
					:placeholder="__('Cari nama pelanggan, nomor nota, atau barang')"
					:aria-label="__('Cari nota')"
					@input="onCari"
				/>
			</label>
			<button
				type="button"
				class="rn-btn"
				data-test="saring"
				:aria-expanded="saring"
				:aria-label="jumlahSaringan ? __('Saring, {0} saringan aktif', [jumlahSaringan]) : __('Saring')"
				@click="saring = !saring"
			>
				<Ikon nama="saring" />
				{{ __("Saring") }}
				<span v-if="jumlahSaringan" class="rn-angka" data-test="jumlah-saringan">{{ jumlahSaringan }}</span>
			</button>
		</div>
		<div v-if="saring" class="rn-saring" data-test="rentang">
			<label>
				{{ __("Cara bayar") }}
				<select
					v-model="cara"
					data-test="cara-bayar"
					:disabled="offline"
					:aria-describedby="offline ? 'rn-cara-offline' : undefined"
					@change="dariAwal"
				>
					<option value="">{{ __("Semua") }}</option>
					<option v-for="c in CARA_BAYAR" :key="c" :value="c">{{ __(c) }}</option>
				</select>
			</label>
			<label>
				{{ __("Dari tanggal") }}
				<input v-model="dari" type="date" data-test="dari" @change="dariAwal" />
			</label>
			<label>
				{{ __("Sampai tanggal") }}
				<input v-model="sampai" type="date" data-test="sampai" @change="dariAwal" />
			</label>
			<button v-if="jumlahSaringan" type="button" class="rn-btn" data-test="hapus-saringan" @click="hapusSaringan">
				{{ __("Hapus saringan") }}
			</button>
			<p v-if="offline" id="rn-cara-offline" class="rn-catatan">
				{{ __("Saat offline, cara bayar tidak bisa dipilih.") }}
			</p>
		</div>

		<div v-if="gagal" class="rn-kosong" data-test="gagal">
			<p>{{ gagal }}</p>
			<button type="button" class="rn-btn" @click="muat">{{ __("Coba lagi") }}</button>
		</div>
		<div v-else-if="loading && !baris.length" class="rn-kosong" data-test="memuat">
			{{ __("Sedang memuat nota...") }}
		</div>
		<div v-else-if="!baris.length" class="rn-kosong" data-test="kosong">
			<template v-if="search.trim() || jumlahSaringan">
				<p>{{ __("Tidak ada nota yang cocok dengan pencarian atau saringan.") }}</p>
				<button type="button" class="rn-btn" data-test="kosong-hapus" @click="hapusSaringan">
					{{ __("Hapus saringan") }}
				</button>
			</template>
			<p v-else-if="filter !== 'semua' && !offline">{{ __("Tidak ada nota di kartu ini.") }}</p>
			<p v-else>{{ __("Belum ada nota.") }}</p>
		</div>

		<div
			v-for="b in baris"
			:key="b.key"
			:class="['rn-row', b.jenis]"
			:data-test="`baris-${b.jenis}`"
		>
			<div class="rn-tanda">
				<span class="rn-pill">
					<Ikon :nama="b.ikon" />
					{{ __(b.label) }}
				</span>
			</div>
			<div class="rn-info-nota">
				<div class="rn-nama">{{ b.pelanggan }}</div>
				<div class="rn-sub">
					<span class="rn-nomor">{{ b.names.join(" + ") }}</span>
					<template v-if="b.waktu"> · {{ b.waktu }}</template>
					<template v-if="b.cara"> · {{ b.cara }}</template>
				</div>
				<div v-for="(teks, i) in b.alasan" :key="i" class="rn-alasan">{{ teks }}</div>
			</div>
			<div class="rn-nominal">{{ formatRupiah(b.total) }}</div>

			<div v-if="konfirmasi === b.key" class="rn-konfirmasi" data-test="konfirmasi-batal">
				<p>{{ batalText(b.row) }}</p>
				<p v-if="batalDiterimaText(b.row, formatRupiah)" class="rn-tebal">
					{{ batalDiterimaText(b.row, formatRupiah) }}
				</p>
				<div class="rn-aksi">
					<button type="button" class="rn-btn" @click="konfirmasi = ''">{{ __("Tidak") }}</button>
					<button
						type="button"
						class="rn-btn bahaya"
						data-test="ya-batalkan"
						:disabled="offline || busy === 'batal'"
						@click="batal(b)"
					>
						{{ __("Ya, batalkan") }}
					</button>
				</div>
			</div>

			<div v-else class="rn-aksi">
				<template v-if="b.jenis === 'ditolak' && !b.gagalTerbit && !b.harga">
					<button
						type="button"
						class="rn-btn utama"
						data-test="ganti"
						:disabled="offline || Boolean(b.terkunci)"
						@click="emit('buka-cek', b.row, { ganti: true })"
					>
						{{ __("Ganti pembayaran") }}
					</button>
					<button
						v-if="b.terkunci"
						type="button"
						class="rn-btn"
						data-test="lihat"
						@click="emit('buka-cek', b.row, { ganti: false })"
					>
						{{ __("Lihat") }}
					</button>
				</template>
				<button
					v-if="b.gagalTerbit"
					type="button"
					class="rn-btn utama"
					data-test="terbit-ulang"
					:disabled="offline || busy === 'terbit'"
					@click="terbitUlang(b)"
				>
					{{ __("Terbitkan ulang") }}
				</button>
				<button
					v-if="b.jenis === 'ditolak' && !b.harga"
					type="button"
					class="rn-btn"
					data-test="batalkan"
					:disabled="offline"
					@click="konfirmasi = b.key"
				>
					{{ __("Batalkan") }}
				</button>
				<button
					v-if="b.jenis === 'menunggu' || b.harga"
					type="button"
					class="rn-btn"
					data-test="lihat"
					@click="emit('buka-cek', b.row, { ganti: false })"
				>
					{{ __("Lihat") }}
				</button>

				<template v-if="['cetak', 'selesai', 'batal'].includes(b.jenis)">
					<button
						v-if="b.jenis !== 'batal'"
						type="button"
						:class="['rn-btn', { utama: b.jenis === 'cetak' }]"
						data-test="cetak"
						@click="emit('print-rows', b.cetak)"
					>
						<Ikon nama="cetak" />
						{{ teksCetak(b) }}
					</button>
					<button type="button" class="rn-btn" data-test="lihat" @click="lihat(b)">
						{{ __("Lihat") }}
					</button>
					<button
						v-if="b.bisaBatal"
						type="button"
						class="rn-btn"
						data-test="batalkan-nota"
						:disabled="offline"
						@click="openBatalNota(b.bisaBatal)"
					>
						{{ __("Batalkan Nota") }}
					</button>
					<button
						v-if="b.faktur"
						type="button"
						class="rn-btn"
						data-test="minta-faktur"
						:disabled="offline || fakturLoading === b.faktur.name"
						@click="requestFaktur(b.faktur)"
					>
						{{ __("Minta Faktur Pajak") }}
					</button>
				</template>
			</div>

			<div v-if="pilihLihat === b.key && konfirmasi !== b.key" class="rn-pilih" data-test="pilih-nota">
				<span>{{ __("Nota mana yang mau dilihat?") }}</span>
				<button v-for="n in b.names" :key="n" type="button" class="rn-btn" @click="emit('view-invoice', n)">
					{{ n }}
				</button>
			</div>
			<p v-if="b.jenis === 'ditolak' && !b.gagalTerbit && b.terkunci" class="rn-catatan">
				{{ b.terkunci }}
			</p>
		</div>

		<nav
			v-if="jumlahHalaman > 1 && !gagal && (offline || !['ditolak', 'menunggu'].includes(filter))"
			class="rn-halaman"
			data-test="halaman"
			:aria-label="__('Halaman daftar nota')"
		>
			<button
				type="button"
				class="rn-btn"
				data-test="sebelumnya"
				:disabled="loading || halamanTampil <= 1"
				@click="keHalaman(halamanTampil - 1)"
			>
				{{ __("Sebelumnya") }}
			</button>
			<span aria-live="polite">{{ __("Halaman {0} dari {1}", [halamanTampil, jumlahHalaman]) }}</span>
			<button
				type="button"
				class="rn-btn"
				data-test="berikutnya"
				:disabled="loading || halamanTampil >= jumlahHalaman"
				@click="keHalaman(halamanTampil + 1)"
			>
				{{ __("Berikutnya") }}
			</button>
		</nav>

		<BatalNotaDialog v-model="showBatalNota" :invoice="batalNotaInvoice" @changed="muatUlang" />
	</div>
</template>

<script setup>
/**
 * Cashier's Sales Invoice history (nextend.riwayat_nota): sales treasury rejected or still
 * checks (first page), then everything issued, newest first, a page at a time. Accepted
 * transfers not printed yet keep their place, marked. PT + CV is one row.
 */
import BatalNotaDialog from "@/components/sale/BatalNotaDialog.vue";
import { useCekBayar } from "@/composables/useCekBayar";
import { useFormatters } from "@/composables/useFormatters";
import { useRiwayatAksi } from "@/composables/useRiwayatAksi";
import { useToast } from "@/composables/useToast";
import { formatRupiah } from "@/utils/angkaId";
import {
	batalDiterimaText,
	batalText,
	doctypeOf,
	gantiTerkunci,
	invoiceNames,
	KEADAAN,
	lamaMenunggu,
	sejakPaling,
	tahanHarga,
	transferTutup,
} from "@/utils/cekBayar";
import { teksAlasanBatal, teksPenyetujuBatal } from "@/utils/riwayatBatal";
import { call } from "frappe-ui";
import { computed, h, nextTick, onMounted, ref, watch } from "vue";

const props = defineProps({
	posProfile: { type: String, default: "" },
	posOpeningShift: { type: String, default: "" },
	// SPG / Kepala Toko: no treasury marks, no cancelling.
	orderOnly: { type: Boolean, default: false },
	offline: { type: Boolean, default: false },
	// Offline cache of the profile's invoices.
	historyInvoices: { type: Array, default: () => [] },
	// Rises when a nota is printed or cancelled; menungguKey changes when treasury decides.
	refreshToken: { type: Number, default: 0 },
	menungguKey: { type: String, default: "" },
});
const emit = defineEmits(["view-invoice", "print-rows", "buka-cek", "cek-changed"]);

const IKON = {
	ditolak: "M12 3a9 9 0 100 18 9 9 0 000-18zM15 9l-6 6M9 9l6 6",
	menunggu: "M12 3a9 9 0 100 18 9 9 0 000-18zM12 7v5l3 2",
	cetak: "M7 8V3h10v5M7 17H4v-7a2 2 0 012-2h12a2 2 0 012 2v7h-3M7 14h10v7H7z",
	nota: "M14 3H6v18h12V7zM14 3v4h4M9 12h6M9 16h6",
	selesai: "M20 6L9 17l-5-5",
	cari: "M11 4a7 7 0 100 14 7 7 0 000-14zM20 20l-4-4",
	saring: "M4 5h16l-6 7v6l-4 2v-8z",
};
const Ikon = (p) =>
	h("svg", { viewBox: "0 0 24 24", "aria-hidden": "true", class: "rn-ikon" }, [h("path", { d: IKON[p.nama] })]);
Ikon.props = ["nama"];

const KARTU = [
	{ id: "ditolak", label: "Ditolak treasury", ikon: "ditolak" },
	{ id: "menunggu", label: "Menunggu", ikon: "menunggu" },
	{ id: "cetak", label: "Siap dicetak", ikon: "cetak" },
	{ id: "semua", label: "Semua nota", ikon: "nota" },
];

const { showSuccess, showWarning } = useToast();
const { formatDate } = useFormatters();
const { busy, batalkan, terbitkanUlang } = useCekBayar();
const {
	fakturLoading,
	loadPkpCompanies,
	canRequestFaktur,
	requestFaktur,
	showBatalNota,
	batalNotaInvoice,
	canCancelNota,
	openBatalNota,
	loadPermohonanBatal,
	statusBatal,
	ketBatal,
	loadKeteranganBatal,
} = useRiwayatAksi({
	get hanyaLihat() {
		return props.orderOnly;
	},
	get posOpeningShift() {
		return props.posOpeningShift;
	},
});

const CARA_BAYAR = ["Tunai", "Transfer", "Lainnya"];
const PER_HALAMAN = 20;
const kosong = () => ({
	hitung: { ditolak: 0, menunggu: 0, cetak: 0, semua: 0 },
	tertahan: [],
	riwayat: [],
	total: 0,
});

const data = ref(kosong());
const filter = ref("semua");
const search = ref("");
const saring = ref(false);
const dari = ref("");
const sampai = ref("");
const cara = ref("");
const halaman = ref(1);
const akar = ref(null);
const loading = ref(false);
const gagal = ref("");
const konfirmasi = ref("");
const pilihLihat = ref("");
const now = ref(Date.now());
let urutan = 0;

const halamanDari = (total) => Math.max(1, Math.ceil(total / PER_HALAMAN));

async function muat() {
	if (props.offline || !props.posProfile) return;
	const nomor = ++urutan;
	loading.value = true;
	gagal.value = "";
	try {
		const hasil = await call("nextend.riwayat_nota.daftar", {
			pos_profile: props.posProfile,
			search: search.value.trim() || null,
			from_date: dari.value || null,
			to_date: sampai.value || null,
			cara_bayar: cara.value || null,
			// The other cards only show held rows, which come with any page.
			kartu: filter.value === "cetak" ? "cetak" : "semua",
			limit: PER_HALAMAN,
			offset: (halaman.value - 1) * PER_HALAMAN,
		});
		if (nomor !== urutan || !hasil?.hitung) return;
		// The page emptied (printed or cancelled): step back to the last one there is.
		if (halaman.value > halamanDari(hasil.total)) {
			halaman.value = halamanDari(hasil.total);
			return muat();
		}
		data.value = hasil;
		now.value = Date.now();
		const nota = hasil.riwayat.flatMap((r) => r.invoices);
		loadPkpCompanies(nota);
		loadKeteranganBatal(nota);
	} catch (error) {
		if (nomor === urutan) {
			gagal.value = error?.messages?.[0] || __("Daftar nota tidak bisa dimuat. Periksa internet, lalu coba lagi.");
		}
	} finally {
		if (nomor === urutan) loading.value = false;
	}
}

// Another card, search or filter starts again from the first page.
function dariAwal() {
	halaman.value = 1;
	return muat();
}

async function keHalaman(nomor) {
	halaman.value = nomor;
	konfirmasi.value = "";
	await muat();
	await nextTick();
	akar.value?.scrollIntoView?.({ block: "start" });
}

function muatUlang() {
	konfirmasi.value = "";
	loadPermohonanBatal();
	return muat();
}

let timer;
function onCari() {
	clearTimeout(timer);
	timer = setTimeout(dariAwal, 300);
}

function hapusSaringan() {
	clearTimeout(timer);
	search.value = "";
	dari.value = "";
	sampai.value = "";
	cara.value = "";
	dariAwal();
}

function pilihFilter(id) {
	filter.value = filter.value === id ? "semua" : id;
	dariAwal();
}

onMounted(() => {
	muat();
	loadPermohonanBatal();
});
watch(() => [props.refreshToken, props.menungguKey], muatUlang);
// The device cache has pages of its own: both start from the first.
watch(
	() => props.offline,
	(mati) => {
		halaman.value = 1;
		if (!mati) muatUlang();
	}
);
defineExpose({ muatUlang });

// "14.10" for today, "27/12/26 14.10" before that.
function waktuTeks(tanggal, jam) {
	const hariIni = new Date().toLocaleDateString("sv-SE");
	const teks = String(jam || "")
		.split(":")
		.slice(0, 2)
		.map((n) => n.padStart(2, "0"))
		.join(".");
	return tanggal === hariIni ? teks : [formatDate(tanggal), teks].filter(Boolean).join(" ");
}

function barisTertahan(r) {
	const gagalTerbit = r.keadaan === "gagal_terbit";
	const harga = tahanHarga(r);
	const ditolak = r.keadaan === "ditolak" || r.keadaan === "harga_ditolak" || gagalTerbit;
	const sejak = sejakPaling(r);
	const alasan = [];
	if (harga) {
		alasan.push(...transferTutup(r));
	} else if (ditolak) {
		const teks = r.gagal_terbit || (r.cek || []).find((c) => c.keadaan === "ditolak" && c.alasan)?.alasan;
		if (teks) alasan.push(__("Alasan: {0}", [teks]));
	} else if ((r.cek || []).some((c) => c.menunggu_kepala)) {
		alasan.push(__("Menunggu persetujuan Kepala Toko"));
	} else if (sejak) {
		alasan.push(__("Sudah menunggu {0}", [lamaMenunggu(sejak, now.value)]));
	}
	const [tanggal, jam] = String(sejak || "").split(" ");
	return {
		key: `tahan:${r.name}`,
		row: r,
		jenis: ditolak ? "ditolak" : "menunggu",
		label: harga
			? KEADAAN[r.keadaan].label
			: gagalTerbit
				? "Gagal terbit"
				: ditolak
					? "Ditolak treasury"
					: "Menunggu treasury",
		harga,
		ikon: ditolak ? "ditolak" : "menunggu",
		gagalTerbit,
		terkunci: ditolak && !gagalTerbit && !harga ? gantiTerkunci(r, formatRupiah) : null,
		pelanggan: r.customer_name || r.name,
		names: invoiceNames(r),
		waktu: tanggal ? waktuTeks(tanggal, jam) : "",
		total: r.grand_total,
		alasan,
	};
}

function barisNota(r) {
	const siap = r.siap_cetak;
	const hidup = r.invoices.filter((i) => i.docstatus !== 2);
	const batal = !hidup.length;
	const alasan = [];
	if (batal) {
		const ket = r.names.map((n) => ketBatal.value[n]).find(Boolean);
		if (ket) {
			alasan.push(teksAlasanBatal(ket), teksPenyetujuBatal(ket));
			alasan.push(...r.names.map((n) => ketBatal.value[n]?.uang).filter(Boolean));
		} else {
			alasan.push(__("Nota ini sudah dibatalkan."));
		}
	} else {
		const sisa = hidup.reduce((s, i) => s + (Number(i.outstanding_amount) || 0), 0);
		if (sisa > 0) alasan.push(__("Belum lunas {0}", [formatRupiah(sisa)]));
		if (hidup.some((i) => i.status === "Credit Note Issued")) alasan.push(__("Sudah diretur"));
		const status = r.invoices.map(statusBatal).find(Boolean);
		if (status) alasan.push(status);
	}
	const jenis = batal ? "batal" : siap ? "cetak" : "selesai";
	return {
		key: `nota:${r.names[0]}`,
		row: r,
		jenis,
		label: batal ? "Dibatalkan" : siap ? "Siap dicetak" : "Selesai",
		ikon: batal ? "ditolak" : siap ? "cetak" : "selesai",
		pelanggan: r.customer_name,
		names: r.names,
		cetak: hidup.map((i) => i.name),
		waktu: r.dibuat
			? __("Dibuat {0}, terbit {1}", [r.dibuat, r.terbit])
			: waktuTeks(r.posting_date, r.posting_time),
		cara: r.cara_bayar
			? r.cara_bayar
					.split(", ")
					.map((m) => __(m))
					.join(", ")
			: "",
		total: r.grand_total,
		alasan,
		// The server cancels the whole sale: one button per row.
		bisaBatal: batal ? null : hidup.find(canCancelNota),
		faktur: batal ? null : hidup.find(canRequestFaktur),
	};
}

// Offline: the cached invoices, one row each, filtered on the device.
const barisOffline = computed(() => {
	const kata = search.value.trim().toLowerCase();
	return props.historyInvoices
		.filter((i) => !i.is_return)
		.filter((i) => !kata || [i.name, i.customer_name, i.customer].some((v) => v?.toLowerCase().includes(kata)))
		.filter((i) => (!dari.value || i.posting_date >= dari.value) && (!sampai.value || i.posting_date <= sampai.value))
		.map((i) => {
			const row = barisNota({
				names: [i.name],
				invoices: [{ ...i, docstatus: i.docstatus ?? 1 }],
				customer_name: i.customer_name || i.customer,
				posting_date: i.posting_date,
				posting_time: i.posting_time,
				grand_total: i.grand_total,
			});
			return { ...row, bisaBatal: null, faktur: null };
		});
});

// The date range is one filter; the payment method is not applied offline.
const jumlahSaringan = computed(
	() => Number(Boolean(dari.value || sampai.value)) + Number(Boolean(cara.value && !props.offline))
);
const jumlahHalaman = computed(() => halamanDari(props.offline ? barisOffline.value.length : data.value.total));
const halamanTampil = computed(() => Math.min(halaman.value, jumlahHalaman.value));

const baris = computed(() => {
	if (props.offline) {
		const awal = (halamanTampil.value - 1) * PER_HALAMAN;
		return barisOffline.value.slice(awal, awal + PER_HALAMAN);
	}
	const riwayat = data.value.riwayat.map(barisNota);
	if (filter.value === "cetak") return riwayat.filter((b) => b.jenis === "cetak");
	const tertahan = data.value.tertahan.map(barisTertahan);
	if (filter.value !== "semua") return tertahan.filter((b) => b.jenis === filter.value);
	return halaman.value === 1 ? [...tertahan, ...riwayat] : riwayat;
});

function teksCetak(b) {
	if (b.jenis !== "cetak") return __("Cetak ulang");
	return b.cetak.length > 1 ? __("Cetak {0} nota", [b.cetak.length]) : __("Cetak nota");
}

function lihat(b) {
	if (b.names.length === 1) emit("view-invoice", b.names[0]);
	else pilihLihat.value = pilihLihat.value === b.key ? "" : b.key;
}

async function batal(b) {
	const result = await batalkan(b.row.name, doctypeOf(b.row));
	if (!result) return;
	showWarning(result.message || __("Transaksi {0} dibatalkan.", [b.names.join(" + ")]));
	emit("cek-changed", result);
	await muatUlang();
}

async function terbitUlang(b) {
	const result = await terbitkanUlang(b.row.name, doctypeOf(b.row));
	if (!result) return;
	if (result.status === "terbit") showSuccess(__("Nota {0} terbit.", [b.names.join(" + ")]));
	else showWarning(result.message || __("Transaksi belum bisa terbit."));
	emit("cek-changed", result);
	await muatUlang();
}
</script>

<style>
/* Desktop uses the frappe-ui blue; the phone uses the POS orange. */
.riwayat-nota {
	--rn-brand: #1d5fd1;
	--rn-ink: #1f2937;
	--rn-mut: #5b6675;
	--rn-line: #e2e6ec;
	--rn-red: #b42318;
	--rn-redbg: #fdecea;
	--rn-amb: #8a5300;
	--rn-ambbg: #fff3d6;
	--rn-grn: #17693a;
	--rn-grnbg: #e4f5ea;
	color: var(--rn-ink);
	text-align: start;
	background: #fff;
}
body.pos-mobile-ui .riwayat-nota {
	--rn-brand: #b83a23;
}
.riwayat-nota .rn-ikon {
	width: 20px;
	height: 20px;
	flex: none;
	fill: none;
	stroke: currentColor;
	stroke-width: 2;
	stroke-linecap: round;
	stroke-linejoin: round;
}
.riwayat-nota .rn-status {
	display: grid;
	grid-template-columns: repeat(4, minmax(0, 1fr));
	gap: 10px;
	padding: 16px 20px;
}
.riwayat-nota .rn-kartu {
	display: flex;
	align-items: center;
	gap: 10px;
	min-height: 72px;
	padding: 12px 14px;
	border: 2px solid transparent;
	border-radius: 12px;
	background: #f1f4f8;
	text-align: left;
}
.riwayat-nota .rn-kartu b {
	font-size: 28px;
	line-height: 1;
}
.riwayat-nota .rn-kartu span {
	font-size: 14px;
	font-weight: 600;
	line-height: 1.25;
}
.riwayat-nota .rn-kartu.ditolak {
	background: var(--rn-redbg);
	color: var(--rn-red);
}
.riwayat-nota .rn-kartu.menunggu {
	background: var(--rn-ambbg);
	color: var(--rn-amb);
}
.riwayat-nota .rn-kartu.cetak {
	background: var(--rn-grnbg);
	color: var(--rn-grn);
}
.riwayat-nota .rn-kartu[aria-pressed="true"] {
	border-color: currentColor;
}
.riwayat-nota button:focus-visible {
	outline: 3px solid #7fb0ff;
	outline-offset: 2px;
}
.riwayat-nota button:disabled {
	cursor: not-allowed;
	opacity: 0.55;
}
.riwayat-nota .rn-info {
	margin: 0 20px 12px;
	padding: 10px 12px;
	border-radius: 9px;
	background: var(--rn-ambbg);
	color: var(--rn-amb);
	font-size: 14px;
	font-weight: 600;
}
.riwayat-nota .rn-cari-baris {
	display: flex;
	gap: 8px;
	margin: 0 20px 12px;
}
.riwayat-nota .rn-status + .rn-cari-baris {
	margin-top: 0;
}
.riwayat-nota > .rn-cari-baris:first-child {
	padding-top: 16px;
}
.riwayat-nota .rn-cari {
	display: flex;
	flex: 1;
	min-width: 0;
	align-items: center;
	gap: 8px;
	padding: 0 12px;
	border: 1px solid #c5ccd6;
	border-radius: 9px;
}
.riwayat-nota .rn-cari:focus-within {
	border-color: var(--rn-brand);
}
.riwayat-nota .rn-cari input {
	flex: 1;
	min-width: 0;
	min-height: 44px;
	padding: 0;
	border: 0;
	background: none;
	box-shadow: none;
	outline: 0;
	font-size: 16px;
}
.riwayat-nota .rn-saring {
	display: flex;
	flex-wrap: wrap;
	align-items: flex-end;
	gap: 8px;
	margin: 0 20px 12px;
	font-size: 14px;
	font-weight: 600;
}
.riwayat-nota .rn-saring input,
.riwayat-nota .rn-saring select {
	display: block;
	min-height: 44px;
	border: 1px solid #c5ccd6;
	border-radius: 9px;
}
.riwayat-nota .rn-saring select {
	min-width: 140px;
}
.riwayat-nota .rn-saring select:disabled {
	cursor: not-allowed;
	opacity: 0.55;
}
.riwayat-nota .rn-saring .rn-catatan {
	width: 100%;
}
.riwayat-nota .rn-angka {
	min-width: 20px;
	padding: 0 6px;
	border-radius: 99px;
	background: var(--rn-brand);
	color: #fff;
	font-size: 12px;
	line-height: 20px;
}
.riwayat-nota .rn-btn {
	display: inline-flex;
	min-height: 44px;
	align-items: center;
	justify-content: center;
	gap: 7px;
	padding: 0 14px;
	border: 1px solid #c5ccd6;
	border-radius: 9px;
	background: #fff;
	font-size: 14px;
	font-weight: 600;
	white-space: nowrap;
}
.riwayat-nota .rn-btn.utama {
	border-color: var(--rn-brand);
	background: var(--rn-brand);
	color: #fff;
}
.riwayat-nota .rn-btn.bahaya {
	border-color: var(--rn-red);
	background: var(--rn-red);
	color: #fff;
}
.riwayat-nota .rn-row {
	display: grid;
	grid-template-columns: 190px minmax(0, 1fr) 130px 300px;
	gap: 6px 14px;
	align-items: center;
	padding: 14px 20px;
	border-top: 1px solid var(--rn-line);
}
.riwayat-nota .rn-pill {
	display: inline-flex;
	align-items: center;
	gap: 7px;
	padding: 5px 11px 5px 8px;
	border-radius: 99px;
	background: #eef1f5;
	color: #465262;
	font-size: 14px;
	font-weight: 700;
}
.riwayat-nota .rn-pill .rn-ikon {
	width: 17px;
	height: 17px;
}
.riwayat-nota .ditolak .rn-pill {
	background: var(--rn-redbg);
	color: var(--rn-red);
}
.riwayat-nota .menunggu .rn-pill {
	background: var(--rn-ambbg);
	color: var(--rn-amb);
}
.riwayat-nota .cetak .rn-pill {
	background: var(--rn-grnbg);
	color: var(--rn-grn);
}
.riwayat-nota .batal .rn-pill {
	text-decoration: line-through;
}
.riwayat-nota .rn-info-nota {
	min-width: 0;
}
.riwayat-nota .rn-nama {
	font-weight: 700;
	overflow-wrap: anywhere;
}
.riwayat-nota .rn-sub {
	color: var(--rn-mut);
	font-size: 14px;
	overflow-wrap: anywhere;
}
.riwayat-nota .rn-nomor {
	font-variant-numeric: tabular-nums;
}
.riwayat-nota .rn-alasan {
	font-size: 14px;
	font-weight: 600;
}
.riwayat-nota .ditolak .rn-alasan {
	color: var(--rn-red);
}
.riwayat-nota .menunggu .rn-alasan {
	color: var(--rn-amb);
}
.riwayat-nota .rn-nominal {
	text-align: right;
	font-weight: 700;
	font-variant-numeric: tabular-nums;
	white-space: nowrap;
}
.riwayat-nota .rn-aksi {
	display: flex;
	flex-wrap: wrap;
	justify-content: flex-end;
	gap: 8px;
}
.riwayat-nota .rn-konfirmasi,
.riwayat-nota .rn-pilih,
.riwayat-nota .rn-catatan {
	grid-column: 1 / -1;
}
.riwayat-nota .rn-konfirmasi {
	display: flex;
	flex-direction: column;
	gap: 8px;
	padding: 12px;
	border-radius: 9px;
	background: var(--rn-redbg);
	color: var(--rn-red);
	font-size: 14px;
}
.riwayat-nota .rn-tebal {
	font-weight: 700;
}
.riwayat-nota .rn-pilih {
	display: flex;
	flex-wrap: wrap;
	align-items: center;
	justify-content: flex-end;
	gap: 8px;
	font-size: 14px;
}
.riwayat-nota .rn-catatan {
	color: var(--rn-amb);
	font-size: 14px;
}
.riwayat-nota .rn-kosong {
	display: flex;
	flex-direction: column;
	align-items: center;
	gap: 10px;
	padding: 36px 20px;
	border-top: 1px solid var(--rn-line);
	color: var(--rn-mut);
	text-align: center;
}
.riwayat-nota .rn-halaman {
	display: flex;
	align-items: center;
	justify-content: center;
	gap: 12px;
	padding: 14px 20px;
	border-top: 1px solid var(--rn-line);
	font-size: 14px;
	font-weight: 600;
	font-variant-numeric: tabular-nums;
}
@media (max-width: 1023px) {
	.riwayat-nota .rn-row {
		grid-template-columns: minmax(0, 1fr) auto;
	}
	.riwayat-nota .rn-info-nota,
	.riwayat-nota .rn-row > .rn-aksi {
		grid-column: 1 / -1;
	}
	.riwayat-nota .rn-info-nota {
		order: 3;
	}
	.riwayat-nota .rn-row > .rn-aksi,
	.riwayat-nota .rn-konfirmasi {
		order: 4;
	}
	.riwayat-nota .rn-pilih,
	.riwayat-nota .rn-catatan {
		order: 5;
	}
}
@media (max-width: 639px) {
	.riwayat-nota {
		--rn-brand: #b83a23;
	}
	.riwayat-nota .rn-status {
		grid-template-columns: repeat(3, minmax(0, 1fr));
		gap: 8px;
		padding: 12px;
	}
	.riwayat-nota .rn-kartu {
		flex-direction: column;
		align-items: flex-start;
		gap: 4px;
		padding: 10px;
	}
	.riwayat-nota .rn-kartu .rn-ikon,
	.riwayat-nota .rn-kartu.semua {
		display: none;
	}
	.riwayat-nota .rn-info,
	.riwayat-nota .rn-cari-baris,
	.riwayat-nota .rn-saring {
		margin-inline: 12px;
	}
	.riwayat-nota .rn-row {
		padding: 14px 12px;
	}
	.riwayat-nota .rn-saring label {
		flex: 1 1 140px;
	}
	.riwayat-nota .rn-saring input,
	.riwayat-nota .rn-saring select {
		width: 100%;
	}
	/* "Halaman x dari y" gets its own line above the two buttons. */
	.riwayat-nota .rn-halaman {
		flex-wrap: wrap;
		gap: 8px;
		padding: 12px;
	}
	.riwayat-nota .rn-halaman > span {
		order: -1;
		width: 100%;
		text-align: center;
	}
	.riwayat-nota .rn-halaman > .rn-btn {
		flex: 1;
	}
	.riwayat-nota .rn-row > .rn-aksi > .rn-btn {
		flex: 1;
	}
}
</style>
