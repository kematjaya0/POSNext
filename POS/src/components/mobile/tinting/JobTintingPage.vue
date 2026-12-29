<template>
	<div class="flex flex-1 flex-col gap-3 p-4 text-[#36414C]" data-test="job-tinting">
		<div class="grid grid-cols-2 gap-1 rounded-xl bg-gray-100 p-1" role="tablist">
			<button
				v-for="item in TABS"
				:key="item.key"
				type="button"
				role="tab"
				:aria-selected="tab === item.key"
				:data-test="`tab-${item.key}`"
				class="min-h-[44px] rounded-lg text-sm font-semibold"
				:class="tab === item.key ? 'bg-white text-[#B83A23] shadow-sm' : 'text-[#5F6B78]'"
				@click="pindah(item.key)"
			>
				{{ item.key === "perlu" ? __("Perlu alasan ({0})", [jumlahPerlu]) : __("Sudah diisi") }}
			</button>
		</div>

		<p v-if="offline" class="rounded-xl bg-[#FFF8E6] px-4 py-3 text-sm text-[#5C3D00]" data-test="offline">
			{{ __("Tidak ada koneksi. Sambungkan internet untuk melihat dan mengisi job.") }}
		</p>
		<div v-else-if="error" class="rounded-xl bg-red-50 px-4 py-3 text-sm text-red-700" data-test="error">
			<p>{{ error }}</p>
			<button type="button" class="mt-2 min-h-[44px] font-semibold underline" data-test="ulang" @click="load()">
				{{ __("Coba lagi") }}
			</button>
		</div>

		<template v-if="loading && !rows.length">
			<SkeletonBlock v-for="n in 3" :key="n" height="128px" radius="14px" />
		</template>
		<p
			v-else-if="!rows.length && !error && !offline"
			class="px-3 py-10 text-center text-sm text-[#5F6B78]"
			data-test="kosong"
		>
			{{ tab === "perlu" ? __("Semua job sudah diberi alasan.") : __("Belum ada job yang diisi.") }}
		</p>

		<article
			v-for="row in rows"
			:key="row.name"
			class="flex flex-col gap-1 rounded-2xl border border-gray-200 bg-white p-3"
			data-test="job"
		>
			<div class="flex items-center justify-between gap-2">
				<b class="min-w-0 break-words">{{ __("Job {0}", [row.kode_pengait || row.no_job]) }}</b>
				<span class="rounded-full px-2.5 py-0.5 text-xs font-bold" :class="tandaKelas(row)">
					{{ tanda(row) }}
				</span>
			</div>
			<div class="break-words">{{ [row.brand, row.warna].filter(Boolean).join(" · ") }}</div>
			<div class="text-sm text-[#5F6B78]">{{ rincian(row) }}</div>
			<template v-if="tab === 'perlu'">
				<div class="text-[15px]">{{ sebab(row) }}</div>
				<button
					type="button"
					class="mt-1 min-h-[46px] rounded-xl bg-[#B83A23] font-bold text-white disabled:bg-gray-300 disabled:text-gray-600"
					data-test="isi-alasan"
					:disabled="offline"
					@click="bukaLembar(row)"
				>
					{{ __("Isi alasan") }}
				</button>
			</template>
			<template v-else>
				<div v-if="row.keterangan_pengecualian" class="text-[15px]">{{ row.keterangan_pengecualian }}</div>
				<div class="text-sm text-[#5F6B78]">
					{{
						__("Diisi oleh {0}, {1}", [
							row.ditinjau_saya ? __("Anda") : row.ditinjau_oleh || "-",
							waktu(row.ditinjau_pada),
						])
					}}
				</div>
			</template>
		</article>

		<button
			v-if="rows.length < total"
			type="button"
			class="min-h-[44px] rounded-xl border border-gray-300 bg-white font-semibold"
			data-test="muat-lagi"
			:disabled="loading || offline"
			@click="load(true)"
		>
			{{ __("Muat lagi") }}
		</button>

		<BottomSheet
			:model-value="Boolean(aktif)"
			test-prefix="alasan"
			labelledby="judul-alasan"
			@update:model-value="tutup"
		>
			<div v-if="aktif" class="flex flex-col gap-2 text-[#36414C]">
				<h4 id="judul-alasan" class="text-lg font-bold">
					{{ __("Kenapa job {0} tidak cocok?", [aktif.kode_pengait || aktif.no_job]) }}
				</h4>
				<p class="text-sm text-[#5F6B78]">
					{{ [aktif.brand, aktif.warna].filter(Boolean).join(" · ") }}, {{ rincian(aktif) }}
				</p>
				<div role="radiogroup" class="flex flex-col gap-2">
					<template v-for="item in ALASAN" :key="item.value">
						<button
							type="button"
							role="radio"
							:aria-checked="pilih === item.value"
							:data-test="`alasan-${item.key}`"
							class="min-h-[48px] rounded-xl border-[1.5px] px-3 py-2 text-start"
							:class="pilih === item.value ? 'border-[#B83A23] bg-[#FBEDEA]' : 'border-gray-200'"
							@click="pilihAlasan(item.value)"
						>
							<b class="block">{{ __(item.value) }}</b>
							<span class="block text-sm text-[#5F6B78]">{{ __(item.sub) }}</span>
						</button>

						<div
							v-if="item.value === SALAH_KETIK && pilih === SALAH_KETIK"
							class="flex flex-col gap-2 rounded-xl bg-gray-100 p-2.5"
							data-test="koreksi"
						>
							<b>{{ __("Nota mana yang salah ketik?") }}</b>
							<SkeletonBlock v-if="mencari" height="48px" radius="12px" />
							<p v-else-if="!calon.length" class="text-sm text-[#5F6B78]" data-test="tanpa-calon">
								{{ __("Tidak ada nota yang mirip. Cari dengan nomor notanya.") }}
							</p>
							<button
								v-for="c in calon"
								:key="c.sales_invoice_item"
								type="button"
								role="radio"
								:aria-checked="nota === c.sales_invoice_item"
								data-test="calon"
								class="min-h-[48px] rounded-xl border-[1.5px] bg-white px-3 py-2 text-start"
								:class="nota === c.sales_invoice_item ? 'border-[#B83A23] bg-[#FBEDEA]' : 'border-gray-200'"
								@click="nota = c.sales_invoice_item"
							>
								<b class="block break-all">{{ c.sales_invoice }}</b>
								<span class="block text-sm text-[#5F6B78]">
									{{ __("Tertulis job {0}", [c.no_job]) }},
									{{ c.posting_date ? tanggal(c.posting_date) : c.item_code }}
								</span>
							</button>
							<label class="text-sm font-semibold" for="nota-lain">{{ __("Cari nota lain") }}</label>
							<div class="flex gap-2">
								<input
									id="nota-lain"
									v-model="nomor"
									type="text"
									autocomplete="off"
									:placeholder="__('Nomor nota')"
									class="min-h-[44px] min-w-0 flex-1 rounded-xl border border-gray-300 bg-white px-3 text-base"
									@keydown.enter="cariNota"
								/>
								<button
									type="button"
									class="min-h-[44px] rounded-xl border border-[#B83A23] bg-white px-4 font-semibold text-[#B83A23] disabled:opacity-50"
									data-test="cari-nota"
									:disabled="!nomor.trim() || mencari || offline"
									@click="cariNota"
								>
									{{ __("Cari") }}
								</button>
							</div>
							<p v-if="nota" class="text-sm">
								{{
									__("Nomor job di nota diganti menjadi {0}. Stok dan harga tidak berubah.", [
										aktif.kode_pengait || aktif.no_job,
									])
								}}
							</p>
						</div>

						<textarea
							v-if="item.value === 'Lainnya' && pilih === 'Lainnya'"
							v-model="keterangan"
							:aria-label="__('Penjelasan')"
							:placeholder="__('Contoh: dipakai untuk perbaikan cat toko')"
							rows="3"
							class="w-full rounded-xl border border-gray-400 p-2.5 text-base"
						/>
					</template>
				</div>

				<!-- menutup padding bawah BottomSheet supaya isi tidak tampak di bawah tombol -->
				<div
					class="sticky border-t border-gray-100 bg-white pt-2"
					style="
						bottom: calc(-1rem - env(safe-area-inset-bottom));
						margin-bottom: calc(-1rem - env(safe-area-inset-bottom));
						padding-bottom: calc(0.5rem + env(safe-area-inset-bottom));
					"
				>
					<p v-if="galat" class="mb-1 text-sm text-red-700" role="alert" data-test="galat">{{ galat }}</p>
					<p v-if="kenapa" class="mb-1 text-sm text-[#5F6B78]" data-test="kenapa">{{ kenapa }}</p>
					<button
						type="button"
						class="min-h-[46px] w-full rounded-xl bg-[#B83A23] font-bold text-white disabled:bg-gray-300 disabled:text-gray-600"
						data-test="simpan"
						:disabled="Boolean(kenapa) || menyimpan"
						@click="simpan"
					>
						{{
							menyimpan
								? __("Menyimpan...")
								: pilih === SALAH_KETIK
									? __("Betulkan dan simpan")
									: __("Simpan")
						}}
					</button>
					<button type="button" class="min-h-[44px] w-full font-semibold" @click="tutup">
						{{ __("Batal") }}
					</button>
				</div>
			</div>
		</BottomSheet>
	</div>
</template>

<script setup>
import BottomSheet from "@/components/mobile/BottomSheet.vue"
import SkeletonBlock from "@/components/mobile/SkeletonBlock.vue"
import { useToast } from "@/composables/useToast"
import { call } from "@/utils/apiWrapper"
import { computed, onMounted, ref, watch } from "vue"

const API = "nextend.tinting_import."
const HALAMAN = 20
const TABS = [{ key: "perlu" }, { key: "sudah" }]
const SALAH_KETIK = "Salah ketik no. job"
// Values are the ones stored by nextend.tinting_import.exceptions.ALASAN
const ALASAN = [
	{ key: "uji", value: "Cat uji / contoh", sub: "Untuk coba warna, tidak dijual" },
	{ key: "aduk", value: "Aduk ulang", sub: "Campuran yang sama diulang" },
	{ key: "rusak", value: "Gagal / rusak", sub: "Warna salah atau tumpah" },
	{ key: "ketik", value: SALAH_KETIK, sub: "Nomor di nota perlu dibetulkan" },
	{ key: "lain", value: "Lainnya", sub: "Tulis penjelasannya" },
]

const props = defineProps({ offline: Boolean })
const emit = defineEmits(["changed"])
const { showSuccess } = useToast()

const tab = ref("perlu")
const rows = ref([])
const total = ref(0)
const jumlahPerlu = ref(0)
const loading = ref(false)
const error = ref("")

const aktif = ref(null)
const pilih = ref("")
const keterangan = ref("")
const calon = ref([])
const nota = ref("")
const nomor = ref("")
const mencari = ref(false)
const menyimpan = ref(false)
const galat = ref("")

const pesan = (err, cadangan) => err?.messages?.[0] || err?.message || __(cadangan)
const rupiah = (nilai) => `Rp ${Math.abs(Number(nilai) || 0).toLocaleString("id-ID", { maximumFractionDigits: 0 })}`
const keTanggal = (nilai) => new Date(String(nilai).replace(" ", "T"))
const tanggal = (nilai) =>
	nilai ? keTanggal(nilai).toLocaleDateString("id-ID", { day: "numeric", month: "short" }) : "-"
const waktu = (nilai) =>
	nilai
		? `${tanggal(nilai)}, ${keTanggal(nilai).toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit" })}`
		: "-"
const rincian = (row) =>
	[row.base_mesin, __("{0} kaleng", [row.jumlah_kaleng || 1]), waktu(row.waktu)].filter(Boolean).join(" · ")
const tanda = (row) => {
	if (tab.value === "sudah") return __(row.alasan_pengecualian)
	return row.status_cocok === "Selisih Biaya" ? __("Biaya beda") : __("Tanpa nota")
}
const tandaKelas = (row) => {
	if (tab.value === "sudah") return "bg-green-50 text-green-800"
	return row.status_cocok === "Selisih Biaya" ? "bg-[#FFF3D6] text-[#8A5300]" : "bg-red-50 text-red-700"
}
const sebab = (row) =>
	row.status_cocok === "Selisih Biaya"
		? __("Biaya tinta di mesin {0}, di nota {1} {2}. Selisih {3}.", [
				rupiah(row.biaya_tinta),
				row.sales_invoice || "",
				rupiah(row.hpp_nota),
				rupiah(row.selisih_biaya),
			])
		: __("Mesin mencampur tinta, tetapi tidak ada nota dengan nomor job ini.")

const kenapa = computed(() => {
	if (props.offline) return __("Tidak ada koneksi.")
	if (!pilih.value) return __("Pilih salah satu alasan dulu.")
	if (pilih.value === SALAH_KETIK && !nota.value) return __("Pilih nota yang nomornya salah.")
	if (pilih.value === "Lainnya" && !keterangan.value.trim()) return __("Tulis penjelasannya dulu.")
	return ""
})

// Jawaban lama (tab sudah diganti) tidak boleh menimpa daftar yang tampil.
let urutan = 0
async function load(tambah = false) {
	if (props.offline) return
	const nomorIni = ++urutan
	loading.value = true
	error.value = ""
	try {
		const data = await call(`${API}api_kt.daftar_job`, {
			status: tab.value,
			limit: HALAMAN,
			offset: tambah ? rows.value.length : 0,
		})
		if (nomorIni !== urutan) return
		rows.value = tambah ? [...rows.value, ...(data?.rows || [])] : data?.rows || []
		total.value = data?.jumlah || 0
		jumlahPerlu.value = data?.jumlah_perlu || 0
	} catch (err) {
		if (nomorIni === urutan) error.value = pesan(err, "Daftar job tidak bisa dimuat")
	} finally {
		if (nomorIni === urutan) loading.value = false
	}
}

function pindah(key) {
	if (tab.value === key) return
	tab.value = key
	rows.value = []
	total.value = 0
	load()
}

function bukaLembar(row) {
	aktif.value = row
	pilih.value = ""
	keterangan.value = ""
	nomor.value = ""
	nota.value = ""
	calon.value = []
	galat.value = ""
}

function tutup() {
	if (!menyimpan.value) aktif.value = null
}

async function pilihAlasan(value) {
	pilih.value = value
	galat.value = ""
	nota.value = ""
	if (value !== SALAH_KETIK) return
	const log = aktif.value.name
	mencari.value = true
	calon.value = []
	try {
		const data = await call(`${API}api_kt.calon_nota`, { log })
		if (aktif.value?.name === log) calon.value = data || []
	} catch (err) {
		galat.value = pesan(err, "Nota tidak bisa dicari")
	} finally {
		mencari.value = false
	}
}

async function cariNota() {
	const sales_invoice = nomor.value.trim()
	if (!sales_invoice || mencari.value || props.offline) return
	mencari.value = true
	galat.value = ""
	nota.value = ""
	try {
		const baris = await call(`${API}exceptions.baris_nota`, { sales_invoice })
		calon.value = (baris || []).map((row) => ({ ...row, sales_invoice }))
	} catch (err) {
		calon.value = []
		galat.value = pesan(err, "Nota tidak ditemukan")
	} finally {
		mencari.value = false
	}
}

async function simpan() {
	if (kenapa.value || menyimpan.value) return
	const row = aktif.value
	menyimpan.value = true
	galat.value = ""
	let dikoreksi = false
	try {
		let perluAlasan = true
		if (pilih.value === SALAH_KETIK) {
			await call(`${API}exceptions.koreksi_no_job`, {
				sales_invoice_item: nota.value,
				no_job_baru: row.kode_pengait || row.no_job,
				log: row.name,
			})
			dikoreksi = true
			perluAlasan = (await call(`${API}api_kt.status_job`, { log: row.name }))?.perlu_alasan
		}
		if (perluAlasan) {
			await call(`${API}exceptions.beri_alasan`, {
				log: row.name,
				alasan: pilih.value,
				keterangan: pilih.value === "Lainnya" ? keterangan.value.trim() : "",
			})
		}
		showSuccess(dikoreksi ? __("Nomor job di nota sudah dibetulkan") : __("Alasan tersimpan"))
		aktif.value = null
		emit("changed")
		await load()
	} catch (err) {
		galat.value = pesan(err, "Gagal menyimpan")
		if (dikoreksi) {
			galat.value = __("Nomor job di nota sudah diganti, tetapi alasan belum tersimpan: {0}", [galat.value])
			load()
		}
	} finally {
		menyimpan.value = false
	}
}

watch(
	() => props.offline,
	() => load(),
)
onMounted(() => load())
</script>
