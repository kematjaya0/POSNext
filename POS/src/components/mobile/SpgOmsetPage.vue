<template>
	<div class="flex flex-col gap-3 p-4" data-test="spg-omset-page">
		<!-- Hari ini | Minggu ini | Bulan ini -->
		<div class="flex rounded-xl bg-gray-100 p-1" role="tablist" data-test="omset-periods">
			<button
				v-for="option in PERIODS"
				:key="option.key"
				type="button"
				role="tab"
				:data-period="option.key"
				:aria-selected="period === option.key"
				class="min-h-[40px] flex-1 rounded-lg text-sm font-semibold"
				:class="period === option.key ? 'bg-white text-[#36414C] shadow-sm' : 'text-[#5F6B78]'"
				@click="choosePeriod(option.key)"
			>
				{{ option.label }}
			</button>
		</div>

		<!-- Stepper for week / month, back link for a day opened from them -->
		<div v-if="period !== 'day'" class="flex items-center justify-between" data-test="omset-stepper">
			<button
				type="button"
				class="h-11 w-11 rounded-xl border border-[#ECEEF1] bg-white text-lg text-[#36414C]"
				data-action="prev"
				:aria-label="__('Sebelumnya')"
				@click="step(-1)"
			>
				‹
			</button>
			<span class="text-sm font-semibold">{{ rangeLabel }}</span>
			<button
				type="button"
				class="h-11 w-11 rounded-xl border border-[#ECEEF1] bg-white text-lg text-[#36414C] disabled:opacity-40"
				data-action="next"
				:disabled="isCurrentRange"
				:aria-label="__('Berikutnya')"
				@click="step(1)"
			>
				›
			</button>
		</div>
		<button
			v-else-if="backTo"
			type="button"
			class="self-start text-sm font-semibold text-[#B83A23] underline"
			data-test="omset-back"
			@click="goBack"
		>
			‹ {{ backTo.period === "week" ? __("Kembali ke minggu") : __("Kembali ke bulan") }}
		</button>

		<div
			v-if="error"
			class="whitespace-pre-line rounded-xl bg-red-50 px-3 py-2 text-sm text-red-700"
			data-test="omset-error"
		>
			{{ error }}
			<button type="button" class="mt-1 block font-semibold underline" @click="load">
				{{ __("Coba lagi") }}
			</button>
		</div>

		<div v-else-if="loading && !data" class="flex flex-col gap-3" aria-hidden="true">
			<SkeletonBlock height="150px" radius="12px" />
			<SkeletonBlock height="64px" radius="12px" />
			<SkeletonBlock height="64px" radius="12px" />
		</div>

		<p
			v-else-if="data && !data.sales_person"
			class="py-8 text-center text-sm text-[#5F6B78]"
			data-test="omset-unlinked"
		>
			{{
				__(
					"Akun Anda belum terhubung ke Sales Person, jadi omset belum bisa dihitung. Minta admin menghubungkannya."
				)
			}}
		</p>

		<template v-else-if="data">
			<section class="rounded-2xl bg-[#B83A23] p-4 text-white" data-test="omset-summary">
				<p class="text-xs opacity-80">{{ summaryRange }}</p>
				<p class="mt-1 text-3xl font-extrabold" data-test="omset-total">
					{{ formatCurrency(data.net_total, shownCurrency) }}
				</p>
				<p class="text-xs opacity-80">{{ __("Tanpa pajak, sudah dikurangi retur") }}</p>
				<div class="mt-3 grid grid-cols-3 gap-2">
					<div class="rounded-lg bg-white/15 px-2 py-1.5 text-center">
						<p class="text-lg font-bold" data-test="tile-invoice">{{ data.invoice_count }}</p>
						<p class="text-[11px] opacity-90">{{ __("Sales Invoice") }}</p>
					</div>
					<div class="rounded-lg bg-white/15 px-2 py-1.5 text-center">
						<p class="text-lg font-bold" data-test="tile-retur">{{ data.return_count }}</p>
						<p class="text-[11px] opacity-90">{{ __("Retur") }}</p>
					</div>
					<div class="rounded-lg bg-white/15 px-2 py-1.5 text-center">
						<p class="text-lg font-bold" data-test="tile-third">{{ thirdTile.value }}</p>
						<p class="text-[11px] opacity-90">{{ thirdTile.label }}</p>
					</div>
				</div>
			</section>

			<!-- Day view -->
			<template v-if="period === 'day'">
				<article
					v-for="order in data.pending_orders"
					:key="order.name"
					class="rounded-2xl border border-[#F3D9A4] bg-[#FFF8E6] p-4"
					data-test="omset-pending"
				>
					<div class="flex items-start justify-between gap-2">
						<div class="min-w-0">
							<p class="truncate text-[15px] font-semibold">
								{{ order.customer_name || order.customer || __("Tanpa pelanggan") }}
							</p>
							<p class="text-xs text-[#5F6B78]">
								{{ order.name }} · {{ order.total_qty }} {{ __("barang") }}
							</p>
						</div>
						<div class="shrink-0 text-end">
							<p class="text-[15px] font-semibold text-[#5F6B78]">
								{{ formatCurrency(order.grand_total, shownCurrency) }}
							</p>
							<span
								class="rounded-full bg-[#FFF4DB] px-2 py-0.5 text-[11px] font-semibold text-[#7A5200]"
								>{{ __("Menunggu kasir") }}</span
							>
						</div>
					</div>
				</article>

				<article
					v-for="invoice in data.invoices"
					:key="invoice.name"
					class="rounded-2xl border bg-white p-4"
					:class="invoice.is_return ? 'border-[#F1C2B8]' : 'border-[#ECEEF1]'"
					data-test="omset-invoice"
				>
					<div class="flex items-start justify-between gap-2">
						<div class="min-w-0">
							<p class="truncate text-[15px] font-semibold">
								{{ invoice.customer_name || __("Tanpa pelanggan") }}
							</p>
							<p class="text-xs text-[#5F6B78]">
								{{ timeOf(invoice.posting_time) }} ·
								{{
									invoice.custom_pos_order
										? __("Pesanan {0}", [invoice.custom_pos_order])
										: __("Dipilih kasir")
								}}
							</p>
						</div>
						<div class="shrink-0 text-end">
							<p
								class="text-[15px] font-semibold"
								:class="invoice.is_return ? 'text-[#C53030]' : ''"
								data-test="invoice-amount"
							>
								{{ formatCurrency(invoice.allocated_amount, shownCurrency) }}
							</p>
							<span
								class="rounded-full px-2 py-0.5 text-[11px] font-semibold"
								:class="
									invoice.is_return
										? 'bg-[#FBE4E0] text-[#8F2C1A]'
										: 'bg-[#E3F4E8] text-[#1F6B3A]'
								"
								data-test="invoice-tag"
								>{{ invoice.is_return ? __("Retur") : __("Lunas") }}</span
							>
						</div>
					</div>
				</article>

				<p
					v-if="!data.invoices.length && !data.pending_orders.length"
					class="py-6 text-center text-sm text-[#5F6B78]"
					data-test="omset-empty"
				>
					{{ __("Belum ada Sales Invoice hari ini.") }}
				</p>
			</template>

			<!-- Week / month: one card per day -->
			<template v-else>
				<button
					v-for="day in data.days"
					:key="day.date"
					type="button"
					class="rounded-2xl border border-[#ECEEF1] bg-white p-4 text-start"
					data-test="omset-day"
					:data-date="day.date"
					@click="openDay(day.date)"
				>
					<div class="flex items-center justify-between gap-2">
						<span class="text-sm font-semibold">{{ dayLabel(day.date) }}</span>
						<span
							class="text-[15px] font-semibold"
							:class="day.net_total < 0 ? 'text-[#C53030]' : ''"
							>{{ formatCurrency(day.net_total, shownCurrency) }}</span
						>
					</div>
					<div class="mt-2 h-2 rounded-full bg-gray-100">
						<div
							class="h-2 rounded-full bg-[#DC4C31]"
							data-test="day-bar"
							:style="{ width: barWidth(day) }"
						/>
					</div>
					<p class="mt-1 text-xs text-[#5F6B78]">
						{{ day.invoice_count }} {{ __("Sales Invoice") }}
						<template v-if="day.return_count">
							· {{ day.return_count }} {{ __("Retur") }}</template
						>
					</p>
				</button>
				<p
					v-if="!data.days.length"
					class="py-6 text-center text-sm text-[#5F6B78]"
					data-test="omset-empty"
				>
					{{ __("Belum ada Sales Invoice di periode ini.") }}
				</p>
			</template>
		</template>
	</div>
</template>

<script setup>
import SkeletonBlock from "@/components/mobile/SkeletonBlock.vue"
import { call } from "@/utils/apiWrapper"
import { DEFAULT_CURRENCY, formatCurrency } from "@/utils/currency"
import { computed, onMounted, ref } from "vue"

/**
 * SPG phone: omset page (design boards SpgOmsetHari / SpgOmsetBulan). Data from
 * nextend.pos_order.get_my_omset; omset = Sales Team allocated_amount, net of tax,
 * returns negative. Orders still waiting at the cashier are listed, never summed.
 */
const props = defineProps({
	currency: { type: String, default: DEFAULT_CURRENCY },
})

const PERIODS = [
	{ key: "day", label: __("Hari ini") },
	{ key: "week", label: __("Minggu ini") },
	{ key: "month", label: __("Bulan ini") },
]
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "Mei", "Jun", "Jul", "Agu", "Sep", "Okt", "Nov", "Des"]
const DAYS = ["Minggu", "Senin", "Selasa", "Rabu", "Kamis", "Jumat", "Sabtu"]

const period = ref("day")
// Date inside the shown period (YYYY-MM-DD); null = today on the server
const anchor = ref(null)
const backTo = ref(null)
const data = ref(null)
const loading = ref(false)
const error = ref("")
// The server sends the company currency: an SPG without a chosen shift has no POS Profile,
// so the prop falls back to DEFAULT_CURRENCY ("$").
const shownCurrency = computed(() => data.value?.currency || props.currency)

function pad(n) {
	return String(n).padStart(2, "0")
}
function ymd(date) {
	return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
}
function parse(text) {
	const [y, m, d] = String(text).split("-").map(Number)
	return new Date(y, m - 1, d)
}
function shortDate(text) {
	const d = parse(text)
	return `${d.getDate()} ${MONTHS[d.getMonth()]}`
}
function dayLabel(text) {
	const d = parse(text)
	return `${DAYS[d.getDay()]}, ${shortDate(text)}`
}
function timeOf(value) {
	const [h = "", m = ""] = String(value || "").split(":")
	return h ? `${pad(Number(h))}.${m.slice(0, 2)}` : ""
}

const rangeLabel = computed(() => {
	if (!data.value) return ""
	const { start, end } = data.value
	if (period.value === "month") {
		const d = parse(start)
		return `${MONTHS[d.getMonth()]} ${d.getFullYear()}`
	}
	return `${shortDate(start)} - ${shortDate(end)}`
})
const summaryRange = computed(() => {
	if (!data.value) return ""
	return period.value === "day" ? dayLabel(data.value.start) : rangeLabel.value
})
const isCurrentRange = computed(() => {
	if (!data.value) return true
	const today = ymd(new Date())
	return data.value.start <= today && today <= data.value.end
})
const thirdTile = computed(() =>
	period.value === "day"
		? { label: __("Belum dibayar"), value: data.value.pending_orders.length }
		: { label: __("Hari kerja"), value: data.value.days.length },
)

const maxDay = computed(() =>
	Math.max(1, ...(data.value?.days || []).map((day) => Math.abs(day.net_total))),
)
function barWidth(day) {
	return `${Math.round((Math.abs(day.net_total) / maxDay.value) * 100)}%`
}

async function load() {
	loading.value = true
	error.value = ""
	try {
		const args = { period: period.value }
		if (anchor.value) args.date = anchor.value
		data.value = await call("nextend.pos_order.get_my_omset", args)
	} catch (e) {
		error.value =
			e?.messages?.[0] || e?.message || __("Omset belum bisa dimuat. Periksa sinyal lalu coba lagi.")
	} finally {
		loading.value = false
	}
}

function choosePeriod(key) {
	period.value = key
	anchor.value = null
	backTo.value = null
	load()
}

function step(direction) {
	if (!data.value) return
	const start = parse(data.value.start)
	if (period.value === "week") start.setDate(start.getDate() + 7 * direction)
	else start.setMonth(start.getMonth() + direction, 1)
	anchor.value = ymd(start)
	load()
}

function openDay(date) {
	backTo.value = { period: period.value, anchor: data.value.start }
	period.value = "day"
	anchor.value = date
	load()
}

function goBack() {
	period.value = backTo.value.period
	anchor.value = backTo.value.anchor
	backTo.value = null
	load()
}

onMounted(load)
defineExpose({ load })
</script>
