<template>
	<div class="flex flex-col gap-5" data-test="step-kirim">
		<TutupBlokir :menunggu="menunggu" @buka="emit('buka-menunggu')" />

		<section class="flex flex-col gap-3.5 rounded-2xl bg-[#1F2933] px-6 py-[22px] text-white">
			<div class="flex flex-wrap items-baseline justify-between gap-2">
				<h2 class="m-0 text-xl font-bold">{{ __("Saldo akhir per metode bayar") }}</h2>
				<p class="m-0 text-sm text-[#C9CED4]">{{ __("Gabungan semua perusahaan, yang diserahkan dan dicatat") }}</p>
			</div>
			<div class="grid grid-cols-[repeat(auto-fit,minmax(220px,1fr))] gap-3">
				<div v-for="r in saldo" :key="r.mode_of_payment" class="rounded-xl bg-[#2B3640] p-4">
					<p class="m-0 text-[13px] text-[#C9CED4]">{{ r.is_cash ? __("Tunai di laci") : r.mode_of_payment }}</p>
					<p class="m-0 mt-1 text-[26px] font-extrabold tabular-nums">{{ formatRupiah(r.counted) }}</p>
					<template v-if="r.is_cash">
						<p v-if="!sembunyi" class="m-0 mt-1 text-[13px]" :class="sama(r.difference, 0) ? 'text-[#75E0A7]' : 'text-[#FDA29B]'">
							{{ sama(r.difference, 0) ? __("Seharusnya {0} · pas", [tulisRupiah(r.expected)]) : __("Seharusnya {0} · {1}", [tulisRupiah(r.expected), r.difference < 0 ? __("kurang {0}", [tulisRupiah(-r.difference)]) : __("lebih {0}", [tulisRupiah(r.difference)])]) }}
						</p>
						<p class="m-0 mt-0.5 text-[13px] text-[#C9CED4]">{{ __("Kembalian ke pelanggan {0}", [formatRupiah(kembalianTotal)]) }}</p>
					</template>
					<p v-else class="m-0 mt-1 text-[13px] text-[#75E0A7]">{{ __("Diambil dari sistem") }}</p>
				</div>
				<div class="rounded-xl bg-[#DC4C31] p-4">
					<p class="m-0 text-[13px]">{{ __("Total semua metode") }}</p>
					<p class="m-0 mt-1 text-[26px] font-extrabold tabular-nums">{{ formatRupiah(hasil.counted) }}</p>
					<p v-if="!sembunyi" class="m-0 mt-1 text-[13px]">{{ __("Seharusnya {0}", [formatRupiah(hasil.expected)]) }}</p>
				</div>
			</div>
		</section>

		<section class="grid grid-cols-[repeat(auto-fit,minmax(300px,1fr))] gap-5 rounded-2xl border border-[#E6E8EB] bg-white px-4 py-5 md:px-6">
			<div class="flex flex-col gap-1.5">
				<label for="tutup-catatan" class="font-semibold">
					{{ __("Catatan selisih") }}
					<span v-if="hasil.adaSelisih && sembunyi" class="text-[#B42318]" data-test="catatan-wajib">{{ __("(wajib, ada selisih di {0})", [lokasiSelisih.join(", ")]) }}</span>
					<span v-else-if="hasil.adaSelisih" class="text-[#B42318]" data-test="catatan-wajib">{{ __("(wajib, ada selisih {0})", [formatRupiah(hasil.difference)]) }}</span>
					<span v-else-if="sembunyi" class="text-[#5F6B76]">{{ __("(wajib bila ada selisih)") }}</span>
					<span v-else class="text-[#5F6B76]">{{ __("(tidak ada selisih)") }}</span>
				</label>
				<textarea
					id="tutup-catatan"
					:value="catatan"
					rows="3"
					data-test="catatan-selisih"
					class="resize-y rounded-[10px] border border-[#C9CED4] px-3 py-2.5 text-base text-[#1F2933] focus:border-[#DC4C31] focus:ring-0"
					@input="emit('update:catatan', $event.target.value)"
				></textarea>
				<p class="m-0 text-[13px] text-[#5F6B76]">{{ __("Catatan ini ikut tercetak di laporan dan terlihat oleh auditor.") }}</p>
			</div>

			<div class="flex flex-col gap-2.5">
				<p class="m-0 font-semibold">{{ cadangan ? __("Persetujuan finance / administrator") : __("Persetujuan Kepala Toko") }}</p>
				<p v-if="cadangan" class="m-0 text-[13px] text-[#5F6B76]" data-test="info-cadangan">{{ __("Cabang ini tidak punya Kepala Toko/wakil lain yang bisa menyetujui, jadi persetujuan oleh finance atau administrator.") }}</p>

				<div v-if="grant" class="flex items-start gap-3 rounded-xl border-2 border-[#067647] bg-[#E7F6EC] p-3" data-test="sudah-disetujui">
					<FeatherIcon name="check-circle" class="mt-0.5 h-5 w-5 shrink-0 text-[#067647]" />
					<div class="min-w-0 flex-1">
						<p class="m-0 font-semibold text-[#067647]">{{ __("Disetujui {0}", [grant.nama]) }}</p>
						<p v-if="grant.cara === 'hp'" class="m-0 text-[13px] text-[#36414C]">{{ __("Cara: persetujuan dari HP. Tidak ada batas waktu, tetapi transaksi baru membatalkannya.") }}</p>
						<p v-else class="m-0 text-[13px] text-[#36414C]">{{ __("Cara: PIN di kasir ini. Berlaku {0} lagi, kirim sebelum habis.", [sisaTeks]) }}</p>
					</div>
					<button type="button" class="min-h-[44px] rounded-[10px] border border-[#C9CED4] bg-white px-3 text-sm font-semibold" data-test="cabut" @click="cabut">{{ grant.cara === 'hp' ? __("Batalkan") : __("Cabut") }}</button>
				</div>

				<div v-else class="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
					<div class="flex flex-col gap-2 rounded-xl border-2 border-[#DC4C31] p-3">
						<label for="tutup-pin" class="text-sm font-semibold">{{ __("PIN di kasir ini") }}</label>
						<template v-if="muat">
							<p class="m-0 text-[13px] text-[#5F6B76]">{{ __("Memuat daftar Kepala Toko…") }}</p>
						</template>
						<template v-else-if="!penyetuju.length">
							<p class="m-0 text-[13px] text-[#8A4B0F]" data-test="tanpa-penyetuju">
								{{ adaPenyetujuCabang ? __("Kepala Toko/wakil cabang ini belum punya PIN. Minta admin mengisinya di data User.") : __("Cabang ini belum punya Kepala Toko atau wakil lain yang bisa menyetujui.") }}
							</p>
						</template>
						<template v-else>
							<select v-model="pilih" data-test="pilih-penyetuju" class="h-11 rounded-lg border border-[#C9CED4] px-3 text-sm focus:border-[#DC4C31] focus:ring-0">
								<option v-for="p in penyetuju" :key="p.user" :value="p.user">{{ p.full_name || p.user }}</option>
							</select>
							<input
								id="tutup-pin"
								v-model="pin"
								type="password"
								inputmode="numeric"
								autocomplete="off"
								:maxlength="panjangPin"
								:placeholder="__('{0} angka', [panjangPin])"
								data-test="pin"
								class="h-11 rounded-lg border border-[#C9CED4] px-3 text-center text-lg font-semibold tracking-[0.3em] focus:border-[#DC4C31] focus:ring-0"
								@keyup.enter="setujui"
							/>
							<p v-if="galat" role="alert" class="m-0 text-[13px] font-semibold text-[#B42318]" data-test="pin-galat">{{ galat }}</p>
							<button
								type="button"
								:disabled="!bisaPin"
								data-test="tombol-pin"
								class="min-h-[44px] rounded-[10px] bg-[#DC4C31] px-3 text-[15px] font-bold text-white disabled:bg-[#E9B5AA]"
								@click="setujui"
							>
								{{ memeriksa ? __("Memeriksa…") : __("Setujui dengan PIN") }}
							</button>
							<p v-if="!bisaPin && !memeriksa" class="m-0 text-[13px] text-[#8A4B0F]">{{ __("Ketik {0} angka PIN Kepala Toko", [panjangPin]) }}</p>
							<p class="m-0 text-[13px] text-[#5F6B76]">{{ __("Kepala Toko memeriksa laci lalu mengetik PIN-nya sendiri.") }}</p>
						</template>
					</div>
					<div class="flex flex-col justify-between gap-2 rounded-xl border border-[#E6E8EB] p-3" data-test="blok-hp">
						<p class="m-0 text-sm font-semibold">{{ __("Atau dari HP") }}</p>
						<template v-if="hp.status === 'Menunggu'">
							<p class="m-0 text-[13px] font-semibold text-[#8A4B0F]" data-test="hp-menunggu">{{ __("Menunggu persetujuan dari HP penyetuju…") }}</p>
							<p class="m-0 text-[13px] text-[#5F6B76]">{{ __("Shift tetap terbuka. Kasir boleh menutup layar ini dan lanjut berjualan; transaksi baru membatalkan permohonan.") }}</p>
							<button type="button" class="min-h-[44px] rounded-[10px] border border-[#C9CED4] bg-white px-3 text-[15px] font-semibold text-[#36414C]" data-test="batal-hp" @click="batalkanHp">{{ __("Batalkan permohonan") }}</button>
						</template>
						<template v-else>
							<p v-if="hp.status === 'Ditolak'" role="alert" class="m-0 rounded-lg bg-[#FEF3F2] p-2 text-[13px] text-[#B42318]" data-test="hp-ditolak">
								{{ __("Ditolak {0}: {1}", [hp.diputuskan_oleh_nama || __("penyetuju"), hp.alasan]) }}
							</p>
							<p v-else-if="hp.status === 'Dibatalkan' && hp.alasan" role="alert" class="m-0 rounded-lg bg-[#FFF6E5] p-2 text-[13px] text-[#8A4B0F]" data-test="hp-dibatalkan">{{ hp.alasan }}</p>
							<p v-if="galatHp" role="alert" class="m-0 text-[13px] font-semibold text-[#B42318]" data-test="hp-galat">{{ galatHp }}</p>
							<button
								type="button"
								:disabled="!!alasanHp || mengirimHp"
								data-test="kirim-hp"
								class="min-h-[44px] rounded-[10px] border border-[#DC4C31] bg-white px-3 text-[15px] font-semibold text-[#DC4C31] disabled:cursor-not-allowed disabled:border-[#E6E8EB] disabled:bg-[#F4F5F7] disabled:text-[#8A9099]"
								@click="kirimHp"
							>
								{{ mengirimHp ? __("Mengirim…") : (cadangan ? __("Kirim ke HP finance/administrator") : __("Kirim ke HP Kepala Toko")) }}
							</button>
							<p v-if="alasanHp" class="m-0 text-[13px] text-[#8A4B0F]" data-test="alasan-hp">{{ alasanHp }}</p>
							<p v-else class="m-0 text-[13px] text-[#5F6B76]">{{ __("Penyetuju menerima permohonan di Beranda HP-nya. Shift tidak ikut terkunci.") }}</p>
						</template>
					</div>
				</div>

				<button type="button" class="min-h-[44px] self-start rounded-[10px] border border-[#C9CED4] bg-white px-3 text-sm font-semibold text-[#36414C]" data-test="hitung-ulang" @click="emit('hitung-ulang')">
					{{ __("Kepala Toko minta hitung ulang") }}
				</button>
				<p class="m-0 text-[13px] text-[#5F6B76]">{{ __("Nama, jam, dan cara persetujuan ikut tercetak di laporan sebagai bukti. Hitung ulang membawa kasir kembali ke langkah 1; catatan selisih yang lama tetap tersimpan sebagai riwayat.") }}</p>
			</div>
		</section>
	</div>
</template>

<script setup>
import { FeatherIcon } from "frappe-ui";
import { computed, onBeforeUnmount, onMounted, ref, watch } from "vue";
import { call } from "@/utils/apiWrapper";
import { formatRupiah } from "@/utils/angkaId";
import { sama, tulisRupiah } from "@/utils/tutupShift";
import TutupBlokir from "./TutupBlokir.vue";

const props = defineProps({
	openingShift: { type: String, required: true },
	totalTunai: { type: Number, default: 0 },
	hasil: { type: Object, required: true },
	saldo: { type: Array, required: true },
	catatan: { type: String, default: "" },
	grant: { type: Object, default: null },
	menunggu: { type: Object, default: () => ({ jumlah: 0, rows: [] }) },
	kembalianTotal: { type: Number, default: 0 },
	sembunyi: { type: Boolean, default: false },
	bagian: { type: Object, default: () => ({}) },
	lokasiSelisih: { type: Array, default: () => [] },
	// Alasan permohonan HP belum bisa dikirim ("" = boleh); dihitung dialog.
	alasanHp: { type: String, default: "" },
});
const emit = defineEmits(["update:catatan", "granted", "batal-setuju", "hitung-ulang", "buka-menunggu", "status-hp"]);

const penyetuju = ref([]);
const adaPenyetujuCabang = ref(false);
const cadangan = ref(false);
const hp = ref({ status: "" });
const galatHp = ref("");
const mengirimHp = ref(false);
let pollHp = null;
const panjangPin = ref(4);
const muat = ref(true);
const pilih = ref("");
const pin = ref("");
const galat = ref("");
const memeriksa = ref(false);
const sekarang = ref(Date.now());
let timer = null;

const bisaPin = computed(() => !!pilih.value && pin.value.length === panjangPin.value && !memeriksa.value);
const sisaTeks = computed(() => {
	const detik = Math.max(0, Math.floor(((props.grant?.berlakuSampai || 0) - sekarang.value) / 1000));
	return `${Math.floor(detik / 60)}:${String(detik % 60).padStart(2, "0")}`;
});

onMounted(async () => {
	timer = setInterval(() => {
		sekarang.value = Date.now();
	}, 1000);
	muatHp();
	pollHp = setInterval(() => {
		if (hp.value.status === "Menunggu") muatHp();
	}, 4000);
	try {
		const r = await call("nextend.tutup_shift.penyetuju", { opening_shift: props.openingShift });
		const data = r || {};
		penyetuju.value = data.penyetuju || [];
		adaPenyetujuCabang.value = !!data.ada_penyetuju_cabang;
		cadangan.value = !!data.cadangan;
		panjangPin.value = data.pin_length || 4;
		pilih.value = penyetuju.value[0]?.user || "";
	} catch (error) {
		galat.value = __("Daftar Kepala Toko tidak bisa dimuat.");
	} finally {
		muat.value = false;
	}
});
onBeforeUnmount(() => {
	clearInterval(timer);
	clearInterval(pollHp);
});

// Angka yang diajukan = angka layar sekarang? Selain itu permohonan lama tidak berlaku.
const kunci = computed(() => JSON.stringify([props.totalTunai, props.bagian, props.catatan.trim()]));
const kunciHp = computed(() =>
	JSON.stringify([hp.value.total_tunai, hp.value.bagian, (hp.value.catatan_selisih || "").trim()])
);
const nilaiAda = (a, b) => JSON.stringify(a) === JSON.stringify(b);

async function muatHp() {
	try {
		const data = (await call("nextend.tutup_shift.status_permohonan", { opening_shift: props.openingShift })) || {};
		hp.value = data;
		if (data.status === "Disetujui" && !props.grant) {
			emit("granted", { cara: "hp", token: "", user: data.diputuskan_oleh, nama: data.diputuskan_oleh_nama || data.diputuskan_oleh, berlakuSampai: Number.MAX_SAFE_INTEGER });
		} else if (data.status !== "Disetujui" && props.grant?.cara === "hp") {
			emit("batal-setuju");
		}
	} catch (error) {
		galatHp.value = error?.message || __("Status permohonan tidak bisa dimuat.");
	}
}

watch(
	() => hp.value.status,
	(status) => emit("status-hp", status || ""),
	{ immediate: true },
);
onBeforeUnmount(() => emit("status-hp", ""));

watch(kunci, () => {
	if (["Menunggu", "Disetujui"].includes(hp.value.status) && !nilaiAda(JSON.parse(kunci.value), JSON.parse(kunciHp.value))) {
		batalkanHp(__("Angka berubah, permohonan dibatalkan. Kirim lagi setelah selesai."));
	}
});

async function kirimHp() {
	mengirimHp.value = true;
	galatHp.value = "";
	try {
		hp.value = (await call("nextend.tutup_shift.ajukan_hp", {
			opening_shift: props.openingShift,
			total_tunai: props.totalTunai,
			bagian: JSON.stringify(props.bagian),
			catatan_selisih: props.catatan.trim(),
		})) || { status: "" };
	} catch (error) {
		galatHp.value = error?.message || __("Permohonan gagal dikirim. Coba lagi.");
	} finally {
		mengirimHp.value = false;
	}
}

async function batalkanHp(pesan) {
	galatHp.value = "";
	try {
		hp.value = (await call("nextend.tutup_shift.batalkan_permohonan", { opening_shift: props.openingShift })) || { status: "" };
		if (typeof pesan === "string") hp.value = { ...hp.value, alasan: pesan };
		if (props.grant?.cara === "hp") emit("batal-setuju");
	} catch (error) {
		galatHp.value = error?.message || __("Permohonan tidak bisa dibatalkan.");
	}
}

function cabut() {
	if (props.grant?.cara === "hp") batalkanHp();
	else emit("batal-setuju");
}

async function setujui() {
	if (!bisaPin.value) return;
	memeriksa.value = true;
	galat.value = "";
	try {
		const r = await call("nextend.tutup_shift.minta_setuju", {
			opening_shift: props.openingShift,
			approver: pilih.value,
			pin: pin.value,
			total_tunai: props.totalTunai,
		});
		const out = r || {};
		if (out.authorized) {
			emit("granted", {
				cara: "pin",
				token: out.grant_token,
				user: out.approved_by,
				nama: out.approved_by_name,
				berlakuSampai: Date.now() + (out.expires_in || 180) * 1000,
			});
		} else {
			galat.value = out.message || __("Persetujuan ditolak.");
		}
		pin.value = "";
	} catch (error) {
		galat.value = error?.message || __("Persetujuan gagal diperiksa. Coba lagi.");
	} finally {
		memeriksa.value = false;
	}
}
</script>
