<template>
	<div class="flex flex-1 flex-col gap-3 p-4 text-[#36414C]" data-test="kasus-audit">
		<p v-if="offline" class="rounded-xl bg-[#FFF8E6] px-4 py-3 text-sm text-[#5C3D00]" data-test="offline">
			{{ __("Tidak ada koneksi. Sambungkan internet untuk membuka kasus dan menjawab.") }}
		</p>
		<div v-else-if="error" class="rounded-xl bg-red-50 px-4 py-3 text-sm text-red-700" data-test="error">
			<p>{{ error }}</p>
			<button type="button" class="mt-2 min-h-[44px] font-semibold underline" data-test="ulang" @click="load">
				{{ __("Coba lagi") }}
			</button>
		</div>

		<!-- ===== Percakapan satu kasus ===== -->
		<template v-if="dibuka">
			<button
				type="button"
				class="min-h-[44px] self-start font-semibold text-[#B83A23]"
				data-test="ke-daftar"
				@click="kembali"
			>
				‹ {{ __("Semua kasus") }}
			</button>
			<SkeletonBlock v-if="loading && !obrolan" height="96px" radius="14px" />
			<template v-if="obrolan">
				<div>
					<b class="block">{{ __(obrolan.kasus.jenis_masalah) }}</b>
					<span class="text-sm text-[#5F6B78]">
						{{ __("{0}, kejadian {1}", [obrolan.kasus.name, tanggal(obrolan.kasus.tanggal_kejadian)]) }}
					</span>
				</div>
				<div
					v-for="(k, i) in obrolan.komentar"
					:key="i"
					class="max-w-[84%] break-words rounded-2xl border px-3 py-2"
					:class="k.saya ? 'self-end border-[#F3D3CB] bg-[#FBEDEA]' : 'self-start border-gray-200 bg-white'"
					data-test="komentar"
				>
					<small class="block text-[13px] text-[#5F6B78]">
						{{ k.saya ? __("Anda") : k.oleh }}, {{ waktu(k.waktu) }}
					</small>
					<p class="whitespace-pre-wrap">{{ k.isi }}</p>
				</div>
				<div class="mt-auto flex flex-col gap-2">
					<textarea
						v-model="jawaban"
						:aria-label="__('Jawaban')"
						:placeholder="__('Tulis jawaban Anda')"
						rows="3"
						class="w-full rounded-xl border border-gray-400 p-2.5 text-base"
					/>
					<p v-if="galat" class="text-sm text-red-700" role="alert">{{ galat }}</p>
					<button
						type="button"
						class="min-h-[46px] rounded-xl bg-[#B83A23] font-bold text-white disabled:bg-gray-300 disabled:text-gray-600"
						data-test="kirim"
						:disabled="!jawaban.trim() || mengirim || offline"
						@click="kirim"
					>
						{{ mengirim ? __("Mengirim...") : __("Kirim jawaban") }}
					</button>
				</div>
			</template>
		</template>

		<!-- ===== Daftar ===== -->
		<template v-else>
			<template v-if="loading && !dimuat">
				<SkeletonBlock v-for="n in 3" :key="n" height="96px" radius="14px" />
			</template>
			<template v-if="dimuat">
				<h2 class="px-1 text-xs font-semibold uppercase tracking-wide text-[#5F6B78]">
					{{ __("Perlu Anda kerjakan") }}
				</h2>
				<article
					v-for="p in pertanyaan"
					:key="p.name"
					class="flex flex-col gap-1 rounded-2xl border border-gray-200 bg-white p-3"
					data-test="pertanyaan"
				>
					<b>{{ __("Pertanyaan {0}", [p.penanya]) }}</b>
					<div class="break-words">{{ p.pertanyaan }}</div>
					<div class="text-sm text-[#5F6B78]">{{ __(p.jenis_masalah) }}, {{ tanggal(p.tanggal_kejadian) }}</div>
					<button
						type="button"
						class="mt-1 min-h-[46px] rounded-xl bg-[#B83A23] font-bold text-white disabled:bg-gray-300"
						data-test="jawab"
						:disabled="offline"
						@click="buka(p.name)"
					>
						{{ __("Jawab") }}
					</button>
				</article>
				<article
					v-for="t in tugas"
					:key="t.baris"
					class="flex flex-col gap-1 rounded-2xl border border-gray-200 bg-white p-3"
					data-test="tugas"
				>
					<div class="flex items-center justify-between gap-2">
						<b>{{ __("Tindak lanjut") }}</b>
						<span v-if="t.tenggat" class="rounded-full bg-[#FFF3D6] px-2.5 py-0.5 text-xs font-bold text-[#8A5300]">
							{{ __("Batas {0}", [tanggal(t.tenggat)]) }}
						</span>
					</div>
					<div class="break-words">{{ [__(t.jenis), t.catatan].filter(Boolean).join(": ") }}</div>
					<div class="text-sm text-[#5F6B78]">{{ t.kasus }}</div>
					<div v-if="konfirmasi === t.baris" class="mt-1 flex flex-col gap-2" data-test="konfirmasi">
						<p class="text-sm font-semibold">{{ __("Tandai tindak lanjut ini sudah selesai?") }}</p>
						<div class="grid grid-cols-2 gap-2">
							<button type="button" class="min-h-[46px] rounded-xl border border-gray-300 font-semibold" @click="konfirmasi = ''">
								{{ __("Batal") }}
							</button>
							<button
								type="button"
								class="min-h-[46px] rounded-xl bg-[#B83A23] font-bold text-white disabled:bg-gray-300"
								data-test="ya-selesai"
								:disabled="mengirim || offline"
								@click="selesaikan(t)"
							>
								{{ __("Ya, selesai") }}
							</button>
						</div>
					</div>
					<button
						v-else
						type="button"
						class="mt-1 min-h-[46px] rounded-xl bg-[#B83A23] font-bold text-white disabled:bg-gray-300"
						data-test="selesai"
						:disabled="offline"
						@click="konfirmasi = t.baris"
					>
						{{ __("Tandai selesai") }}
					</button>
				</article>
				<p v-if="galat" class="text-sm text-red-700" role="alert">{{ galat }}</p>
				<p v-if="!pertanyaan.length && !tugas.length" class="px-1 text-sm text-[#5F6B78]" data-test="tidak-ada-tugas">
					{{ __("Tidak ada yang perlu Anda kerjakan.") }}
				</p>

				<template v-if="cabang">
					<h2 class="px-1 pt-2 text-xs font-semibold uppercase tracking-wide text-[#5F6B78]">
						{{ __("Kasus di cabang Anda") }}
					</h2>
					<component
						:is="bisaDibuka.has(k.name) ? 'button' : 'div'"
						v-for="k in kasusCabang"
						:key="k.name"
						:type="bisaDibuka.has(k.name) ? 'button' : undefined"
						class="flex flex-col gap-1 rounded-2xl border border-gray-200 bg-white p-3 text-start"
						data-test="kasus"
						@click="bisaDibuka.has(k.name) && buka(k.name)"
					>
						<span class="flex w-full items-center justify-between gap-2">
							<b>{{ __(k.jenis_masalah) }}</b>
							<span class="flex-shrink-0 rounded-full px-2.5 py-0.5 text-xs font-bold" :class="status(k).kelas">
								{{ __(status(k).label) }}
							</span>
						</span>
						<span class="text-sm text-[#5F6B78]">
							{{ __("{0}, kejadian {1}", [k.name, tanggal(k.tanggal_kejadian)]) }}
						</span>
					</component>
					<p v-if="!kasusCabang.length" class="px-1 text-sm text-[#5F6B78]">
						{{ __("Belum ada kasus di cabang Anda.") }}
					</p>
					<p class="px-1 text-sm text-[#5F6B78]">
						{{ __("Hasil dan keputusan audit hanya dilihat Auditor dan CEO.") }}
					</p>
				</template>
			</template>
		</template>
	</div>
</template>

<script setup>
import SkeletonBlock from "@/components/mobile/SkeletonBlock.vue"
import { useToast } from "@/composables/useToast"
import { call } from "@/utils/apiWrapper"
import { computed, onMounted, ref, watch } from "vue"

const API = "nextend.kasus_audit."
const DIPERIKSA = { label: "Sedang diperiksa", kelas: "bg-[#FFF3D6] text-[#8A5300]" }
// Five server statuses, three on screen
const STATUS = {
	"Tindak Lanjut": { label: "Tindak lanjut", kelas: "bg-red-50 text-red-700" },
	Selesai: { label: "Selesai", kelas: "bg-green-50 text-green-800" },
}

const props = defineProps({
	offline: Boolean,
	// Kepala Toko / Wakil also see the cases of their branch
	cabang: Boolean,
	// Case to open at once (?buka=kasus&kasus=X)
	awal: { type: String, default: "" },
})
const emit = defineEmits(["changed"])
const { showSuccess } = useToast()

const dibuka = ref(props.awal)
const obrolan = ref(null)
const saya = ref({ percakapan: [], tugas: [] })
const kasusCabang = ref([])
const dimuat = ref(false)
const loading = ref(false)
const error = ref("")
const galat = ref("")
const jawaban = ref("")
const mengirim = ref(false)
const konfirmasi = ref("")

const pertanyaan = computed(() => saya.value.percakapan.filter((row) => !row.dijawab))
const tugas = computed(() => saya.value.tugas.filter((row) => !row.selesai && row.aktif !== false))
const bisaDibuka = computed(() => new Set(saya.value.percakapan.map((row) => row.name)))
const status = (k) => STATUS[k.status] || DIPERIKSA

const pesan = (err, cadangan) => err?.messages?.[0] || err?.message || __(cadangan)
const keTanggal = (nilai) => new Date(String(nilai).replace(" ", "T"))
const tanggal = (nilai) =>
	nilai
		? keTanggal(nilai).toLocaleDateString("id-ID", { day: "numeric", month: "short", year: "numeric" })
		: "-"
const waktu = (nilai) =>
	nilai
		? keTanggal(nilai).toLocaleString("id-ID", {
				day: "numeric",
				month: "short",
				hour: "2-digit",
				minute: "2-digit",
			})
		: ""

async function load() {
	if (props.offline) return
	loading.value = true
	error.value = ""
	const name = dibuka.value
	try {
		if (name) {
			const data = await call(`${API}percakapan`, { name })
			if (dibuka.value === name) obrolan.value = data
		} else {
			const [punyaSaya, ringkasan] = await Promise.all([
				call(`${API}kasus_saya`),
				props.cabang ? call(`${API}ringkasan_cabang`) : [],
			])
			saya.value = { percakapan: punyaSaya?.percakapan || [], tugas: punyaSaya?.tugas || [] }
			kasusCabang.value = ringkasan || []
			dimuat.value = true
		}
	} catch (err) {
		error.value = pesan(err, "Kasus audit tidak bisa dimuat")
	} finally {
		loading.value = false
	}
}

function buka(name) {
	dibuka.value = name
	obrolan.value = null
	jawaban.value = ""
	galat.value = ""
	load()
}

/** Tombol kembali: dari percakapan ke daftar. False bila sudah di daftar. */
function kembali() {
	if (!dibuka.value) return false
	dibuka.value = ""
	obrolan.value = null
	galat.value = ""
	load()
	return true
}

async function kirim() {
	const isi = jawaban.value.trim()
	if (!isi || mengirim.value || props.offline) return
	mengirim.value = true
	galat.value = ""
	try {
		await call(`${API}balas`, { name: dibuka.value, isi })
		jawaban.value = ""
		showSuccess(__("Jawaban terkirim"))
		emit("changed")
		await load()
	} catch (err) {
		galat.value = pesan(err, "Jawaban gagal dikirim")
	} finally {
		mengirim.value = false
	}
}

async function selesaikan(t) {
	if (mengirim.value || props.offline) return
	mengirim.value = true
	galat.value = ""
	try {
		await call(`${API}tandai_selesai`, { name: t.kasus, baris: t.baris })
		konfirmasi.value = ""
		showSuccess(__("Tindak lanjut selesai"))
		emit("changed")
		await load()
	} catch (err) {
		galat.value = pesan(err, "Gagal menandai selesai")
	} finally {
		mengirim.value = false
	}
}

watch(() => props.offline, load)
watch(() => props.awal, (name) => name && buka(name))
onMounted(load)
defineExpose({ back: kembali })
</script>
