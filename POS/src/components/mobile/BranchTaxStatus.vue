<template>
	<section class="mobile-queue-page flex flex-col gap-3 p-4 text-sm" data-test="branch-tax-status" :aria-busy="loading">
		<p class="text-sm text-[#5F6B78]">{{ __("Pantau faktur pajak yang diminta untuk nota cabang. Data diperbarui saat halaman dibuka atau tombol Perbarui ditekan.") }}</p>
		<form class="grid grid-cols-2 gap-3" role="search" @submit.prevent="applyFilters">
			<label class="col-span-2 flex min-w-0 flex-col gap-1 text-sm font-medium">
				{{ __("Cari nota atau pelanggan") }}
				<input v-model="filters.search" type="search" maxlength="140" class="min-h-11 min-w-0 rounded-xl border border-gray-200 bg-white px-3" />
			</label>
			<label class="col-span-2 flex min-w-0 flex-col gap-1 text-sm font-medium">
				{{ __("Status pajak") }}
				<select v-model="filters.status" class="min-h-11 rounded-xl border border-gray-200 bg-white px-3">
					<option value="">{{ __("Semua status") }}</option>
					<option v-for="status in statuses" :key="status" :value="status">{{ __(status) }}</option>
				</select>
			</label>
			<label class="flex min-w-0 flex-col gap-1 text-sm font-medium">{{ __("Tanggal nota dari") }}<input v-model="filters.from_date" type="date" class="min-h-11 w-full min-w-0 rounded-xl border border-gray-200 bg-white px-2" /></label>
			<label class="flex min-w-0 flex-col gap-1 text-sm font-medium">{{ __("Sampai") }}<input v-model="filters.to_date" type="date" class="min-h-11 w-full min-w-0 rounded-xl border border-gray-200 bg-white px-2" /></label>
			<button type="submit" :disabled="loading" class="col-span-2 min-h-11 rounded-xl bg-[#B83A23] px-4 text-sm font-semibold text-white disabled:opacity-50">{{ __("Perbarui") }}</button>
		</form>
		<p v-if="branch" class="text-xs text-[#5F6B78]">{{ __("Cabang") }}: {{ branch }}</p>
		<p v-if="error" role="alert" class="rounded-xl bg-red-50 p-3 text-sm text-red-700">{{ error }}</p>
		<p v-if="loading" role="status" class="text-sm text-[#5F6B78]">{{ __("Memuat status pajak…") }}</p>
		<p v-else-if="!error && !rows.length" class="py-6 text-center text-sm text-[#5F6B78]">{{ __("Tidak ada faktur pajak yang cocok dengan pencarian ini.") }}</p>
		<ul v-if="rows.length" class="flex flex-col gap-3">
			<li v-for="row in rows" :key="row.name" :data-invoice="row.name" class="min-w-0 rounded-xl border border-gray-200 bg-white p-3">
				<div class="flex flex-wrap items-center justify-between gap-2">
					<strong class="min-w-0 flex-1 break-all text-sm">{{ row.name }}</strong>
					<span class="inline-flex shrink-0 items-center rounded-full px-2 py-1 text-xs font-semibold" :class="statusClasses[row.status] || 'bg-gray-100 text-gray-700'">{{ __(row.status) }}</span>
				</div>
				<p class="mt-2 break-words text-sm font-semibold">{{ row.customer_name }}</p>
				<p class="mt-1 break-words text-xs text-[#5F6B78]">{{ date(row.posting_date) }} · {{ row.company }}</p>
				<dl class="mt-3 space-y-2 text-sm">
					<div class="flex flex-wrap items-center justify-between gap-2"><dt class="text-[#5F6B78]">{{ __("Total transaksi") }}</dt><dd class="font-semibold">{{ formatCurrency(row.grand_total, row.currency) }}</dd></div>
					<div v-if="row.no_seri"><dt class="text-xs text-[#5F6B78]">{{ __("Nomor seri faktur") }}</dt><dd class="break-all">{{ row.no_seri }}</dd></div>
					<div v-if="row.dikirim_pada"><dt class="text-xs text-[#5F6B78]">{{ __("Masuk antrean email") }}</dt><dd>{{ date(row.dikirim_pada) }}</dd></div>
				</dl>
				<p class="mt-3 text-xs text-[#5F6B78]">{{ __(statusHints[row.status] || "") }}</p>
				<div v-if="row.status === 'Dikembalikan' && row.alasan" class="mt-3 rounded-lg bg-red-50 p-3 text-sm text-red-800"><strong>{{ __("Alasan dikembalikan") }}</strong><p class="mt-1 whitespace-pre-line break-words">{{ row.alasan }}</p></div>
			</li>
		</ul>
		<button v-if="hasMore" type="button" :disabled="loading" class="min-h-11 rounded-xl border border-gray-200 bg-white px-4 text-sm font-semibold disabled:opacity-50" @click="load(true)">{{ __("Muat lagi") }}</button>
	</section>
</template>

<script setup>
import { onUnmounted, reactive, ref, watch } from "vue"
import { call } from "@/utils/apiWrapper"
import { formatCurrency } from "@/utils/currency"

const props = defineProps({ posProfile: { type: String, default: "" } })
const statuses = ["Diminta", "Dikembalikan", "Terbit", "Terkirim"]
const statusClasses = {
	Diminta: "bg-amber-100 text-amber-800", Dikembalikan: "bg-red-100 text-red-800",
	Terbit: "bg-blue-100 text-blue-800", Terkirim: "bg-green-100 text-green-800",
}
const statusHints = {
	Diminta: "Menunggu konsultan menerbitkan faktur pajak.",
	Dikembalikan: "Ada data yang perlu diperbaiki. Hubungi kasir atau staf terkait dengan menyebut nomor nota.",
	Terbit: "Faktur sudah diterbitkan; email belum masuk antrean kirim.",
	Terkirim: "Email faktur sudah masuk antrean kirim, belum berarti diterima pelanggan.",
}
const filters = reactive({ search: "", status: "", from_date: "", to_date: "" })
let applied = { ...filters }, request = 0
const rows = ref([]), loading = ref(false), error = ref(""), hasMore = ref(false), branch = ref("")
const date = value => {
	if (!value) return "—"
	const text = String(value), [year, month, day] = text.slice(0, 10).split("-")
	return `${day}-${month}-${year}${text.length > 10 ? ` ${text.slice(11, 16)}` : ""}`
}
function applyFilters() {
	if (filters.from_date && filters.to_date && filters.from_date > filters.to_date) {
		error.value = __("Tanggal awal tidak boleh melewati tanggal akhir.")
		return
	}
	applied = { ...filters }
	load()
}
async function load(more = false) {
	const id = ++request, offset = more ? rows.value.length : 0
	if (!more) { rows.value = []; hasMore.value = false; branch.value = "" }
	loading.value = true
	error.value = ""
	try {
		const result = await call("nextend.tax_status.get_status", { pos_profile: props.posProfile, ...applied, offset })
		if (id !== request) return
		rows.value = more ? [...rows.value, ...result.rows] : result.rows
		hasMore.value = result.has_more
		branch.value = result.branch_label || ""
	} catch (e) {
		if (id === request) error.value = e?.messages?.[0] || e?.message || __("Status pajak belum bisa dimuat. Tekan Perbarui untuk mencoba lagi.")
	} finally {
		if (id === request) loading.value = false
	}
}
watch(() => props.posProfile, () => load(), { immediate: true })
onUnmounted(() => { request++ })
</script>
