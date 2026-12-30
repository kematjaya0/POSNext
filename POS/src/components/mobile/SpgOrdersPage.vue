<template>
	<div class="flex flex-col gap-3 p-4" data-test="spg-orders-page">
		<p
			v-if="offline"
			class="rounded-lg bg-[#FFF4DB] px-3 py-2 text-sm text-[#7A5200]"
			data-test="orders-offline"
		>
			{{ __("Sambungkan POS ke internet untuk melihat, mengubah, atau membatalkan pesanan.") }}
		</p>
		<div
			v-else-if="loadError"
			class="rounded-lg bg-[#FBE4E0] px-3 py-2 text-sm text-[#8F2C1A]"
			role="alert"
			data-test="orders-error"
		>
			<p class="break-words">{{ __("Daftar pesanan belum bisa dimuat: {0}", [loadError]) }}</p>
			<button
				type="button"
				class="mt-2 min-h-[44px] w-full rounded-lg bg-[#B83A23] px-3 text-sm font-medium text-white disabled:opacity-60"
				:disabled="loading"
				data-test="orders-retry"
				@click="loadOrders"
			>
				{{ loading ? __("Memuat...") : __("Coba lagi") }}
			</button>
		</div>

		<div v-if="loading && !orders.length" class="flex flex-col gap-3" data-test="orders-skeleton">
			<div
				v-for="n in 3"
				:key="n"
				class="rounded-xl border border-gray-200 bg-white p-4"
				aria-hidden="true"
			>
				<SkeletonBlock height="20px" width="55%" />
				<SkeletonBlock class="mt-2" height="14px" width="70%" />
				<SkeletonBlock class="mt-1.5" height="12px" width="40%" />
				<div class="mt-3 flex gap-2">
					<SkeletonBlock height="44px" radius="8px" />
					<SkeletonBlock height="44px" radius="8px" />
					<SkeletonBlock height="44px" radius="8px" />
				</div>
			</div>
		</div>

		<div v-else-if="orders.length === 0 && !offline && !loadError" class="py-10 text-center">
			<p class="text-sm font-medium">
				{{ __("Belum ada pesanan aktif") }}
			</p>
		</div>

		<article
			v-for="order in sortedOrders"
			:key="order.name"
			class="rounded-xl border bg-white p-4"
			:class="order.name === highlightKey ? 'border-[#DC4C31]' : 'border-gray-200'"
			:data-order="order.name"
		>
			<header class="flex items-start justify-between gap-2">
				<div class="min-w-0">
					<p class="break-words text-sm font-semibold leading-6 text-gray-900 sm:text-base" data-test="order-name">
						{{ order.name }}
					</p>
					<p v-if="order.customer_name" class="break-words text-sm text-gray-800" data-test="order-customer">
						{{ order.customer_name }}
					</p>
					<SpgFakturStatus :faktur="order.faktur" />
					<span
									v-if="order.ada_kurang_stok"
									class="mt-1 inline-flex rounded-full bg-[#FBE4E0] px-2 py-0.5 text-xs font-semibold text-[#8F2C1A]"
									data-test="order-short-badge"
								>
									{{ __("{0} barang stok kurang", [order.kurang_stok_count]) }}
								</span>
				</div>
				<SpgOrderApprovalBadge :status="order.approval_status" />
			</header>
			<div class="mt-1 text-sm text-[#5F6B78]">
				{{ order.total_qty }} {{ __("item") }} ·
				{{ formatCurrency(order.grand_total, currency) }}
				<span v-if="order.dikirim"> · {{ __("Dikirim") }}</span>
			</div>
			<div class="text-xs text-[#5F6B78]">{{ String(order.creation || "").slice(0, 16) }}</div>
			<p
				v-if="order.approval_status === 'Rejected' && order.rejection_reason"
				class="mt-3 break-words rounded-md border-s-2 border-rose-300 bg-rose-50 px-3 py-2 text-sm text-rose-900"
				data-test="order-rejection"
			>
				{{ order.rejection_reason }}
			</p>
			<p
				v-if="order.name === highlightKey && qrOf(order)"
				class="mt-3 text-center text-xs font-medium text-[#5F6B78]"
			>
				{{ __("Tunjukkan kode ini ke kasir.") }}
			</p>

			<div
				v-if="qrOf(order)"
				class="mx-auto mt-3 w-full max-w-[300px] rounded-lg border border-gray-200 bg-white p-2"
				data-test="order-qr"
				v-html="qrOf(order)"
			/>
			<!-- Text of the QR: typed in the cashier's order search when the camera fails -->
			<div v-if="qrOf(order)" class="mt-2 text-center" data-test="order-code-box">
				<p
					class="break-all font-mono text-xl font-bold tracking-wider text-[#36414C]"
					data-test="order-code"
				>
					{{ detailOf(order)?.kode || order.name }}
				</p>
				<p class="mt-0.5 text-xs text-[#5F6B78]" data-test="order-code-hint">
					{{ __("Ketik kode ini di pencarian pesanan kasir bila kamera bermasalah") }}
				</p>
			</div>
			<SpgOrderItems :items="order.items" :currency="currency" />
			<!-- One nota per company, paid separately -->
			<SpgCompanyTotals
				v-if="qrOf(order) && detailOf(order)?.parts?.length"
				class="mt-3"
				:groups="partsToGroups(detailOf(order).parts, ppnNote)"
				:total="Number(detailOf(order).grand_total) || 0"
				:currency="currency"
				:min-groups="1"
			/>

			<SpgTransferInfo :order-name="order.name" :currency="currency" :pos-profile="posProfile" />

			<div class="mt-3 flex flex-wrap gap-2">
				<button
					v-if="canShowQr(order)"
					type="button"
					class="min-h-[44px] flex-1 rounded-lg border border-gray-300 px-3 text-sm font-medium"
					:disabled="offline || Boolean(busy) || Boolean(editing)"
					data-action="qr"
					@click="toggleQr(order)"
				>
					<MobileSpinner v-if="busy === order.name + ':qr'" class="me-1" />
					{{ qrOf(order) ? __("Sembunyikan kode") : __("Tampilkan kode") }}
				</button>
				<button
					type="button"
					class="min-h-[44px] flex-1 rounded-lg border border-gray-300 px-3 text-sm font-medium"
					:disabled="offline || Boolean(busy) || Boolean(editing)"
					data-action="ubah"
					@click="emit('edit-order', order.name)"
				>
					<MobileSpinner v-if="editing === order.name" class="me-1" />
					{{ __("Ubah") }}
				</button>
				<button
					type="button"
					class="min-h-[44px] flex-1 rounded-lg bg-[#B83A23] px-3 text-sm font-medium text-white disabled:opacity-60"
					:disabled="offline || Boolean(busy) || Boolean(editing)"
					data-action="batal"
					@click="askCancel(order.name)"
				>
					<MobileSpinner v-if="busy === order.name + ':cancel'" class="me-1" />
					{{ busy === order.name + ':cancel' ? __("Membatalkan...") : __("Batalkan") }}
				</button>
			</div>
		</article>
		<ConfirmSheet
			v-model="confirmOpen"
			danger
			:title="__('Batalkan pesanan {0}?', [pendingCancel])"
			:message="__('Stok yang dikunci dilepas dan pesanan tidak bisa lagi dibayar di kasir.')"
			:confirm-label="__('Ya, batalkan')"
			:cancel-label="__('Tidak')"
			@confirm="cancel(pendingCancel)"
		/>
	</div>
</template>

<script setup>
import ConfirmSheet from "@/components/mobile/ConfirmSheet.vue"
import MobileSpinner from "@/components/mobile/MobileSpinner.vue"
import SkeletonBlock from "@/components/mobile/SkeletonBlock.vue"
import SpgCompanyTotals from "@/components/sale/SpgCompanyTotals.vue"
import SpgOrderItems from "@/components/sale/SpgOrderItems.vue"
import SpgOrderApprovalBadge from "@/components/sale/SpgOrderApprovalBadge.vue"
import SpgFakturStatus from "@/components/sale/SpgFakturStatus.vue"
import SpgTransferInfo from "@/components/sale/SpgTransferInfo.vue"
import { useToast } from "@/composables/useToast"
import { useTopProgress } from "@/composables/useTopProgress"
import { call } from "@/utils/apiWrapper"
import { DEFAULT_CURRENCY, formatCurrency } from "@/utils/currency"
import { partsToGroups } from "@/utils/spgOrderSummary"
import { computed, onMounted, reactive, ref, watch } from "vue"

const props = defineProps({
	currency: { type: String, default: DEFAULT_CURRENCY },
	posProfile: String,
	// Order just saved on this phone (create_order result, with qr_svg): shown first, QR open
	highlight: { type: Object, default: null },
	// Name of the order being loaded into the cart ("Ubah" in flight), "" when none
	editing: { type: String, default: "" },
	offline: { type: Boolean, default: false },
})
const emit = defineEmits(["edit-order", "orders-changed"])

const { showSuccess, showError } = useToast()
const progress = useTopProgress()

const orders = ref([])
const loading = ref(false)
const loadError = ref("")
const busy = ref(null)
const confirmOpen = ref(false)
const pendingCancel = ref("")
// list name (group code) -> get_order result: qr svg and the nota split, same as the printed slip
const detail = reactive({})

// The list names an order by its group code; create_order returns it in `kode`
const highlightKey = computed(() => props.highlight?.kode || props.highlight?.name || null)

const sortedOrders = computed(() =>
	[...orders.value].sort(
		(a, b) =>
			Number(b.name === highlightKey.value) - Number(a.name === highlightKey.value),
	),
)

function errorMessage(error, fallback) {
	return error?.messages?.[0] || error?.message || fallback
}

function ppnNote(part) {
	return __("termasuk PPN {0}", [formatCurrency(part.total_taxes_and_charges, props.currency)])
}

function detailOf(order) {
	if (order.name === highlightKey.value && !(order.name in detail)) return props.highlight
	return detail[order.name] || null
}

function qrOf(order) {
	return canShowQr(order) ? detailOf(order)?.qr_svg || "" : ""
}

function canShowQr(order) {
	return !["Pending", "Rejected"].includes(order.approval_status)
}

async function loadOrders() {
	if (props.offline) return
	loading.value = true
	progress.start()
	try {
		orders.value = (await call("nextend.pos_order.get_my_orders")) || []
		loadError.value = ""
		emit("orders-changed", orders.value)
	} catch (error) {
		loadError.value = errorMessage(error, __("Gagal memuat pesanan"))
	} finally {
		loading.value = false
		progress.done()
	}
}

async function toggleQr(order) {
	if (qrOf(order)) {
		detail[order.name] = null
		return
	}
	busy.value = `${order.name}:qr`
	try {
		detail[order.name] =
			(await call("nextend.pos_order.get_order", { name: order.name })) || null
	} catch (error) {
		showError(errorMessage(error, __("Gagal memuat kode pesanan")))
	} finally {
		busy.value = null
	}
}

function askCancel(name) {
	pendingCancel.value = name
	confirmOpen.value = true
}

async function cancel(name) {
	if (busy.value) return
	busy.value = `${name}:cancel`
	try {
		await call("nextend.pos_order.cancel_order", { name })
		showSuccess(__("Pesanan {0} dibatalkan", [name]))
		await loadOrders()
	} catch (error) {
		showError(errorMessage(error, __("Gagal membatalkan pesanan")))
	} finally {
		busy.value = null
	}
}

watch(() => props.offline, loadOrders)
onMounted(loadOrders)
defineExpose({ loadOrders })
</script>
