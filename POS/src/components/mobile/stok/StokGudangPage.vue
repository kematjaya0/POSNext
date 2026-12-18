<template>
	<div class="flex flex-1 flex-col text-[#36414C]" data-test="stok-page">
		<div v-if="denied" class="m-4 rounded-xl bg-[#FDECEA] p-4 text-sm text-[#8A2A1B]" data-test="stok-denied">
			{{ __("Menu Stok Gudang hanya untuk kepala toko dan wakil kepala toko.") }}
		</div>

		<!-- ===== Detail ===== -->
		<div v-else-if="view === 'detail'" class="flex flex-col gap-3 p-3" data-test="stok-detail">
			<div v-if="detailLoading" class="flex flex-col gap-2">
				<SkeletonBlock height="120px" radius="12px" />
				<SkeletonBlock height="56px" radius="12px" />
				<SkeletonBlock height="56px" radius="12px" />
			</div>
			<div v-else-if="detailError" class="rounded-xl bg-[#FDECEA] p-4 text-sm text-[#8A2A1B]" data-test="detail-error">
				{{ detailError }}
			</div>
			<template v-else-if="detail">
				<section class="rounded-xl border border-gray-200 bg-white p-3.5">
					<div class="text-base font-semibold leading-[21px]">{{ detail.item_name }}</div>
					<div class="mt-1 text-xs text-[#5F6B78]">
						{{ detail.item_code }} · {{ detail.brand || __("Tanpa brand") }}
					</div>
					<div class="mt-3.5 grid grid-cols-2 gap-2.5">
						<div class="rounded-[10px] bg-[#FDF1EE] px-3 py-2.5" data-test="detail-total">
							<div class="text-xs text-[#8A3A28]">{{ __("Di gudang terpilih") }}</div>
							<div class="text-[22px] font-bold">
								{{ formatQty(detail.total) }}
								<span class="text-[13px] font-medium">{{ detail.stock_uom }}</span>
							</div>
							<div v-if="detail.total_uoms.length" class="mt-0.5 text-xs text-[#5F6B78]">
								{{ uomsText(detail.total_uoms) }}
							</div>
						</div>
						<div class="rounded-[10px] bg-[#F5F6F7] px-3 py-2.5" data-test="detail-cabang">
							<div class="text-xs text-[#5F6B78]">{{ __("Di cabang ini") }}</div>
							<div class="text-[22px] font-bold">
								{{ formatQty(detail.cabang) }}
								<span class="text-[13px] font-medium">{{ detail.stock_uom }}</span>
							</div>
							<div v-if="detail.cabang_uoms.length" class="mt-0.5 text-xs text-[#5F6B78]">
								{{ uomsText(detail.cabang_uoms) }}
							</div>
						</div>
					</div>
				</section>
				<h2 class="px-1 text-xs font-semibold uppercase tracking-wide text-[#5F6B78]">{{ __("Per gudang") }}</h2>
				<div class="divide-y divide-gray-100 overflow-hidden rounded-xl border border-gray-200 bg-white">
					<div
						v-for="r in detail.rows"
						:key="r.warehouse"
						class="flex min-h-[56px] items-center gap-2.5 px-3.5 py-2"
						data-test="detail-row"
					>
						<div class="min-w-0 flex-1">
							<div class="text-sm font-medium">
								{{ r.label }}
								<span
									v-if="r.company"
									class="ms-1 rounded bg-[#EEF2F7] px-1.5 py-px text-[11px] font-bold"
								>
									{{ r.company }}
								</span>
							</div>
							<div class="mt-0.5 text-xs text-[#5F6B78]">
								{{ r.cabang_sendiri ? __("Cabang ini") : __("Cabang lain") }}
								<template v-if="r.uoms.length"> · {{ uomsText(r.uoms) }}</template>
							</div>
						</div>
						<div class="text-end">
							<div class="text-base font-bold" :class="r.qty <= 0 ? 'text-[#9CA3AF]' : ''">
								{{ formatQty(r.qty) }}
							</div>
							<div class="text-[11px] text-[#5F6B78]">{{ detail.stock_uom }}</div>
						</div>
					</div>
					<p v-if="!detail.rows.length" class="p-4 text-center text-sm text-[#5F6B78]">
						{{ __("Tidak ada catatan stok di gudang terpilih.") }}
					</p>
				</div>
			</template>
		</div>

		<!-- ===== List ===== -->
		<template v-else>
			<div class="flex flex-col gap-2.5 border-b border-gray-200 bg-white px-4 pb-3 pt-2.5">
				<label class="flex h-11 items-center gap-2 rounded-[10px] border border-gray-300 px-3">
					<MobileIcon name="search" class="h-[18px] w-[18px] flex-shrink-0 text-[#6B7682]" />
					<input
						v-model="search"
						type="search"
						class="min-w-0 flex-1 border-0 bg-transparent p-0 text-[15px] text-[#36414C] shadow-none outline-none focus:border-0 focus:shadow-none focus:outline-none focus:ring-0"
						:placeholder="__('Cari nama atau kode barang')"
						data-test="stok-cari"
					/>
				</label>
				<div class="flex flex-wrap gap-2">
					<button
						type="button"
						class="flex h-11 items-center gap-1.5 rounded-full border px-3 text-[13px]"
						:class="gudangDiubah ? chipOn : chipOff"
						data-test="chip-gudang"
						@click="sheetGudang = true"
					>
						{{ __("Gudang: {0}", [ringkasGudang(selected.length, warehouses.length)]) }}
						<MobileIcon name="chevron-down" class="h-3.5 w-3.5" />
					</button>
					<button
						type="button"
						class="flex h-11 items-center gap-1.5 rounded-full border px-3 text-[13px]"
						:class="brand !== null ? chipOn : chipOff"
						data-test="chip-brand"
						@click="bukaBrand"
					>
						{{ __("Brand: {0}", [brandLabel(brand, __("Tanpa brand"), __("Semua"))]) }}
						<MobileIcon name="chevron-down" class="h-3.5 w-3.5" />
					</button>
					<button
						type="button"
						class="flex h-11 items-center gap-1.5 rounded-full border px-3 text-[13px] font-semibold"
						:class="hanya ? 'border-[#DC4C31] bg-[#DC4C31] text-white' : chipOff"
						:aria-pressed="hanya"
						data-test="chip-hanya"
						@click="hanya = !hanya"
					>
						<MobileIcon v-if="hanya" name="check" class="h-3.5 w-3.5" />
						{{ __("Hanya ada stok") }}
					</button>
				</div>
			</div>

			<div class="px-4 pb-1.5 pt-2.5 text-xs text-[#5F6B78]" data-test="stok-info">
				<template v-if="ctx">
					{{ ctx.territory ? __("Teritori {0}", [ctx.territory]) : __("Cabang {0}", [ctx.cabang]) }}
					<template v-if="total !== null"> · {{ __("{0} barang", [formatQty(total)]) }}</template>
				</template>
			</div>

			<div class="flex flex-col gap-2 px-3 pb-4" data-test="stok-list">
				<template v-if="loading">
					<SkeletonBlock v-for="n in 5" :key="n" height="92px" radius="12px" />
				</template>
				<div v-else-if="error" class="rounded-xl bg-[#FDECEA] p-4 text-sm text-[#8A2A1B]" data-test="stok-error">
					{{ error }}
					<button type="button" class="mt-2 block min-h-[44px] font-semibold text-[#B53D26]" @click="muat(true)">
						{{ __("Coba lagi") }}
					</button>
				</div>
				<div
					v-else-if="!items.length"
					class="rounded-xl border border-dashed border-gray-300 bg-white p-6 text-center text-sm text-[#5F6B78]"
					data-test="stok-kosong"
				>
					<MobileIcon name="box" class="mx-auto mb-2 h-8 w-8 text-gray-300" />
					{{ pesanKosong }}
				</div>
				<template v-else>
					<button
						v-for="it in items"
						:key="it.item_code"
						type="button"
						class="block w-full rounded-xl border border-gray-200 bg-white px-3.5 py-3 text-start active:bg-gray-50"
						data-test="stok-card"
						@click="bukaDetail(it)"
					>
						<div class="flex items-start justify-between gap-2.5">
							<div class="min-w-0 flex-1">
								<div class="text-sm font-semibold leading-[19px]">{{ it.item_name }}</div>
								<div class="mt-0.5 text-xs text-[#5F6B78]">
									{{ it.item_code }} · {{ it.brand || __("Tanpa brand") }}
								</div>
							</div>
							<div class="flex-shrink-0 text-end">
								<div class="text-[17px] font-bold leading-5" :class="it.total <= 0 ? 'text-[#9CA3AF]' : ''">
									{{ formatQty(it.total) }}
								</div>
								<div class="text-[11px] text-[#5F6B78]">{{ it.stock_uom }}</div>
							</div>
						</div>
						<div v-if="it.uoms.length" class="mt-1 text-end text-[11px] text-[#5F6B78]" data-test="card-uoms">
							{{ uomsText(it.uoms) }}
						</div>
						<div
							v-if="it.sebaran.length"
							class="mt-2 border-t border-dashed border-gray-200 pt-2 text-xs leading-[17px] text-[#5F6B78]"
						>
							{{ sebaranText(it.sebaran) }}
						</div>
					</button>
					<button
						v-if="hasMore"
						type="button"
						class="min-h-[48px] rounded-xl border border-gray-300 bg-white text-sm font-semibold text-[#36414C] disabled:opacity-50"
						:disabled="loadingMore"
						data-test="stok-muat-lagi"
						@click="muat(false)"
					>
						{{ loadingMore ? __("Memuat...") : __("Muat lagi") }}
					</button>
				</template>
			</div>
		</template>

		<StokGudangGudangSheet
			v-model="sheetGudang"
			:warehouses="warehouses"
			:selected="selected"
			@apply="terapkanGudang"
		/>
		<StokGudangBrandSheet
			v-model="sheetBrand"
			:data="brandData"
			:loading="brandLoading"
			:error="brandError"
			:selected="brand"
			:hanya="hanya"
			@apply="terapkanBrand"
		/>
	</div>
</template>

<script setup>
import { call } from "@/utils/apiWrapper"
import MobileIcon from "@/components/mobile/MobileIcon.vue"
import SkeletonBlock from "@/components/mobile/SkeletonBlock.vue"
import StokGudangBrandSheet from "@/components/mobile/stok/StokGudangBrandSheet.vue"
import StokGudangGudangSheet from "@/components/mobile/stok/StokGudangGudangSheet.vue"
import {
	brandLabel,
	formatQty,
	ringkasGudang,
	sebaranText,
	uomsText,
} from "@/components/mobile/stok/stokHelpers"
import { computed, onBeforeUnmount, onMounted, ref, watch } from "vue"

const PAGE = 50
const API = "nextend.stok_gudang"
const emit = defineEmits(["title"])

const chipOn = "border-[#DC4C31] bg-[#FDF1EE] font-semibold text-[#B53D26]"
const chipOff = "border-gray-300 bg-white font-medium text-[#36414C]"

const ctx = ref(null)
const denied = ref(false)
const warehouses = ref([])
const selected = ref([])
const defaultSelected = ref([])
const search = ref("")
const brand = ref(null)
const hanya = ref(true)

const items = ref([])
const total = ref(null)
const hasMore = ref(false)
const loading = ref(true)
const loadingMore = ref(false)
const error = ref("")

const view = ref("list")
const detail = ref(null)
const detailLoading = ref(false)
const detailError = ref("")

const sheetGudang = ref(false)
const sheetBrand = ref(false)
const brandData = ref(null)
const brandLoading = ref(false)
const brandError = ref("")

let seq = 0
let timer = null

const gudangDiubah = computed(
	() =>
		selected.value.length !== defaultSelected.value.length ||
		selected.value.some((w) => !defaultSelected.value.includes(w))
)
const pesanKosong = computed(() => {
	if (search.value.trim()) return __("Tidak ada barang yang cocok dengan pencarian.")
	if (hanya.value) return __("Tidak ada barang yang ada stoknya di gudang terpilih. Matikan \"Hanya ada stok\" untuk melihat semua barang.")
	return __("Tidak ada barang untuk filter ini.")
})

function pesanError(e) {
	return e?.messages?.[0] || e?.message || __("Gagal memuat stok. Periksa koneksi lalu coba lagi.")
}

function args(extra = {}) {
	return {
		warehouses: JSON.stringify(selected.value),
		search: search.value.trim(),
		brand: brand.value || "",
		hanya_ada_stok: hanya.value ? 1 : 0,
		...extra,
	}
}

async function muat(reset) {
	const id = ++seq
	error.value = ""
	if (reset) {
		loading.value = true
		loadingMore.value = false
	} else {
		loadingMore.value = true
	}
	try {
		const res = await call(`${API}.get_stok`, args({ start: reset ? 0 : items.value.length, page_length: PAGE }))
		if (id !== seq) return
		items.value = reset ? res.items : [...items.value, ...res.items]
		if (res.total !== null && res.total !== undefined) total.value = res.total
		hasMore.value = Boolean(res.has_more)
	} catch (e) {
		if (id !== seq) return
		error.value = pesanError(e)
	} finally {
		if (id === seq) {
			loading.value = false
			loadingMore.value = false
		}
	}
}

watch([search], () => {
	clearTimeout(timer)
	timer = setTimeout(() => muat(true), 350)
})
watch([hanya, brand, selected], () => {
	brandData.value = null
	muat(true)
})
onBeforeUnmount(() => clearTimeout(timer))

async function mulai() {
	try {
		const c = await call(`${API}.get_context`)
		if (!c?.allowed) {
			denied.value = true
			loading.value = false
			return
		}
		ctx.value = c
		warehouses.value = c.warehouses
		defaultSelected.value = [...c.default]
		// Setting selected triggers the first load through the watcher
		selected.value = [...c.default]
		if (!c.default.length) loading.value = false
	} catch (e) {
		error.value = pesanError(e)
		loading.value = false
	}
}
onMounted(mulai)

function terapkanGudang(list) {
	selected.value = list
}
function terapkanBrand(value) {
	brand.value = value
}

async function bukaBrand() {
	sheetBrand.value = true
	if (brandData.value) return
	brandLoading.value = true
	brandError.value = ""
	try {
		brandData.value = await call(`${API}.get_brands`, {
			warehouses: JSON.stringify(selected.value),
			hanya_ada_stok: hanya.value ? 1 : 0,
		})
	} catch (e) {
		brandError.value = pesanError(e)
	} finally {
		brandLoading.value = false
	}
}

async function bukaDetail(it) {
	view.value = "detail"
	detail.value = null
	detailError.value = ""
	detailLoading.value = true
	try {
		detail.value = await call(`${API}.get_rincian`, {
			item_code: it.item_code,
			warehouses: JSON.stringify(selected.value),
		})
	} catch (e) {
		detailError.value = pesanError(e)
	} finally {
		detailLoading.value = false
	}
}

const title = computed(() => (view.value === "detail" ? __("Rincian stok") : __("Stok Gudang")))
watch(title, (value) => emit("title", value), { immediate: true })

// Header back: detail -> list. false = leave the page.
function back() {
	if (view.value === "detail") {
		view.value = "list"
		return true
	}
	return false
}
defineExpose({ back, view })
</script>
