<template>
	<div ref="akar" class="flex scroll-mt-2 flex-col gap-2" data-test="video">
		<div class="text-sm font-medium" :class="mobile ? 'text-[#36414C]' : 'text-gray-900'">{{ judul }}</div>

		<ul v-if="video.length" class="flex flex-col gap-2">
			<li
				v-for="(row, index) in video"
				:key="row.key"
				class="flex gap-3 rounded-xl border bg-white p-2"
				:class="row.error ? 'border-red-300' : 'border-gray-200'"
				:data-test="`video-${index}`"
			>
				<video
					:src="urls[row.key]"
					class="h-24 w-32 shrink-0 rounded-lg bg-black object-contain"
					controls
					playsinline
					preload="metadata"
				/>
				<div class="flex min-w-0 flex-1 flex-col justify-center gap-1 text-sm">
					<div class="font-medium" :class="mobile ? 'text-[#36414C]' : 'text-gray-900'">
						{{ __("Video {0}", [index + 1]) }} · {{ jam(row.durasi) }}
					</div>
					<div v-if="row.uploading" class="flex flex-col gap-1" data-test="mengunggah">
						<span :class="redup">{{ __("Mengunggah... {0}%", [row.kemajuan]) }}</span>
						<div
							class="h-1.5 overflow-hidden rounded-full bg-gray-200"
							role="progressbar"
							aria-valuemin="0"
							aria-valuemax="100"
							:aria-valuenow="row.kemajuan"
						>
							<div class="h-full" :class="mobile ? 'bg-[#DC4C31]' : 'bg-blue-600'" :style="{ width: `${row.kemajuan}%` }" />
						</div>
					</div>
					<div v-else-if="row.error" class="text-xs text-red-700" data-test="video-gagal">{{ row.error }}</div>
					<div v-else class="text-xs text-green-700" data-test="terunggah">{{ __("Sudah terunggah") }}</div>
					<div class="flex gap-2">
						<button
							v-if="row.error"
							type="button"
							class="min-h-[44px] rounded-lg px-3 text-sm font-semibold"
							:class="utama"
							data-test="coba-lagi"
							@click="kirim(row)"
						>
							{{ __("Coba lagi") }}
						</button>
						<button
							type="button"
							class="min-h-[44px] rounded-lg border border-gray-300 bg-white px-3 text-sm"
							:class="mobile ? 'text-[#36414C]' : 'text-gray-700'"
							:aria-label="__('Hapus video {0}', [index + 1])"
							data-test="hapus-video"
							@click="hapus(row)"
						>
							{{ __("Hapus") }}
						</button>
					</div>
				</div>
			</li>
		</ul>

		<div v-if="tahap !== 'diam'" class="flex flex-col gap-2 rounded-xl border border-gray-200 bg-white p-2" data-test="perekam">
			<div class="relative h-[34vh] min-h-[11rem] overflow-hidden rounded-lg bg-black">
				<video ref="pratinjau" class="h-full w-full object-contain" autoplay muted playsinline />
				<div v-if="tahap === 'membuka'" class="absolute inset-0 flex items-center justify-center text-sm text-white">
					{{ __("Membuka kamera...") }}
				</div>
				<div
					v-if="tahap === 'merekam'"
					class="absolute left-2 top-2 flex items-center gap-2 rounded-full bg-black/70 px-3 py-1 text-sm font-semibold tabular-nums text-white"
					data-test="waktu-rekam"
				>
					<span class="h-2.5 w-2.5 rounded-full bg-red-500" />
					{{ jam(detik) }} / {{ jam(MAKS_DETIK) }}
				</div>
				<div v-if="tahap === 'merekam'" class="absolute inset-x-0 bottom-0 bg-black/70 px-2 py-1 text-center text-xs text-white">
					{{ __("Sisa {0}. Berhenti otomatis pada 1 menit.", [jam(MAKS_DETIK - detik)]) }}
				</div>
			</div>
			<div class="flex gap-2">
				<button
					type="button"
					class="min-h-[48px] flex-1 rounded-xl border border-gray-300 bg-white text-sm font-semibold text-gray-700"
					data-test="batal-rekam"
					@click="batalkan"
				>
					{{ __("Batal") }}
				</button>
				<button
					v-if="tahap === 'merekam'"
					type="button"
					class="flex min-h-[48px] flex-[2] items-center justify-center gap-2 rounded-xl text-base font-semibold"
					:class="utama"
					data-test="berhenti"
					@click="berhenti"
				>
					<FeatherIcon name="square" class="h-4 w-4" />
					{{ __("Berhenti") }}
				</button>
				<button
					v-else
					type="button"
					class="flex min-h-[48px] flex-[2] items-center justify-center gap-2 rounded-xl text-base font-semibold disabled:opacity-50"
					:class="utama"
					:disabled="tahap !== 'siap'"
					data-test="mulai"
					@click="mulai"
				>
					<FeatherIcon name="circle" class="h-4 w-4" />
					{{ __("Mulai") }}
				</button>
			</div>
		</div>

		<p v-if="pesan" class="rounded-md bg-amber-50 px-3 py-2 text-sm text-amber-900" role="alert" data-test="video-pesan">
			{{ pesan }}
		</p>

		<button
			v-if="tahap === 'diam' && video.length < maks"
			type="button"
			class="flex min-h-[48px] items-center justify-center gap-2 rounded-xl border border-dashed text-sm font-semibold"
			:class="mobile ? 'border-[#DC4C31] bg-[#FBEDEA] text-[#B83A23]' : 'w-fit border-gray-300 px-4 text-gray-700 hover:border-blue-400'"
			data-test="rekam"
			@click="buka"
		>
			<FeatherIcon name="video" class="h-5 w-5" />
			{{ video.length ? __("Rekam video lagi") : __("Rekam video") }}
		</button>
	</div>
</template>

<script setup>
// Video bukti direkam langsung di POS (tidak ada pilihan galeri/berkas). Tiap rekaman
// langsung diunggah privat; nama File-nya dikirim bersama pengajuan dan dilampirkan server.
// Baris disimpan induk ({ key, blob, durasi, name, uploading, kemajuan, error }) supaya tetap
// ada saat form ditutup; kamera dan object URL diurus di sini.
import { FeatherIcon } from "frappe-ui";
import { computed, nextTick, onBeforeUnmount, onMounted, reactive, ref, watch } from "vue";
import {
	BIT_PER_DETIK,
	KAMERA,
	MAKS_BYTE,
	MAKS_DETIK,
	ekstensi,
	halanganRekam,
	pesanKamera,
	pilihTipe,
	unggahVideo,
} from "@/utils/rekamVideo";

const props = defineProps({
	judul: { type: String, required: true },
	maks: { type: Number, required: true },
	// false = tab/dialog disembunyikan: kamera dilepas.
	aktif: { type: Boolean, default: true },
	mobile: Boolean,
});
const video = defineModel({ type: Array, default: () => [] });
// true selama kamera terbuka: induk menahan Ajukan.
const sibuk = defineModel("sibuk", { type: Boolean, default: false });

const akar = ref(null);
const pratinjau = ref(null);
const tahap = ref("diam"); // diam | membuka | siap | merekam | menyimpan
const detik = ref(0);
const pesan = ref("");
const urls = reactive({});

const utama = computed(() =>
	props.mobile ? "bg-[#DC4C31] text-white active:bg-[#B83A23]" : "bg-blue-600 text-white hover:bg-blue-700"
);
const redup = computed(() => (props.mobile ? "text-[#5F6B78]" : "text-gray-500"));

let stream = null;
let perekam = null;
let pewaktu = null;
let mulaiPada = 0;
// Naik tiap kamera ditutup: izin yang baru diberikan sesudahnya tidak dipakai.
let sesi = 0;

watch(tahap, (nilai) => (sibuk.value = nilai !== "diam"));
watch(
	() => props.aktif,
	(nilai) => !nilai && tinggalkan()
);
watch(
	video,
	(rows) => {
		const ada = new Set(rows.map((row) => row.key));
		for (const key of Object.keys(urls)) {
			if (ada.has(key)) continue;
			URL.revokeObjectURL(urls[key]);
			delete urls[key];
		}
		for (const row of rows) urls[row.key] ||= URL.createObjectURL(row.blob);
	},
	{ immediate: true }
);

function jam(total) {
	const bulat = Math.max(0, Math.floor(total || 0));
	return `${Math.floor(bulat / 60)}:${String(bulat % 60).padStart(2, "0")}`;
}

// Di layar HP/dialog, pratinjau dan tombolnya harus terlihat utuh.
function gulir() {
	akar.value?.querySelector('[data-test="perekam"]')?.scrollIntoView?.({ block: "center" });
}

async function buka() {
	if (tahap.value !== "diam") return;
	pesan.value = halanganRekam();
	if (pesan.value) return;
	const ini = ++sesi;
	tahap.value = "membuka";
	try {
		const baru = await navigator.mediaDevices.getUserMedia(KAMERA);
		if (ini !== sesi) return matikan(baru);
		stream = baru;
		// Kamera diambil aplikasi lain atau izinnya dicabut.
		stream.getVideoTracks()[0]?.addEventListener?.("ended", () => ini === sesi && tinggalkan());
		tahap.value = "siap";
		await nextTick();
		if (ini !== sesi || !pratinjau.value) return;
		pratinjau.value.muted = true;
		pratinjau.value.srcObject = stream;
		pratinjau.value.play?.()?.catch?.(() => {});
		gulir();
	} catch (err) {
		if (ini !== sesi) return;
		tutupKamera();
		pesan.value = pesanKamera(err);
	}
}

function mulai() {
	if (tahap.value !== "siap") return;
	const potongan = [];
	const tipe = pilihTipe();
	try {
		perekam = new MediaRecorder(stream, { mimeType: tipe, videoBitsPerSecond: BIT_PER_DETIK });
		perekam.ondataavailable = (event) => event.data?.size && potongan.push(event.data);
		perekam.onstop = () => simpan(new Blob(potongan, { type: potongan[0]?.type || perekam?.mimeType || tipe }));
		perekam.onerror = () => {
			tutupKamera();
			pesan.value = __("Perekaman gagal. Ketuk Rekam video lagi.");
		};
		perekam.start(1000);
	} catch {
		tutupKamera();
		pesan.value = __("Browser ini tidak bisa merekam video. Buka POS dengan Chrome atau Safari versi terbaru.");
		return;
	}
	mulaiPada = Date.now();
	detik.value = 0;
	tahap.value = "merekam";
	nextTick(gulir);
	pewaktu = setInterval(() => {
		detik.value = Math.min(MAKS_DETIK, (Date.now() - mulaiPada) / 1000);
		if (detik.value >= MAKS_DETIK) berhenti();
	}, 200);
}

function berhenti() {
	if (tahap.value !== "merekam") return;
	clearInterval(pewaktu);
	detik.value = Math.min(MAKS_DETIK, (Date.now() - mulaiPada) / 1000);
	tahap.value = "menyimpan";
	perekam.stop();
}

function simpan(blob) {
	const durasi = Math.max(1, Math.round(detik.value));
	tutupKamera();
	if (!blob.size) {
		pesan.value = __("Rekaman kosong. Rekam ulang dan tunggu beberapa detik sebelum berhenti.");
		return;
	}
	if (blob.size > MAKS_BYTE) {
		pesan.value = __("Video {0} MB melebihi batas 25 MB. Rekam ulang lebih pendek.", [
			Math.ceil(blob.size / 1024 / 1024),
		]);
		return;
	}
	const row = reactive({
		key: `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`,
		blob,
		durasi,
		name: "",
		uploading: false,
		kemajuan: 0,
		error: "",
		batal: null,
	});
	video.value = [...video.value, row];
	kirim(row);
}

async function kirim(row) {
	if (row.uploading) return;
	Object.assign(row, { uploading: true, kemajuan: 0, error: "" });
	const tugas = unggahVideo(row.blob, `tuang-tinta-${row.key}.${ekstensi(row.blob.type)}`, (persen) => {
		row.kemajuan = persen;
	});
	row.batal = tugas.batal;
	try {
		row.name = await tugas.selesai;
	} catch (err) {
		row.error = err.message;
	} finally {
		row.uploading = false;
		row.batal = null;
	}
}

function hapus(row) {
	row.batal?.();
	video.value = video.value.filter((item) => item !== row);
}

function matikan(media) {
	for (const track of media?.getTracks() || []) track.stop();
}

function tutupKamera() {
	sesi++;
	clearInterval(pewaktu);
	matikan(stream);
	stream = null;
	perekam = null;
	if (pratinjau.value) pratinjau.value.srcObject = null;
	tahap.value = "diam";
}

// Tombol Batal dan komponen dilepas: rekaman yang berjalan dibuang.
function batalkan() {
	if (perekam) {
		perekam.onstop = null;
		if (perekam.state !== "inactive") perekam.stop();
	}
	tutupKamera();
}

// Pindah aplikasi, layar terkunci, atau tab disembunyikan: yang sudah terekam disimpan.
function tinggalkan() {
	if (tahap.value === "merekam") {
		berhenti();
		pesan.value = __(
			"Rekaman dihentikan karena layar ditinggalkan. Putar videonya; bila kurang jelas, hapus lalu rekam ulang."
		);
	} else if (tahap.value !== "menyimpan") {
		tutupKamera();
	}
}

function saatTersembunyi() {
	if (document.visibilityState === "hidden") tinggalkan();
}

onMounted(() => document.addEventListener("visibilitychange", saatTersembunyi));
onBeforeUnmount(() => {
	document.removeEventListener("visibilitychange", saatTersembunyi);
	batalkan();
	sibuk.value = false;
	for (const url of Object.values(urls)) URL.revokeObjectURL(url);
});
</script>
