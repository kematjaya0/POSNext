<template>
	<div class="flex flex-1 flex-col gap-3" data-test="tinta-unggah">
		<!-- ===== Langkah 1-3 ===== -->
		<template v-if="!t.preview">
			<section class="flex flex-col gap-2.5 rounded-xl border border-gray-200 bg-white p-4">
				<h2 class="flex items-center gap-2.5 text-[15px] font-bold">
					<span class="flex h-6 w-6 items-center justify-center rounded-full bg-[#DC4C31] text-xs text-white">1</span>
					{{ __("Mesin") }}
				</h2>
				<label class="flex flex-col gap-1 text-[13px] text-[#5F6B78]">
					{{ __("Format file") }}
					<select
						v-model="t.pilihan"
						class="h-12 rounded-xl border border-gray-300 bg-white pe-8 ps-3 text-[15px] text-[#36414C]"
						data-test="pilih-format"
					>
						<option value="" disabled>{{ __("Pilih format") }}</option>
						<option v-for="opsi in t.pilihanFormat" :key="opsi.value" :value="opsi.value">{{ opsi.label }}</option>
					</select>
				</label>
				<p v-if="!t.pilihanFormat.length && !t.loadingList" class="text-xs text-[#7A5200]">
					{{ __("Belum ada tinta add on yang tercatat di cabang ini.") }}
				</p>
				<div v-if="t.pilihan" class="flex items-center justify-between gap-2">
					<p class="text-xs text-[#5F6B78]" data-test="info-satuan">
						<template v-if="t.format === MANUAL">{{ __("Template isian: satu baris per job per tinta.") }}</template>
						<template v-else-if="t.selectedFormat?.satuan_mesin">
							{{ __("Angka tinta dalam satuan") }}
							<b class="text-[#36414C]">{{ t.selectedFormat.satuan_mesin }}</b>
						</template>
						<template v-else>{{ __("Satuan tinta brand ini belum diatur. Minta admin mengisi Pengaturan Tinta.") }}</template>
					</p>
					<a
						v-if="t.brandTemplate !== null"
						:href="t.templateUrl"
						class="flex min-h-[44px] flex-shrink-0 items-center gap-1 text-[13px] font-semibold text-[#B83A23]"
						data-test="download-template"
					>
						<FeatherIcon name="download" class="h-4 w-4" />
						{{ __("Unduh contoh") }}
					</a>
				</div>
			</section>

			<section class="flex flex-col gap-2.5 rounded-xl border border-gray-200 bg-white p-4">
				<h2 class="flex items-center gap-2.5 text-[15px] font-bold">
					<span class="flex h-6 w-6 items-center justify-center rounded-full bg-[#DC4C31] text-xs text-white">2</span>
					{{ __("Hari & gudang") }}
				</h2>
				<div class="grid grid-cols-2 gap-2">
					<label class="flex min-w-0 flex-col gap-1 text-[13px] text-[#5F6B78]">
						{{ __("Tanggal") }}
						<input
							v-model="t.tanggal"
							type="date"
							:max="today()"
							class="h-12 w-full min-w-0 rounded-xl border border-gray-300 px-3 text-[15px] text-[#36414C]"
							data-test="tanggal"
						/>
					</label>
					<label class="flex min-w-0 flex-col gap-1 text-[13px] text-[#5F6B78]">
						{{ __("Gudang") }}
						<select
							v-model="t.warehouse"
							class="h-12 w-full min-w-0 truncate rounded-xl border border-gray-300 bg-white pe-8 ps-3 text-[15px] text-[#36414C]"
							data-test="gudang-upload"
						>
							<option v-for="wh in warehouses" :key="wh" :value="wh">{{ wh }}</option>
						</select>
					</label>
				</div>
			</section>

			<section class="flex flex-col gap-2.5 rounded-xl border border-gray-200 bg-white p-4">
				<h2 class="flex items-center gap-2.5 text-[15px] font-bold">
					<span class="flex h-6 w-6 items-center justify-center rounded-full bg-[#DC4C31] text-xs text-white">3</span>
					{{ __("File mesin") }}
				</h2>
				<label
					class="flex min-h-[96px] cursor-pointer flex-col items-center justify-center gap-1 rounded-xl border-[1.5px] border-dashed px-3 text-center active:bg-gray-50"
					:class="t.fileDipilih ? 'border-[#DC4C31] bg-[#FFF7F5]' : 'border-gray-300 bg-[#FAFBFC]'"
				>
					<FeatherIcon :name="t.fileDipilih ? 'file-text' : 'upload'" class="h-6 w-6 text-[#B83A23]" />
					<span class="break-all text-[15px] font-semibold" data-test="nama-file">
						{{ t.fileDipilih ? t.fileDipilih.name : __("Pilih file dari HP") }}
					</span>
					<span class="text-xs text-[#5F6B78]">
						{{ t.fileDipilih ? __("Ketuk untuk ganti file") : t.format === MANUAL ? ".xlsx, .csv" : ".xlsx, .xls, .csv" }}
					</span>
					<input
						:ref="(el) => (t.fileInput = el)"
						type="file"
						class="sr-only"
						:accept="t.format === MANUAL ? '.xlsx,.csv' : '.xlsx,.xls,.csv'"
						data-test="file"
						@change="t.onFileChosen"
					/>
				</label>
			</section>

			<p class="px-1 text-xs leading-relaxed text-[#5F6B78]">
				{{
					t.format === MANUAL
						? __("Satu baris per job per colorant: Kode Job, Nama Colorant (pilih dari daftar), Jumlah Kaleng, dan Qty dalam satuan di judul kolom.")
						: __("Upload sore saat closing, setelah semua penjualan hari ini masuk. Hanya job di tanggal itu yang diproses.")
				}}
				{{ __("Upload ini hanya riwayat pembanding. Stok tinta dipotong lewat Tuang Tinta yang disetujui Auditor.") }}
			</p>
			<p v-if="t.error" class="whitespace-pre-line rounded-xl bg-red-50 px-3 py-2 text-sm text-red-700" data-test="unggah-error">
				{{ t.error }}
			</p>

			<div class="sticky bottom-0 -mx-4 mt-auto border-t border-gray-200 bg-white px-4 py-3">
				<button
					type="button"
					class="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-[#DC4C31] text-base font-semibold text-white active:bg-[#B83A23] disabled:bg-gray-200 disabled:text-gray-500"
					:disabled="t.previewing || !t.bisaProses"
					:aria-busy="t.previewing"
					data-test="proses"
					@click="t.proses"
				>
					<MobileSpinner v-if="t.previewing" class="h-5 w-5" />
					{{ tombolBaca }}
				</button>
			</div>
		</template>

		<!-- ===== Periksa hasil ===== -->
		<template v-else>
			<p class="px-1 text-xs text-[#5F6B78]" data-test="hasil-format">
				{{ t.preview.format?.name }}
				<template v-if="t.preview.format?.versi">
					· {{ processLabel(t.preview.format) }} · {{ __("versi {0}", [t.preview.format.versi]) }}
				</template>
				<template v-if="t.preview.periode?.dari"> · {{ t.preview.periode.dari }} – {{ t.preview.periode.sampai }}</template>
			</p>

			<ul
				v-if="t.preview.errors?.length"
				class="flex flex-col gap-1 rounded-xl bg-red-50 px-4 py-3 text-sm text-red-700"
				data-test="hasil-errors"
			>
				<li v-for="message in t.preview.errors" :key="message">{{ message }}</li>
			</ul>

			<div v-if="counts" class="grid grid-cols-3 gap-2" data-test="hasil-angka">
				<div class="rounded-xl border border-gray-200 bg-white p-2.5">
					<div class="text-xl font-bold">{{ counts.baru }}</div>
					<div class="text-xs text-[#5F6B78]">{{ __("Job baru") }}</div>
				</div>
				<div class="rounded-xl border border-gray-200 bg-white p-2.5">
					<div class="text-xl font-bold">{{ counts.kaleng }}</div>
					<div class="text-xs text-[#5F6B78]">{{ __("Kaleng") }}</div>
				</div>
				<div v-if="counts.punya_hpp_mesin" class="rounded-xl border border-gray-200 bg-white p-2.5">
					<div class="truncate text-xl font-bold">{{ ringkas(counts.hpp_mesin_total) }}</div>
					<div class="text-xs text-[#5F6B78]">{{ __("HPP mesin (Rp)") }}</div>
				</div>
			</div>
			<p v-if="catatanAngka" class="px-1 text-xs text-[#5F6B78]" data-test="hasil-catatan">{{ catatanAngka }}</p>

			<template v-if="jobs.length">
				<div class="flex gap-2" role="tablist" :aria-label="__('Saring job')">
					<button
						v-for="item in saringan"
						:key="item.key"
						type="button"
						role="tab"
						:aria-selected="saring === item.key"
						:data-test="`saring-${item.key}`"
						class="min-h-[40px] rounded-full px-4 text-[13px]"
						:class="saring === item.key ? 'bg-[#36414C] font-semibold text-white' : 'border border-gray-300 bg-white text-[#36414C]'"
						@click="saring = item.key"
					>
						{{ item.label }}
					</button>
				</div>
				<ul class="divide-y divide-gray-100 overflow-hidden rounded-xl border border-gray-200 bg-white" data-test="hasil-job">
					<li v-if="!jobTampil.length" class="px-4 py-6 text-center text-sm text-[#5F6B78]">
						{{ __("Semua job cocok dengan nota.") }}
					</li>
					<li v-for="job in jobTampil" :key="job.no_job" class="flex flex-col gap-0.5 px-3 py-2.5" :data-test="`job-${job.no_job}`">
						<div class="flex items-center gap-2">
							<span class="flex-1 text-[15px] font-bold">{{ __("Job {0}", [job.no_job]) }}</span>
							<span class="rounded-full px-2.5 py-0.5 text-xs font-semibold" :class="pillJob(job.status_cocok)">
								{{ __(job.status_cocok) }}
							</span>
						</div>
						<span class="text-[13px]">{{ [job.warna, __("{0} kaleng", [job.kaleng]), job.waktu].filter(Boolean).join(" · ") }}</span>
						<span class="text-xs text-[#5F6B78]">
							{{ job.sales_invoice ? __("Nota {0}", [job.sales_invoice]) : __("Belum ada nota") }}
							<template v-if="counts?.punya_hpp_mesin && job.hpp_mesin != null"> · {{ __("HPP mesin {0}", [money(job.hpp_mesin)]) }}</template>
						</span>
					</li>
				</ul>
			</template>

			<div class="divide-y divide-gray-100 overflow-hidden rounded-xl border border-gray-200 bg-white">
				<details v-if="t.matchLegend.length" class="group">
					<summary class="flex min-h-[48px] cursor-pointer list-none items-center gap-2 px-3 text-sm">
						<span class="flex-1">{{ __("Arti status") }}</span>
						<FeatherIcon name="chevron-down" class="h-4 w-4 text-gray-400 group-open:rotate-180" />
					</summary>
					<ul class="flex flex-col gap-1.5 px-3 pb-3 text-xs" data-test="keterangan-status">
						<li v-for="item in t.matchLegend" :key="item.status">
							<b>{{ __(item.status) }}</b> ({{ item.count }}): {{ __(item.text) }}
						</li>
					</ul>
				</details>
				<details v-if="t.preview.rows?.length" class="group" data-test="hasil-tinta">
					<summary class="flex min-h-[48px] cursor-pointer list-none items-center gap-2 px-3 text-sm">
						<span class="flex-1">{{ __("Rincian tinta") }}</span>
						<span v-if="masalahTinta" class="rounded-full bg-[#FFF4DB] px-2 text-xs font-semibold text-[#7A5200]">
							{{ __("{0} perlu dicek", [masalahTinta]) }}
						</span>
						<span class="text-[13px] text-[#5F6B78]">{{ t.preview.rows.length }}</span>
						<FeatherIcon name="chevron-down" class="h-4 w-4 text-gray-400 group-open:rotate-180" />
					</summary>
					<ul class="divide-y divide-gray-50 px-3 pb-2">
						<li v-for="row in t.preview.rows" :key="row.row_no" class="py-2 text-[13px]">
							<div class="flex items-start gap-2">
								<span class="min-w-0 flex-1">
									<span class="block font-medium">{{ row.item_name || row.item_code || row.kode || "-" }}</span>
									<span class="block text-xs text-[#5F6B78]">{{ [row.kode, row.item_code].filter(Boolean).join(" · ") }}</span>
								</span>
								<span class="text-end">
									<span class="block font-semibold">{{ row.qty === null || row.qty === false ? "-" : `${row.qty} ${row.stock_uom || ""}` }}</span>
									<span v-if="row.jumlah_mesin != null" class="block text-xs text-[#5F6B78]">
										{{ row.jumlah_mesin }} {{ row.satuan_mesin || "" }}
									</span>
								</span>
							</div>
							<p
								v-for="message in row.messages"
								:key="message"
								class="mt-0.5 text-xs"
								:class="row.status === 'error' ? 'text-red-700' : 'text-[#B45309]'"
							>
								{{ message }}
							</p>
						</li>
					</ul>
				</details>
				<details v-if="t.preview.nota_kurang?.length" class="group">
					<summary class="flex min-h-[48px] cursor-pointer list-none items-center gap-2 px-3 text-sm">
						<span class="flex-1">{{ __("Nota belum terpenuhi") }}</span>
						<span class="text-[13px] text-[#5F6B78]">{{ t.preview.nota_kurang.length }}</span>
						<FeatherIcon name="chevron-down" class="h-4 w-4 text-gray-400 group-open:rotate-180" />
					</summary>
					<ul class="flex flex-col gap-1.5 px-3 pb-3 text-xs">
						<li v-for="nota in t.preview.nota_kurang" :key="nota.sales_invoice">
							<b>{{ nota.sales_invoice }}</b> · {{ nota.no_job }} · {{ __("qty {0}, terisi {1}", [nota.qty, nota.kaleng]) }}
						</li>
					</ul>
				</details>
				<details v-if="t.preview.nota_tanpa_job?.length" class="group">
					<summary class="flex min-h-[48px] cursor-pointer list-none items-center gap-2 px-3 text-sm">
						<span class="flex-1">{{ __("Nota tanpa job di file") }}</span>
						<span class="text-[13px] text-[#5F6B78]">{{ t.preview.nota_tanpa_job.length }}</span>
						<FeatherIcon name="chevron-down" class="h-4 w-4 text-gray-400 group-open:rotate-180" />
					</summary>
					<ul class="flex flex-col gap-1.5 px-3 pb-3 text-xs">
						<li v-for="nota in t.preview.nota_tanpa_job" :key="nota.no_job">
							<b>{{ nota.sales_invoice }}</b> · {{ nota.no_job }} · {{ nota.item_code }} · {{ nota.posting_date }}
						</li>
					</ul>
				</details>
				<details v-if="t.preview.sheet?.columns?.length" class="group" data-test="hasil-sheet">
					<summary class="flex min-h-[48px] cursor-pointer list-none items-center gap-2 px-3 text-sm">
						<span class="flex-1">{{ __("Isi file yang dibaca") }}</span>
						<span class="text-[13px] text-[#5F6B78]">{{ __("{0} baris", [t.preview.sheet.rows.length]) }}</span>
						<FeatherIcon name="chevron-down" class="h-4 w-4 text-gray-400 group-open:rotate-180" />
					</summary>
					<!-- Raw file view: the only place that scrolls sideways, inside its own box -->
					<div class="mx-3 mb-3 overflow-x-auto rounded-lg border border-gray-200 text-xs">
						<table class="border-collapse whitespace-nowrap" data-test="sheet">
							<tbody>
								<tr>
									<th class="border border-gray-200 bg-gray-100 px-2 py-1"></th>
									<th
										v-for="column in t.preview.sheet.columns"
										:key="column.huruf"
										class="border border-gray-200 bg-gray-100 px-2 py-1 font-medium text-gray-500"
									>
										{{ column.huruf }}
									</th>
								</tr>
								<tr>
									<td class="border border-gray-200 bg-gray-100 px-2 py-1"></td>
									<td
										v-for="column in t.preview.sheet.columns"
										:key="column.huruf"
										class="border border-gray-200 bg-green-50 px-2 py-1 font-semibold"
									>
										{{ column.peran.join(", ") }}
									</td>
								</tr>
								<tr>
									<td class="border border-gray-200 bg-gray-100 px-2 py-1 text-center text-gray-500">
										{{ t.preview.sheet.baris_header }}
									</td>
									<td v-for="column in t.preview.sheet.columns" :key="column.huruf" class="border border-gray-200 px-2 py-1 font-semibold">
										{{ column.header }}
									</td>
								</tr>
								<tr v-for="row in t.preview.sheet.rows" :key="row.row_no">
									<td class="border border-gray-200 bg-gray-100 px-2 py-1 text-center text-gray-500">{{ row.row_no }}</td>
									<td v-for="(cell, index) in row.cells" :key="index" class="border border-gray-200 px-2 py-1 align-top">
										<div class="whitespace-pre">{{ String(cell.nilai ?? "").trim() }}</div>
										<div v-if="cell.hasil" class="whitespace-pre text-[11px] text-gray-500">→ {{ cell.hasil }}</div>
									</td>
								</tr>
							</tbody>
						</table>
					</div>
				</details>
			</div>

			<p v-if="t.error" class="whitespace-pre-line rounded-xl bg-red-50 px-3 py-2 text-sm text-red-700" data-test="unggah-error">
				{{ t.error }}
			</p>

			<div class="sticky bottom-0 -mx-4 mt-auto flex flex-col gap-2 border-t border-gray-200 bg-white px-4 py-3">
				<ul v-if="!t.preview.can_submit && t.preview.alasan?.length" class="flex flex-col gap-0.5 text-xs text-red-700" data-test="alasan">
					<li v-for="reason in t.preview.alasan" :key="reason">{{ reason }}</li>
				</ul>
				<div class="grid grid-cols-[1fr_2fr] gap-2">
					<button
						type="button"
						class="min-h-[48px] rounded-xl border border-gray-300 bg-white text-[15px] text-[#36414C] active:bg-gray-100"
						data-test="batal-hasil"
						@click="t.resetUpload"
					>
						{{ __("Batal") }}
					</button>
					<button
						type="button"
						class="flex min-h-[48px] items-center justify-center gap-2 rounded-xl bg-[#DC4C31] text-base font-semibold text-white active:bg-[#B83A23] disabled:bg-gray-200 disabled:text-gray-500"
						:disabled="!t.preview.can_submit || t.submitting"
						:aria-busy="t.submitting"
						data-test="ajukan-unggah"
						@click="t.submitUpload"
					>
						<MobileSpinner v-if="t.submitting" class="h-5 w-5" />
						{{ counts?.baru ? __("Ajukan {0} job", [counts.baru]) : __("Ajukan") }}
					</button>
				</div>
			</div>
		</template>
	</div>
</template>

<script setup>
import MobileSpinner from "@/components/mobile/MobileSpinner.vue"
import { MANUAL, money, processLabel, today } from "@/composables/usePemakaianTinta"
import { FeatherIcon } from "frappe-ui"
import { computed, ref, watch } from "vue"

// Phone upload (design boards TintaUnggah + TintaUnggahHasil): three numbered steps, then the
// result summarised, jobs that need checking first, details folded. `t` = reactive usePemakaianTinta().
const props = defineProps({
	t: { type: Object, required: true },
	warehouses: { type: Array, default: () => [] },
})

const PERLU_DICEK = ["Tanpa Nota", "Selisih Biaya"]
const saring = ref("cek")

const counts = computed(() => props.t.preview?.counts || null)
const jobs = computed(() => props.t.preview?.jobs || [])
const jumlahCek = computed(() => jobs.value.filter((job) => PERLU_DICEK.includes(job.status_cocok)).length)
const saringan = computed(() => [
	{ key: "cek", label: __("Perlu dicek · {0}", [jumlahCek.value]) },
	{ key: "semua", label: __("Semua · {0}", [jobs.value.length]) },
])
const jobTampil = computed(() =>
	saring.value === "cek" ? jobs.value.filter((job) => PERLU_DICEK.includes(job.status_cocok)) : jobs.value
)
const masalahTinta = computed(() => (props.t.preview?.rows || []).filter((row) => row.status !== "ok").length)
const catatanAngka = computed(() => {
	const c = counts.value
	if (!c) return ""
	return [
		c.sudah_diimpor ? __("{0} sudah pernah diunggah", [c.sudah_diimpor]) : "",
		c.di_luar_periode ? __("{0} di luar periode", [c.di_luar_periode]) : "",
		c.sebelum_mulai ? __("{0} sebelum tanggal hitung", [c.sebelum_mulai]) : "",
		c.penyesuaian ? __("{0} penyesuaian", [c.penyesuaian]) : "",
	]
		.filter(Boolean)
		.join(" · ")
})
const tombolBaca = computed(() => {
	if (!props.t.pilihan) return __("Baca file · pilih format dulu")
	if (!props.t.fileDipilih) return __("Baca file · pilih file dulu")
	return __("Baca file")
})

// New result: show what needs checking, or everything when nothing does.
watch(
	() => props.t.preview,
	() => {
		saring.value = jumlahCek.value ? "cek" : "semua"
	}
)

function pillJob(status) {
	if (PERLU_DICEK.includes(status)) return "bg-[#FFF4DB] text-[#7A5200]"
	if (status === "Cocok") return "bg-[#E3F4E8] text-[#1F6B3A]"
	return "bg-gray-100 text-[#36414C]"
}

// 412345.5 -> "412rb", 1250000 -> "1,25jt": the tile is narrow; the exact amount is in each job.
function ringkas(value) {
	const n = Number(value || 0)
	if (n >= 1e6) return `${(n / 1e6).toLocaleString("id-ID", { maximumFractionDigits: 2 })}jt`
	if (n >= 1e3) return `${Math.round(n / 1e3).toLocaleString("id-ID")}rb`
	return money(n)
}
</script>
