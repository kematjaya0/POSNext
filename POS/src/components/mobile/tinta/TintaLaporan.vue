<template>
	<div class="flex flex-1 flex-col gap-3 pb-4" data-test="tinta-laporan">
		<button
			type="button"
			class="flex min-h-[44px] items-center gap-2 rounded-xl border border-gray-300 bg-white px-3 text-start text-sm active:bg-gray-50"
			data-test="buka-saring"
			@click="saringBuka = true"
		>
			<FeatherIcon name="calendar" class="h-4 w-4 flex-shrink-0" />
			<span class="min-w-0 flex-1 truncate">{{ ringkasSaring }}</span>
			<span class="text-[13px] font-semibold text-[#B83A23]">{{ __("Ubah") }}</span>
		</button>

		<p v-if="t.reportError" class="whitespace-pre-line rounded-xl bg-red-50 px-3 py-2 text-sm text-red-700" data-test="laporan-error">
			{{ t.reportError }}
		</p>
		<template v-else-if="t.loadingReport && !t.report">
			<SkeletonBlock v-for="n in 2" :key="n" height="180px" radius="12px" />
		</template>
		<p v-else-if="t.report && !t.report.brands.length" class="py-8 text-center text-sm text-[#5F6B78]" data-test="laporan-kosong">
			{{ __("Belum ada pemakaian tinta yang diunggah pada periode ini.") }}
		</p>

		<article
			v-for="entry in t.report?.brands || []"
			:key="entry.brand"
			class="overflow-hidden rounded-xl border border-gray-200 bg-white"
			data-test="laporan-brand"
		>
			<div class="flex items-baseline gap-2 px-4 pb-2.5 pt-3">
				<h2 class="flex-1 text-base font-bold">{{ entry.brand }}</h2>
				<span class="text-[13px] text-[#5F6B78]">{{ __("{0} job · {1} kaleng", [entry.jobs, entry.kaleng]) }}</span>
			</div>
			<ul v-if="entry.tinta.length" class="border-t border-gray-100 px-4">
				<li
					v-for="row in entry.tinta"
					:key="`${row.kode}-${row.item_code}-${row.faktor}`"
					class="flex min-h-[52px] items-center gap-3 border-b border-gray-50 py-1.5 last:border-0"
				>
					<span class="min-w-0 flex-1">
						<span class="block text-sm font-medium">{{ row.item_name || row.item_code }}</span>
						<span class="block text-xs text-[#5F6B78]">{{ [row.kode, __("{0} job", [row.jobs])].filter(Boolean).join(" · ") }}</span>
					</span>
					<span class="text-end">
						<span class="block whitespace-nowrap text-[15px] font-bold">{{ row.qty_stok }} {{ row.stock_uom || "" }}</span>
						<span class="block whitespace-nowrap text-xs text-[#5F6B78]">{{ row.jumlah_mesin }} {{ row.satuan_mesin || "" }}</span>
					</span>
				</li>
			</ul>
			<p v-else class="border-t border-gray-100 px-4 py-2.5 text-[13px] text-[#5F6B78]">
				{{ __("Tanpa rincian tinta: format brand ini hanya mencatat job.") }}
			</p>
			<details class="group border-t border-gray-100">
				<summary class="flex min-h-[46px] cursor-pointer list-none items-center justify-center gap-1.5 text-sm font-semibold text-[#B83A23]">
					{{ __("Daftar job ({0})", [entry.daftar_job_total]) }}
					<FeatherIcon name="chevron-down" class="h-4 w-4 group-open:rotate-180" />
				</summary>
				<ul class="divide-y divide-gray-50 px-4 pb-2 text-[13px]">
					<li v-for="job in entry.daftar_job" :key="job.no_job" class="py-2">
						<div class="flex items-center gap-2">
							<span class="flex-1 font-semibold">{{ __("Job {0}", [job.no_job]) }}</span>
							<span class="text-xs text-[#5F6B78]">{{ job.waktu }}</span>
						</div>
						<div class="text-xs text-[#5F6B78]">
							{{ [job.warna, __("{0} kaleng", [job.kaleng]), job.sales_invoice || __("Belum ada nota"), job.impor].filter(Boolean).join(" · ") }}
						</div>
					</li>
				</ul>
			</details>
		</article>

		<BottomSheet v-model="saringBuka" test-prefix="saring-laporan">
			<div class="flex flex-col gap-3 pb-2">
				<h2 class="text-base font-bold">{{ __("Periode laporan") }}</h2>
				<label v-if="warehouses.length > 1" class="flex flex-col gap-1 text-[13px] text-[#5F6B78]">
					{{ __("Gudang") }}
					<select v-model="t.warehouse" class="h-12 rounded-xl border border-gray-300 bg-white pe-8 ps-3 text-[15px] text-[#36414C]">
						<option v-for="wh in warehouses" :key="wh" :value="wh">{{ wh }}</option>
					</select>
				</label>
				<div class="grid grid-cols-2 gap-2">
					<label class="flex min-w-0 flex-col gap-1 text-[13px] text-[#5F6B78]">
						{{ __("Dari") }}
						<input v-model="t.reportDari" type="date" class="h-12 w-full min-w-0 rounded-xl border border-gray-300 px-3 text-[15px] text-[#36414C]" data-test="laporan-dari" />
					</label>
					<label class="flex min-w-0 flex-col gap-1 text-[13px] text-[#5F6B78]">
						{{ __("Sampai") }}
						<input v-model="t.reportSampai" type="date" class="h-12 w-full min-w-0 rounded-xl border border-gray-300 px-3 text-[15px] text-[#36414C]" data-test="laporan-sampai" />
					</label>
				</div>
				<label class="flex flex-col gap-1 text-[13px] text-[#5F6B78]">
					{{ __("Brand") }}
					<select v-model="t.reportBrand" class="h-12 rounded-xl border border-gray-300 bg-white pe-8 ps-3 text-[15px] text-[#36414C]" data-test="laporan-brand-pilih">
						<option value="">{{ __("Semua brand") }}</option>
						<option v-for="name in t.reportBrands" :key="name" :value="name">{{ name }}</option>
					</select>
				</label>
				<button
					type="button"
					class="min-h-[48px] rounded-xl bg-[#DC4C31] text-[15px] font-semibold text-white"
					data-test="laporan-tampilkan"
					@click="tampilkan"
				>
					{{ __("Tampilkan") }}
				</button>
			</div>
		</BottomSheet>
	</div>
</template>

<script setup>
import BottomSheet from "@/components/mobile/BottomSheet.vue"
import SkeletonBlock from "@/components/mobile/SkeletonBlock.vue"
import { FeatherIcon } from "frappe-ui"
import { computed, onMounted, ref, watch } from "vue"

// Phone Laporan (design board TintaLaporan): period button (sheet), one card per brand,
// one row per tinta, job list folded.
const props = defineProps({
	t: { type: Object, required: true },
	warehouses: { type: Array, default: () => [] },
})

const saringBuka = ref(false)

const ringkasSaring = computed(() => {
	const t = props.t
	const bagian = []
	if (props.warehouses.length > 1) bagian.push(t.warehouse)
	bagian.push(t.reportDari === t.reportSampai ? tgl(t.reportDari) : `${tgl(t.reportDari)} – ${tgl(t.reportSampai)}`)
	bagian.push(t.reportBrand || __("Semua brand"))
	return bagian.join(" · ")
})

// Warehouse changed elsewhere (Riwayat) clears the report: load it again.
onMounted(() => {
	if (!props.t.report) props.t.loadReport()
})
watch(
	() => props.t.warehouse,
	() => props.t.loadReport()
)

function tgl(value) {
	if (!value) return "…"
	return new Date(`${value}T00:00:00`).toLocaleDateString("id-ID", { day: "numeric", month: "short", year: "numeric" })
}

function tampilkan() {
	saringBuka.value = false
	props.t.loadReport()
}
</script>
