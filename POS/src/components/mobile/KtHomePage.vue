<template>
	<div class="flex flex-col gap-4 p-4" data-test="kt-home">
		<ShiftLamaNotice v-if="shiftLama" :shift="shiftLama" @tutup="emit('tutup-shift-lama')" />

		<p v-if="offline" class="rounded-lg bg-amber-50 p-3 text-sm text-amber-800" data-test="offline">
			{{ __("Kas Kecil hanya bisa dibuka saat online.") }}
		</p>
		<template v-else-if="loading && !cabang.length">
			<div class="skeleton-on-dark rounded-2xl bg-[#36414C] p-4" data-test="home-skeleton" aria-hidden="true">
				<SkeletonBlock height="12px" width="50%" />
				<SkeletonBlock class="mt-3" height="36px" width="65%" />
				<SkeletonBlock class="mt-2" height="12px" width="35%" />
				<div class="mt-4 flex gap-2">
					<SkeletonBlock height="44px" radius="8px" />
					<SkeletonBlock height="44px" radius="8px" />
				</div>
			</div>
		</template>
		<p v-else-if="error" class="rounded-lg bg-red-50 p-3 text-sm text-red-700" data-test="error">
			{{ error }}
		</p>

		<section
			v-for="cab in cabang"
			:key="cab.warehouse_group"
			class="rounded-2xl bg-[#36414C] p-4 text-white"
			data-test="kas-card"
		>
			<div class="flex items-center justify-between gap-2 text-xs text-white/70">
				<span>{{ __("Kas Kecil") }} · {{ cab.label || cab.warehouse_group }}</span>
				<span data-test="status">{{ cab.status }}</span>
			</div>

			<template v-if="cab.periode">
				<div class="mt-3 text-xs text-white/70">{{ __("Seharusnya di tangan") }}</div>
				<div class="text-3xl font-bold" data-test="saldo">
					Rp {{ nf.format(cab.saldo_seharusnya || 0) }}
				</div>
				<div class="mt-1 text-xs text-white/70">
					{{ __("Plafon") }} Rp {{ nf.format(cab.plafon || 0) }}
				</div>
			</template>
			<p v-else class="mt-3 text-sm" data-test="no-fund">
				{{ __("Belum ada dana kas kecil. Dana diberikan oleh bagian keuangan.") }}
			</p>

			<div class="mt-4 flex gap-2">
				<button
					type="button"
					class="min-h-[44px] flex-1 rounded-lg bg-[#DC4C31] px-3 text-sm font-semibold text-white disabled:opacity-60"
					:disabled="offline"
					data-action="catat"
					@click="emit('open-kaskecil')"
				>
					{{ __("Catat pengeluaran") }}
				</button>
				<button
					type="button"
					class="min-h-[44px] flex-1 rounded-lg border border-white/40 px-3 text-sm font-semibold text-white disabled:opacity-60"
					:disabled="offline"
					data-action="periode"
					@click="emit('open-kaskecil')"
				>
					{{ __("Lihat periode") }}
				</button>
			</div>
		</section>

		<section class="flex flex-col gap-3" data-test="perlu-kerja">
			<h2 class="px-1 text-sm font-semibold">{{ __("Perlu Anda kerjakan") }}</h2>

			<div v-if="persetujuanRows.length">
				<h3 class="mb-1 px-1 text-xs font-semibold uppercase tracking-wide text-[#5F6B78]">
					{{ __("Persetujuan") }}
				</h3>
				<div class="divide-y divide-gray-100 overflow-hidden rounded-xl border border-gray-200 bg-white">
					<button
						v-for="row in persetujuanRows"
						:key="row.key"
						type="button"
						class="flex min-h-[52px] w-full items-center gap-3 px-4 text-start active:bg-gray-50"
						data-test="putuskan-row"
						@click="emit('open-setujui', row.key)"
					>
						<span class="flex-1 text-sm font-medium">{{ row.label }}</span>
						<span class="min-w-[20px] rounded-full bg-[#C53030] px-1.5 text-center text-xs leading-5 text-white">
							{{ row.jumlah }}
						</span>
						<MobileIcon name="chevron-right" class="h-4 w-4 flex-shrink-0 text-gray-400" />
					</button>
				</div>
			</div>

			<div v-if="lainRows.length">
				<h3 class="mb-1 px-1 text-xs font-semibold uppercase tracking-wide text-[#5F6B78]">
					{{ __("Pekerjaan lain") }}
				</h3>
				<div class="divide-y divide-gray-100 overflow-hidden rounded-xl border border-gray-200 bg-white">
					<button
						v-for="row in lainRows"
						:key="row.key"
						type="button"
						class="flex min-h-[52px] w-full items-center gap-3 px-4 text-start active:bg-gray-50"
						:data-test="`lain-${row.key}`"
						@click="bukaLain(row)"
					>
						<span class="flex-1 text-sm font-medium">{{ row.label }}</span>
						<span class="min-w-[20px] rounded-full bg-[#C53030] px-1.5 text-center text-xs leading-5 text-white">
							{{ row.jumlah }}
						</span>
						<MobileIcon
							v-if="isLuar(row)"
							name="external-link"
							class="h-4 w-4 flex-shrink-0 text-gray-400"
							data-test="tab-baru"
						/>
						<MobileIcon v-else name="chevron-right" class="h-4 w-4 flex-shrink-0 text-gray-400" />
					</button>
				</div>
			</div>

			<p
				v-if="!persetujuanRows.length && !lainRows.length"
				class="rounded-xl border border-gray-200 bg-white p-4 text-sm text-[#5F6B78]"
				data-test="putuskan-kosong"
			>
				{{ __("Tidak ada yang perlu Anda kerjakan.") }}
			</p>
		</section>

		<section class="flex flex-col gap-2">
			<button
				type="button"
				class="min-h-[48px] rounded-xl bg-[#B83A23] px-4 text-sm font-semibold text-white"
				data-action="buat-pesanan"
				@click="emit('buat-pesanan')"
			>
				{{ salesOrder ? __("Buat Sales Order") : __("Buat pesanan") }}
			</button>
			<p class="px-1 text-center text-xs text-[#5F6B78]">
				{{ __("Pembayaran diselesaikan kasir.") }}
			</p>
		</section>
	</div>
</template>

<script setup>
import { isDeskLink } from "@/utils/deskLink"
import MobileIcon from "@/components/mobile/MobileIcon.vue"
import ShiftLamaNotice from "@/components/mobile/ShiftLamaNotice.vue"
import SkeletonBlock from "@/components/mobile/SkeletonBlock.vue"
import { useTopProgress } from "@/composables/useTopProgress"
import { call } from "@/utils/apiWrapper"
import { computed, onMounted, ref, watch } from "vue"

const props = defineProps({
	/** Kepala Toko: the button makes a Sales Order */
	salesOrder: Boolean,
	// { total, jenis: [{ key, label, jumlah }] } from nextend.persetujuan.ringkasan
	persetujuan: { type: Object, default: () => ({ total: 0, jenis: [] }) },
	// Pertanyaan auditor dan tindak lanjut yang menunggu user ini
	kasus: { type: Number, default: 0 },
	offline: { type: Boolean, default: false },
	// Own cashier shift that is still open: { name, pos_profile }
	shiftLama: { type: Object, default: null },
})
const emit = defineEmits([
	"open-kaskecil",
	"open-setujui",
	"open-pesanan-cek",
	"open-tinting",
	"open-kasus",
	"buat-pesanan",
	"tutup-shift-lama",
])

const progress = useTopProgress()
const nf = new Intl.NumberFormat("id-ID")
const cabang = ref([])
const loading = ref(false)
const error = ref("")

const lain = ref([])

const persetujuanRows = computed(() =>
	(props.persetujuan?.jenis || []).filter((row) => row.jumlah > 0),
)
// Dana dari keuangan sudah ada di konteks Kas Kecil yang dimuat di atas, jadi tidak diminta lagi.
const danaMenunggu = computed(() =>
	cabang.value.reduce((sum, cab) => sum + (cab.mutasi_menunggu?.length || 0), 0),
)
const lainRows = computed(() => {
	const rows = lain.value.filter((row) => row.jumlah > 0 && !isDeskLink(row.tujuan || ""))
	if (props.kasus > 0) {
		rows.push({ key: "kasus", label: __("Pertanyaan auditor"), jumlah: props.kasus, tujuan: "pos:kasus" })
	}
	if (danaMenunggu.value > 0 && !props.offline) {
		rows.push({
			key: "dana_kas_kecil",
			label: __("Dana kas kecil dari keuangan menunggu diterima"),
			jumlah: danaMenunggu.value,
			tujuan: "pos:kaskecil",
		})
	}
	return rows
})

const isLuar = (row) => String(row.tujuan || "").startsWith("/")

function bukaLain(row) {
	if (isLuar(row)) window.open(row.tujuan, "_blank")
	else if (row.tujuan === "pos:kaskecil") emit("open-kaskecil")
	else if (row.tujuan === "pos:tinting") emit("open-tinting")
	else if (row.tujuan === "pos:kasus") emit("open-kasus")
	else if (row.tujuan === "pos:so_perlu_dicek") emit("open-pesanan-cek", row.kode || "")
}

async function loadLain() {
	if (props.offline) return
	try {
		const data = await call("nextend.pekerjaan_kt.pekerjaan_lain")
		lain.value = Array.isArray(data) ? data : []
	} catch {
		// Daftar ini pelengkap: gagal dimuat tidak boleh mengganggu Beranda.
	}
}

async function load() {
	if (props.offline) return
	loadLain()
	loading.value = true
	error.value = ""
	progress.start()
	try {
		cabang.value = (await call("nextend.kas_kecil.get_context"))?.cabang || []
	} catch (err) {
		error.value =
			err?.messages?.[0] || err?.message || __("Kas Kecil tidak bisa dimuat")
	} finally {
		loading.value = false
		progress.done()
	}
}

onMounted(load)
watch(() => props.offline, load)
// Antrean persetujuan berubah (event real-time/polling di halaman): hitungan lain ikut disegarkan.
watch(() => props.persetujuan?.total, loadLain)
defineExpose({ load })
</script>
