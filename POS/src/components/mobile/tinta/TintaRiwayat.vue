<template>
	<div class="flex flex-1 flex-col gap-3 pb-4" data-test="tinta-riwayat">
		<div class="flex gap-2">
			<button
				type="button"
				class="flex min-h-[44px] min-w-0 flex-1 items-center gap-2 rounded-xl border border-gray-300 bg-white px-3 text-start text-sm active:bg-gray-50"
				data-test="buka-saring"
				@click="saringBuka = true"
			>
				<FeatherIcon name="filter" class="h-4 w-4 flex-shrink-0" />
				<span class="min-w-0 flex-1 truncate">{{ ringkasSaring }}</span>
				<span class="text-[13px] font-semibold text-[#B83A23]">{{ __("Ubah") }}</span>
			</button>
			<button
				type="button"
				class="flex h-11 w-11 flex-shrink-0 items-center justify-center rounded-xl border border-gray-300 bg-white active:bg-gray-50"
				:aria-label="__('Muat ulang')"
				:aria-busy="t.loadingList"
				data-test="muat-ulang"
				@click="t.loadUploads"
			>
				<MobileSpinner v-if="t.loadingList" />
				<FeatherIcon v-else name="refresh-cw" class="h-4 w-4" />
			</button>
		</div>

		<p v-if="t.historyError" class="whitespace-pre-line rounded-xl bg-red-50 px-3 py-2 text-sm text-red-700" data-test="riwayat-error">
			{{ t.historyError }}
		</p>

		<template v-if="t.loadingList && !t.uploads.length">
			<SkeletonBlock v-for="n in 3" :key="n" height="112px" radius="12px" />
		</template>
		<p v-else-if="!t.uploads.length" class="py-8 text-center text-sm text-[#5F6B78]" data-test="riwayat-kosong">
			{{ __("Belum ada upload untuk gudang dan filter ini.") }}
		</p>

		<article
			v-for="upload in t.uploads"
			:key="upload.name"
			class="overflow-hidden rounded-xl border border-gray-200 bg-white"
			data-test="riwayat-item"
		>
			<div class="flex flex-col gap-1 px-4 py-3">
				<div class="flex items-start gap-2">
					<span class="min-w-0 flex-1 text-[15px] font-bold">
						{{ periode(upload) }} · {{ brandLabel(upload.brand || "") }}
					</span>
					<span class="whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-semibold" :class="PILL[upload.status] || PILL.lain">
						{{ __(upload.status) }}
					</span>
				</div>
				<span class="text-[13px]">{{ isi(upload) }}</span>
				<span class="text-xs text-[#7B8591]">{{ upload.name }}</span>
				<span v-if="upload.alasan_tolak" class="text-xs text-red-700">{{ upload.alasan_tolak }}</span>
			</div>

			<div v-if="t.detail?.name === upload.name" class="border-t border-gray-100 px-4 py-2 text-[13px]" data-test="riwayat-detail">
				<p v-if="!t.detail.jobs.length" class="py-2 text-[#5F6B78]">
					{{
						t.detail.status === "Dibatalkan"
							? __("Upload ini sudah dibatalkan, jadi tidak ada job yang tercatat.")
							: __("Tidak ada job di upload ini.")
					}}
				</p>
				<ul v-else class="divide-y divide-gray-50">
					<li v-for="job in t.detail.jobs" :key="job.no_job" class="py-2">
						<div class="flex items-center gap-2">
							<span class="flex-1 font-semibold">{{ __("Job {0}", [job.no_job]) }}</span>
							<span class="text-xs" :class="WARNA_COCOK[job.status_cocok] || 'text-[#5F6B78]'">{{ __(job.status_cocok || "-") }}</span>
						</div>
						<div class="text-xs text-[#5F6B78]">
							{{ [job.warna, __("{0} kaleng", [job.kaleng]), job.waktu, job.sales_invoice].filter(Boolean).join(" · ") }}
						</div>
					</li>
				</ul>
				<div v-if="t.detail.tinta.length" class="mt-2 border-t border-gray-100 pt-2" data-test="riwayat-tinta">
					<div class="mb-1 text-xs font-semibold uppercase tracking-wide text-[#5F6B78]">{{ __("Tinta") }}</div>
					<div
						v-for="row in t.detail.tinta"
						:key="`${row.kode}-${row.item_code}-${row.faktor}`"
						class="flex items-center gap-2 py-1"
					>
						<span class="min-w-0 flex-1">{{ row.item_name || row.item_code }}</span>
						<span class="whitespace-nowrap font-semibold">{{ row.jumlah_mesin }} {{ row.satuan_mesin || "" }}</span>
						<span class="w-14 text-end text-xs text-[#5F6B78]">{{ __("{0} job", [row.jobs]) }}</span>
					</div>
				</div>
			</div>

			<div v-if="bisaLihat(upload) || upload.can_cancel" class="flex border-t border-gray-100">
				<button
					v-if="bisaLihat(upload)"
					type="button"
					class="flex min-h-[44px] flex-1 items-center justify-center gap-2 text-sm font-semibold text-[#B83A23] active:bg-gray-50"
					:aria-expanded="t.detail?.name === upload.name"
					data-test="riwayat-buka"
					@click="t.toggleDetail(upload.name)"
				>
					<MobileSpinner v-if="t.detailLoading === upload.name" />
					{{ t.detail?.name === upload.name ? __("Tutup") : __("Lihat isi") }}
				</button>
				<button
					v-if="upload.can_cancel"
					type="button"
					class="flex min-h-[44px] flex-1 items-center justify-center gap-2 border-s border-gray-100 text-sm text-[#36414C] active:bg-gray-50"
					:disabled="t.cancelling === upload.name"
					:aria-busy="t.cancelling === upload.name"
					data-test="riwayat-batal"
					@click="t.cancelUpload(upload)"
				>
					<MobileSpinner v-if="t.cancelling === upload.name" />
					{{ __("Batalkan") }}
				</button>
			</div>
		</article>

		<BottomSheet v-model="saringBuka" test-prefix="saring-riwayat">
			<div class="flex flex-col gap-3 pb-2">
				<h2 class="text-base font-bold">{{ __("Saring riwayat") }}</h2>
				<label v-if="warehouses.length > 1" class="flex flex-col gap-1 text-[13px] text-[#5F6B78]">
					{{ __("Gudang") }}
					<select v-model="t.warehouse" class="h-12 rounded-xl border border-gray-300 bg-white pe-8 ps-3 text-[15px] text-[#36414C]">
						<option v-for="wh in warehouses" :key="wh" :value="wh">{{ wh }}</option>
					</select>
				</label>
				<div class="grid grid-cols-2 gap-2">
					<label class="flex min-w-0 flex-col gap-1 text-[13px] text-[#5F6B78]">
						{{ __("Dari") }}
						<input v-model="t.riwayatDari" type="date" class="h-12 w-full min-w-0 rounded-xl border border-gray-300 px-3 text-[15px] text-[#36414C]" data-test="riwayat-dari" />
					</label>
					<label class="flex min-w-0 flex-col gap-1 text-[13px] text-[#5F6B78]">
						{{ __("Sampai") }}
						<input v-model="t.riwayatSampai" type="date" class="h-12 w-full min-w-0 rounded-xl border border-gray-300 px-3 text-[15px] text-[#36414C]" data-test="riwayat-sampai" />
					</label>
				</div>
				<label class="flex flex-col gap-1 text-[13px] text-[#5F6B78]">
					{{ __("Brand") }}
					<select v-model="t.riwayatBrand" class="h-12 rounded-xl border border-gray-300 bg-white pe-8 ps-3 text-[15px] text-[#36414C]" data-test="riwayat-brand">
						<option :value="null">{{ __("Semua brand") }}</option>
						<option v-for="name in t.semuaBrand" :key="name" :value="name">{{ brandLabel(name) }}</option>
					</select>
				</label>
				<div class="grid grid-cols-2 gap-2">
					<button type="button" class="min-h-[48px] rounded-xl border border-gray-300 bg-white text-[15px]" data-test="saring-hapus" @click="hapusSaring">
						{{ __("Hapus saringan") }}
					</button>
					<button type="button" class="min-h-[48px] rounded-xl bg-[#DC4C31] text-[15px] font-semibold text-white" data-test="saring-tutup" @click="saringBuka = false">
						{{ __("Tampilkan") }}
					</button>
				</div>
			</div>
		</BottomSheet>
	</div>
</template>

<script setup>
import BottomSheet from "@/components/mobile/BottomSheet.vue"
import MobileSpinner from "@/components/mobile/MobileSpinner.vue"
import SkeletonBlock from "@/components/mobile/SkeletonBlock.vue"
import { brandLabel } from "@/composables/usePemakaianTinta"
import { FeatherIcon } from "frappe-ui"
import { computed, ref } from "vue"

// Phone Riwayat (design board TintaRiwayat): one filter button (sheet), one card per upload.
const props = defineProps({
	t: { type: Object, required: true },
	warehouses: { type: Array, default: () => [] },
})

const PILL = {
	Diajukan: "bg-[#FFF4DB] text-[#7A5200]",
	Tercatat: "bg-[#FFF4DB] text-[#7A5200]",
	Memproses: "bg-[#FFF4DB] text-[#7A5200]",
	"Ada Pending": "bg-[#FFF4DB] text-[#7A5200]",
	Selesai: "bg-[#E3F4E8] text-[#1F6B3A]",
	Ditolak: "bg-[#FBE4E0] text-[#8F2C1A]",
	Gagal: "bg-[#FBE4E0] text-[#8F2C1A]",
	lain: "bg-gray-100 text-[#5F6B78]",
}
const WARNA_COCOK = { "Tanpa Nota": "text-[#B45309]", "Selisih Biaya": "text-[#B45309]", Cocok: "text-[#1F6B3A]" }

const saringBuka = ref(false)

const ringkasSaring = computed(() => {
	const t = props.t
	const bagian = []
	if (props.warehouses.length > 1) bagian.push(t.warehouse)
	bagian.push(t.riwayatDari || t.riwayatSampai ? `${tgl(t.riwayatDari) || "…"} – ${tgl(t.riwayatSampai) || "…"}` : __("Semua tanggal"))
	bagian.push(t.riwayatBrand === null ? __("Semua brand") : brandLabel(t.riwayatBrand))
	return bagian.join(" · ")
})

function tgl(value) {
	if (!value) return ""
	return new Date(`${value}T00:00:00`).toLocaleDateString("id-ID", { day: "numeric", month: "short" })
}

function periode(upload) {
	return upload.periode_dari === upload.periode_sampai
		? tgl(upload.periode_dari)
		: `${tgl(upload.periode_dari)} – ${tgl(upload.periode_sampai)}`
}

function isi(upload) {
	const bagian = [
		upload.sumber === "File Mesin"
			? __("{0} job mesin", [upload.rows])
			: upload.sumber === "Template Global"
				? __("{0} job · template global", [upload.rows])
				: __("{0} tinta", [upload.rows]),
	]
	if (upload.pending) bagian.push(__("{0} pending", [upload.pending]))
	return bagian.join(" · ")
}

function bisaLihat(upload) {
	return ["File Mesin", "Template Global"].includes(upload.sumber)
}

function hapusSaring() {
	props.t.riwayatDari = ""
	props.t.riwayatSampai = ""
	props.t.riwayatBrand = null
	saringBuka.value = false
}
</script>
