<template>
	<div class="flex min-h-full flex-1 flex-col text-[#36414C]" data-test="retur-page">
		<div
			v-if="offline"
			class="m-4 rounded-xl bg-[#FDECEA] p-4 text-sm text-[#8A2A1B]"
			data-test="retur-offline"
		>
			{{ __("Retur harus online supaya saldo pelanggan dan stok langsung tercatat. Sambungkan internet lalu coba lagi.") }}
		</div>

		<!-- ===== 1. Cari nota ===== -->
		<template v-else-if="view === 'cari'">
			<div class="sticky top-0 z-10 border-b border-gray-200 bg-white px-4 pb-3 pt-2.5">
				<label class="flex h-11 items-center gap-2 rounded-[10px] border border-gray-300 px-3">
					<MobileIcon name="search" class="h-[18px] w-[18px] flex-shrink-0 text-[#6B7682]" />
					<input
						v-model="cari"
						type="search"
						class="min-w-0 flex-1 border-0 bg-transparent p-0 text-base focus:ring-0"
						:placeholder="__('No. nota, nama, atau no. HP')"
						:aria-label="__('Cari nota')"
						data-test="retur-cari"
					/>
				</label>
			</div>
			<div class="flex flex-col gap-2 px-3 pb-5 pt-3">
				<template v-if="loading">
					<SkeletonBlock v-for="n in 5" :key="n" height="88px" radius="12px" />
				</template>
				<div v-else-if="error" class="rounded-xl bg-[#FDECEA] p-4 text-sm text-[#8A2A1B]" data-test="retur-error">
					{{ error }}
					<button type="button" class="mt-2 block min-h-[44px] font-semibold text-[#B53D26]" @click="muat">
						{{ __("Coba lagi") }}
					</button>
				</div>
				<p
					v-else-if="!daftar.length"
					class="rounded-xl border border-dashed border-gray-300 bg-white p-6 text-center text-sm text-[#5F6B78]"
					data-test="retur-kosong"
				>
					{{
						cari.trim()
							? __("Nota tidak ditemukan di cabang ini. Periksa nomornya, atau cari dengan nama pelanggan.")
							: __("Belum ada nota dalam 14 hari terakhir di cabang ini.")
					}}
				</p>
				<template v-else>
					<h2 v-if="boleh.length" class="px-1 text-[13px] font-semibold">{{ __("Bisa diretur") }}</h2>
					<button
						v-for="n in boleh"
						:key="n.nota"
						type="button"
						class="block w-full rounded-xl border border-gray-200 bg-white px-3.5 py-3 text-start active:bg-gray-50"
						data-test="retur-nota"
						@click="bukaNota(n)"
					>
						<span class="flex justify-between gap-2.5 font-semibold">
							<span class="min-w-0 break-words">{{ n.pelanggan }}</span>
							<span class="whitespace-nowrap">{{ rupiah(n.total) }}</span>
						</span>
						<span class="mt-0.5 block text-xs text-[#5F6B78]">{{ n.nota }} · {{ tanggal(n.tanggal) }}</span>
						<span class="mt-2 flex justify-between gap-2 text-xs">
							<span>{{ info(n) }}</span>
							<span class="whitespace-nowrap font-semibold text-[#8A3A28]">{{ __("s.d. {0}", [tanggal(n.batas)]) }}</span>
						</span>
					</button>
					<h2 v-if="ditolak.length" class="mt-2 px-1 text-[13px] font-semibold">{{ __("Tidak bisa diretur") }}</h2>
					<button
						v-for="n in ditolak"
						:key="n.nota"
						type="button"
						class="block w-full rounded-xl border border-[#DDE1E6] bg-[#ECEEF1] px-3.5 py-3 text-start text-[#4B5661]"
						data-test="retur-nota-ditolak"
						@click="sheet = n"
					>
						<span class="flex justify-between gap-2.5 font-semibold">
							<span class="min-w-0 break-words">{{ n.pelanggan }}</span>
							<span class="whitespace-nowrap">{{ rupiah(n.total) }}</span>
						</span>
						<span class="mt-0.5 block text-xs">{{ n.nota }} · {{ tanggal(n.tanggal) }}</span>
						<span class="mt-1.5 block text-[13px] font-semibold text-[#8F2C1A]">{{ n.tolak.pendek }}</span>
					</button>
				</template>
			</div>
		</template>

		<!-- ===== 2. Isi retur ===== -->
		<div v-else-if="view === 'isi'" class="flex flex-1 flex-col gap-3.5 px-3 pb-5 pt-3" data-test="retur-isi">
			<template v-if="loadingNota">
				<SkeletonBlock height="44px" radius="12px" />
				<SkeletonBlock height="180px" radius="12px" />
			</template>
			<div v-else-if="errorNota" class="rounded-xl bg-[#FDECEA] p-4 text-sm text-[#8A2A1B]" data-test="retur-error-nota">
				{{ errorNota }}
			</div>
			<template v-else-if="nota">
				<div class="px-1">
					<div class="text-base font-semibold">{{ nota.pelanggan }}</div>
					<div class="text-xs text-[#5F6B78]">{{ nota.nota }} · {{ tanggal(nota.tanggal) }} · {{ info(nota) }}</div>
				</div>
				<div class="overflow-hidden rounded-xl border border-gray-200 bg-white">
					<div
						v-for="(b, i) in nota.barang"
						:key="b.baris"
						class="px-3.5 py-3"
						:class="i ? 'border-t border-[#ECEEF1]' : ''"
						data-test="retur-barang"
					>
						<div class="text-sm font-semibold">{{ b.nama }}</div>
						<div class="mt-1 flex items-center justify-between gap-2.5">
							<div class="min-w-0 text-xs text-[#5F6B78]">
								<div>
									{{ b.bonus ? __("Bonus promo") : rupiah(b.harga) }} ·
									{{ __("dibeli {0} {1}", [angka(b.dibeli), b.satuan]) }}
									<template v-if="b.sudah_retur"> · {{ __("sudah diretur {0}", [angka(b.sudah_retur)]) }}</template>
								</div>
								<div v-if="b.add_on">{{ __("Add on ikut kembali") }}</div>
								<div v-if="b.alasan" class="font-medium text-[#8F2C1A]" data-test="barang-alasan">{{ b.alasan }}</div>
							</div>
							<div v-if="b.sisa > 0" class="flex flex-shrink-0 items-center rounded-[10px] border border-gray-300">
								<button
									type="button"
									class="h-11 w-11 text-xl disabled:text-gray-300"
									:aria-label="__('Kurangi {0}', [b.nama])"
									:disabled="!(qty[b.baris] > 0)"
									data-test="qty-kurang"
									@click="ubah(b, (qty[b.baris] || 0) - 1)"
								>
									−
								</button>
								<input
									:value="angka(qty[b.baris] || 0)"
									:inputmode="b.bulat ? 'numeric' : 'decimal'"
									class="h-11 w-12 border-0 bg-transparent p-0 text-center text-base font-bold focus:ring-0"
									:aria-label="__('Jumlah retur {0}', [b.nama])"
									data-test="qty"
									@focus="$event.target.select()"
									@change="ketik(b, $event)"
								/>
								<button
									type="button"
									class="h-11 w-11 text-xl text-[#B83A23] disabled:text-gray-300"
									:aria-label="__('Tambah {0}', [b.nama])"
									:disabled="(qty[b.baris] || 0) >= b.sisa"
									data-test="qty-tambah"
									@click="ubah(b, (qty[b.baris] || 0) + 1)"
								>
									+
								</button>
							</div>
						</div>
						<div v-if="pesanQty[b.baris]" class="mt-1.5 text-xs font-medium text-[#8F2C1A]" role="alert" data-test="qty-pesan">
							{{ pesanQty[b.baris] }}
						</div>
					</div>
				</div>
				<div>
					<h2 class="mb-2 px-1 text-[13px] font-semibold">{{ __("Alasan retur") }}</h2>
					<div class="flex flex-wrap gap-2">
						<button
							v-for="a in nota.alasan"
							:key="a"
							type="button"
							class="min-h-[44px] rounded-full border px-3.5 text-[13px] font-medium"
							:class="a === alasan ? 'border-[#DC4C31] bg-[#FBEDEA] text-[#B83A23]' : 'border-gray-300 bg-white'"
							:aria-pressed="a === alasan"
							data-test="retur-alasan"
							@click="alasan = a"
						>
							{{ a }}
						</button>
					</div>
				</div>
				<div>
					<h2 class="mb-2 px-1 text-[13px] font-semibold">{{ __("Foto barang bersama orang yang membawanya") }}</h2>
					<div v-if="foto" class="relative h-44 overflow-hidden rounded-xl bg-gray-200" data-test="retur-foto">
						<img :src="fotoUrl" class="h-full w-full object-cover" :alt="__('Foto retur')" />
						<label class="absolute bottom-2.5 right-2.5 flex min-h-[44px] cursor-pointer items-center rounded-[10px] bg-white px-3.5 text-sm font-semibold">
							{{ __("Ambil ulang") }}
							<input type="file" accept="image/*" capture="environment" class="sr-only" @change="pilihFoto" />
						</label>
					</div>
					<label
						v-else
						class="flex h-32 w-full cursor-pointer flex-col items-center justify-center gap-1.5 rounded-xl border-[1.5px] border-dashed border-[#DC4C31] bg-[#FBEDEA] text-sm font-semibold text-[#8A3A28]"
					>
						<MobileIcon name="camera" class="h-7 w-7" />
						<span>{{ __("Ambil foto") }}</span>
						<span class="text-xs font-normal">{{ __("Wajah dan barang harus terlihat") }}</span>
						<input
							type="file"
							accept="image/*"
							capture="environment"
							class="sr-only"
							data-test="retur-input-foto"
							@change="pilihFoto"
						/>
					</label>
				</div>
			</template>
		</div>

		<!-- ===== 3. Periksa ===== -->
		<div v-else-if="view === 'periksa'" class="flex flex-1 flex-col gap-3 px-3 pb-5 pt-3" data-test="retur-periksa">
			<div class="rounded-2xl bg-[#36414C] p-4 text-white">
				<div class="text-[13px] text-[#DDE1E6]">{{ __("Saldo yang diterima pelanggan") }}</div>
				<div class="text-[30px] font-bold leading-[38px]" data-test="retur-saldo">{{ rupiah(hitung.saldo) }}</div>
				<div class="text-[13px] text-[#DDE1E6]">{{ nota.pelanggan }}</div>
			</div>
			<dl class="rounded-xl border border-gray-200 bg-white px-3.5 py-1 text-sm">
				<div v-for="(r, i) in rincian" :key="i" class="flex justify-between gap-3 py-2.5" :class="[i ? 'border-t border-[#ECEEF1]' : '', r.tebal ? 'font-bold' : '']">
					<dt>{{ r.nama }}</dt>
					<dd class="whitespace-nowrap">{{ r.nilai }}</dd>
				</div>
			</dl>
			<dl class="rounded-xl border border-gray-200 bg-white px-3.5 py-1 text-sm">
				<div v-for="(r, i) in keterangan" :key="r.nama" class="flex justify-between gap-4 py-2.5" :class="i ? 'border-t border-[#ECEEF1]' : ''">
					<dt class="text-[#5F6B78]">{{ r.nama }}</dt>
					<dd class="text-end font-medium">{{ r.nilai }}</dd>
				</div>
			</dl>
			<div
				v-for="p in peringatan"
				:key="p.judul"
				class="rounded-xl bg-[#FFF4DB] px-3.5 py-3 text-[#6B4700]"
				data-test="retur-peringatan"
			>
				<div class="text-sm font-semibold">{{ p.judul }}</div>
				<div class="mt-0.5 text-[13px]">{{ p.isi }}</div>
			</div>
		</div>

		<!-- ===== Berhasil ===== -->
		<div v-else class="flex flex-1 flex-col gap-4 px-4 pb-5 pt-7" data-test="retur-selesai">
			<div class="flex flex-col items-center text-center">
				<MobileIcon name="check-circle" class="h-14 w-14 text-[#1F6B3A]" />
				<h2 class="mt-3 text-xl font-bold">{{ __("Retur tersimpan") }}</h2>
				<div class="mt-0.5 text-sm text-[#5F6B78]">{{ hasil.name }}</div>
			</div>
			<dl class="rounded-xl border border-gray-200 bg-white px-3.5 py-1 text-sm">
				<div v-for="(r, i) in ringkas" :key="r.nama" class="flex justify-between gap-4 py-2.5" :class="i ? 'border-t border-[#ECEEF1]' : ''">
					<dt class="text-[#5F6B78]">{{ r.nama }}</dt>
					<dd class="text-end font-semibold">{{ r.nilai }}</dd>
				</div>
			</dl>
			<p v-if="hasil.saldo > 0" class="px-1 text-[13px] text-[#5F6B78]">
				{{ __("Beri tahu pelanggan: saldo dipakai saat belanja berikutnya di kasir, tidak bisa diuangkan.") }}
			</p>
			<button
				type="button"
				class="min-h-[48px] rounded-xl border border-gray-300 bg-white text-sm font-semibold"
				data-test="retur-cetak"
				@click="cetak"
			>
				{{ __("Cetak nota retur") }}
			</button>
			<div v-if="hasil.cacat" class="rounded-xl bg-[#FFF4DB] p-3.5 text-[#6B4700]" data-test="retur-cacat">
				<div class="text-sm font-semibold">{{ __("Pisahkan barang yang cacat") }}</div>
				<div class="mt-0.5 text-[13px]">{{ __("Di sistem barang ini masih terhitung stok yang bisa dijual.") }}</div>
				<button
					v-if="bisaReturSupplier"
					type="button"
					class="mt-3 min-h-[44px] w-full rounded-[10px] border border-[#B58A2E] bg-white text-sm font-semibold"
					data-test="retur-supplier"
					@click="$emit('retur-supplier')"
				>
					{{ __("Ajukan Retur Supplier") }}
				</button>
			</div>
		</div>

		<!-- ===== Tombol bawah ===== -->
		<div
			v-if="!offline && tombol"
			class="sticky bottom-0 z-10 border-t border-gray-200 bg-white px-4 pb-3 pt-2.5"
		>
			<div v-if="pesanBawah" class="mb-2 text-center text-[13px] text-[#8F2C1A]" role="status" data-test="retur-petunjuk">
				{{ pesanBawah }}
			</div>
			<button
				type="button"
				class="min-h-[48px] w-full rounded-xl text-[15px] font-semibold"
				:class="mati ? 'bg-[#DDE1E6] text-[#5A6672]' : 'bg-[#B83A23] text-white'"
				:disabled="mati"
				data-test="retur-lanjut"
				@click="lanjut"
			>
				{{ tombol }}
			</button>
		</div>

		<BottomSheet
			:model-value="Boolean(sheet)"
			test-prefix="retur-tolak"
			labelledby="retur-tolak-judul"
			@update:model-value="sheet = null"
		>
			<template v-if="sheet">
				<h2 id="retur-tolak-judul" class="text-lg font-bold">{{ __("Nota ini tidak bisa diretur") }}</h2>
				<div class="mt-0.5 text-[13px] text-[#5F6B78]">{{ sheet.pelanggan }} · {{ rupiah(sheet.total) }}</div>
				<p class="mb-4 mt-3.5 text-[15px] leading-[22px]" data-test="retur-tolak-pesan">{{ sheet.tolak.pesan }}</p>
				<button
					type="button"
					class="min-h-[48px] w-full rounded-xl bg-[#B83A23] text-[15px] font-semibold text-white"
					data-test="retur-mengerti"
					@click="sheet = null"
				>
					{{ __("Mengerti") }}
				</button>
			</template>
		</BottomSheet>
	</div>
</template>

<script setup>
import BottomSheet from "@/components/mobile/BottomSheet.vue"
import MobileIcon from "@/components/mobile/MobileIcon.vue"
import SkeletonBlock from "@/components/mobile/SkeletonBlock.vue"
import { daftarNota, pratinjauRetur, rincianNota, simpanRetur } from "@/components/mobile/retur/returApi"
import { kompresFoto } from "@/utils/kompresFoto"
import { computed, onBeforeUnmount, onMounted, ref, watch } from "vue"

const props = defineProps({
	offline: Boolean,
	bisaReturSupplier: Boolean,
})
const emit = defineEmits(["title", "retur-supplier", "selesai"])

const view = ref("cari")
const cari = ref("")
const daftar = ref([])
const loading = ref(true)
const error = ref("")
const sheet = ref(null)

const nota = ref(null)
const loadingNota = ref(false)
const errorNota = ref("")
const qty = ref({})
const pesanQty = ref({})
const alasan = ref("")
const foto = ref(null)
const fotoUrl = ref("")
const memprosesFoto = ref(false)

const hitung = ref(null)
const hasil = ref(null)
const sibuk = ref(false)
const pesanGagal = ref("")
// One key per filled-in form: saving again after a lost connection returns the same return.
let kunci = ""
let seq = 0
let timer = null

const boleh = computed(() => daftar.value.filter((n) => !n.tolak))
const ditolak = computed(() => daftar.value.filter((n) => n.tolak))

const rupiah = (n) => `Rp${Math.round(Number(n) || 0).toLocaleString("id-ID")}`
const angka = (n) => Number(n || 0).toLocaleString("id-ID", { maximumFractionDigits: 3 })
const tanggal = (t) =>
	new Date(`${t}T00:00:00`).toLocaleDateString("id-ID", { weekday: "short", day: "numeric", month: "short" })

function info(n) {
	return [
		n.perusahaan,
		n.hutang > 0 ? __("Hutang {0}", [rupiah(n.hutang)]) : __("Lunas"),
		n.dari_pesanan ? __("Dari pesanan") : "",
		n.faktur_diminta ? __("Faktur diminta") : "",
	]
		.filter(Boolean)
		.join(" · ")
}

function pesanError(e, cadangan) {
	return e?.messages?.[0] || e?.message || cadangan
}

async function muat() {
	if (props.offline) return
	const id = ++seq
	loading.value = true
	error.value = ""
	try {
		const rows = await daftarNota(cari.value.trim())
		if (id === seq) daftar.value = rows || []
	} catch (e) {
		if (id === seq) error.value = pesanError(e, __("Daftar nota gagal dimuat. Periksa koneksi lalu coba lagi."))
	} finally {
		if (id === seq) loading.value = false
	}
}
onMounted(muat)
watch(cari, () => {
	clearTimeout(timer)
	timer = setTimeout(muat, 350)
})
watch(
	() => props.offline,
	(off) => {
		if (!off && !daftar.value.length) muat()
	}
)

function gantiFoto(file) {
	if (fotoUrl.value) URL.revokeObjectURL(fotoUrl.value)
	foto.value = file
	fotoUrl.value = file ? URL.createObjectURL(file) : ""
}
onBeforeUnmount(() => {
	clearTimeout(timer)
	gantiFoto(null)
})

async function bukaNota(n) {
	view.value = "isi"
	nota.value = null
	errorNota.value = ""
	qty.value = {}
	pesanQty.value = {}
	alasan.value = ""
	pesanGagal.value = ""
	hitung.value = null
	hasil.value = null
	gantiFoto(null)
	kunci = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`
	loadingNota.value = true
	const id = ++seq
	try {
		const data = await rincianNota(n.nota)
		if (id === seq) nota.value = data
	} catch (e) {
		if (id === seq) errorNota.value = pesanError(e, __("Nota gagal dimuat. Kembali lalu pilih lagi."))
	} finally {
		if (id === seq) loadingNota.value = false
	}
}

function ubah(b, nilai) {
	let baru = Number(nilai)
	let pesan = ""
	if (!Number.isFinite(baru) || baru < 0) baru = 0
	if (b.bulat && !Number.isInteger(baru)) {
		baru = Math.floor(baru)
		pesan = __("{0} harus angka bulat.", [b.satuan])
	}
	if (baru > b.sisa) {
		baru = b.sisa
		pesan = __("Paling banyak {0} {1} yang bisa diretur.", [angka(b.sisa), b.satuan])
	}
	qty.value = { ...qty.value, [b.baris]: Math.round(baru * 1000) / 1000 }
	pesanQty.value = { ...pesanQty.value, [b.baris]: pesan }
	pesanGagal.value = ""
}

// Indonesian input: "2,5" and "2.5" both mean two and a half.
function ketik(b, event) {
	ubah(b, String(event.target.value).trim().replace(",", ".") || 0)
	event.target.value = angka(qty.value[b.baris])
}

async function pilihFoto(event) {
	const file = event.target.files?.[0]
	event.target.value = ""
	if (!file) return
	if (!file.type.startsWith("image/")) {
		pesanGagal.value = __("Berkas itu bukan foto. Ambil foto barang bersama orang yang membawanya.")
		return
	}
	memprosesFoto.value = true
	pesanGagal.value = ""
	try {
		gantiFoto(await kompresFoto(file))
	} finally {
		memprosesFoto.value = false
	}
}

const dipilih = computed(() => Object.fromEntries(Object.entries(qty.value).filter(([, n]) => n > 0)))
const petunjuk = computed(() => {
	if (view.value !== "isi" || !nota.value) return ""
	if (!nota.value.barang.some((b) => b.sisa > 0)) return __("Tidak ada barang yang bisa diretur di nota ini.")
	if (!Object.keys(dipilih.value).length) return __("Pilih jumlah barang yang diretur")
	if (!alasan.value) return __("Pilih alasan retur")
	if (memprosesFoto.value) return __("Menyiapkan foto...")
	if (!foto.value) return __("Ambil foto barang bersama orangnya")
	return ""
})
const pesanBawah = computed(() => pesanGagal.value || petunjuk.value)
const mati = computed(() => sibuk.value || Boolean(petunjuk.value))
const tombol = computed(() => {
	if (view.value === "isi") return nota.value ? (sibuk.value ? __("Menghitung...") : __("Lanjut periksa")) : ""
	if (view.value === "periksa") return sibuk.value ? __("Menyimpan...") : __("Simpan retur")
	return view.value === "selesai" ? __("Selesai") : ""
})

const rincian = computed(() => {
	const h = hitung.value
	const rows = h.barang.map((b) => ({ nama: `${angka(b.qty)} × ${b.nama}`, nilai: rupiah(b.nilai) }))
	if (h.diskon) rows.push({ nama: __("Bagian diskon nota"), nilai: `−${rupiah(h.diskon)}` })
	if (h.ppn) rows.push({ nama: __("PPN"), nilai: rupiah(h.ppn) })
	if (h.potong_hutang) rows.push({ nama: __("Memotong hutang nota"), nilai: `−${rupiah(h.potong_hutang)}` })
	rows.push({ nama: __("Jadi saldo"), nilai: rupiah(h.saldo), tebal: true })
	return rows
})
const keterangan = computed(() => [
	{ nama: __("Nota asal"), nilai: nota.value.nota },
	{ nama: __("Alasan"), nilai: alasan.value },
	{ nama: __("Barang masuk"), nilai: hitung.value.gudang },
	{ nama: __("Foto"), nilai: __("Sudah ada") },
])
const peringatan = computed(() => {
	const h = hitung.value
	const rows = []
	if (h.faktur_dibatalkan)
		rows.push({
			judul: __("Permintaan faktur pajak akan batal"),
			isi: __("Bila pelanggan masih mau faktur untuk sisa barangnya, faktur harus diminta lagi."),
		})
	if (h.potong_hutang)
		rows.push({
			judul: __("Hutang nota menjadi {0}", [rupiah(nota.value.hutang - h.potong_hutang)]),
			isi: __("Nota ini masih berhutang {0}, jadi nilai retur memotong hutang dulu.", [rupiah(nota.value.hutang)]),
		})
	if (h.pesanan === "kembali")
		rows.push({
			judul: __("Barang kembali jadi belum terkirim"),
			isi: __("Pesanannya belum selesai. Barang bisa ditarik lagi di kasir dan dibayar dengan saldo."),
		})
	if (h.pesanan === "selesai")
		rows.push({
			judul: __("Pesanan tetap selesai"),
			isi: __("Barang tidak ditagih kirim lagi. Penggantinya dibuat sebagai penjualan baru."),
		})
	return rows
})
const ringkas = computed(() => {
	const h = hasil.value
	const rows = [
		{ nama: __("Pelanggan"), nilai: h.pelanggan },
		{ nama: __("Saldo bertambah"), nilai: rupiah(h.saldo) },
	]
	if (h.potong_hutang) rows.push({ nama: __("Hutang berkurang"), nilai: rupiah(h.potong_hutang) })
	rows.push({ nama: __("Barang masuk"), nilai: h.gudang })
	return rows
})

async function lanjut() {
	if (mati.value) return
	if (view.value === "selesai") {
		emit("selesai")
		return
	}
	sibuk.value = true
	pesanGagal.value = ""
	try {
		if (view.value === "isi") {
			hitung.value = await pratinjauRetur(nota.value.nota, dipilih.value)
			view.value = "periksa"
		} else {
			hasil.value = await simpanRetur({
				nota: nota.value.nota,
				baris: dipilih.value,
				alasan: alasan.value,
				kunci,
				foto: foto.value,
			})
			view.value = "selesai"
		}
	} catch (e) {
		pesanGagal.value = pesanError(e, __("Retur gagal diproses. Coba lagi."))
	} finally {
		sibuk.value = false
	}
}

function cetak() {
	const params = new URLSearchParams({ doctype: "Sales Invoice", name: hasil.value.name, trigger_print: "1" })
	window.open(`/printview?${params}`, "_blank")
}

const title = computed(
	() => ({ cari: __("Retur barang"), isi: __("Isi retur"), periksa: __("Periksa retur") })[view.value] || __("Retur barang")
)
watch(title, (value) => emit("title", value), { immediate: true })

// Header back: one step back inside the page. false = leave the page.
function back() {
	if (sibuk.value) return true
	pesanGagal.value = ""
	if (view.value === "periksa") {
		view.value = "isi"
		return true
	}
	if (view.value === "isi") {
		view.value = "cari"
		muat()
		return true
	}
	return false
}
defineExpose({ back, view })
</script>
