<template>
	<Dialog v-model="show" :options="{ title: __('Pesanan Saya'), size: 'lg' }">
		<template #body-content>
			<div class="flex flex-col gap-3">
				<div v-if="loading" class="text-center py-6 text-sm text-gray-500">
					{{ __("Memuat pesanan...") }}
				</div>

				<div v-else-if="orders.length === 0" class="text-center py-6">
					<p class="text-sm font-medium text-gray-900">
						{{ __("Belum ada pesanan aktif") }}
					</p>
				</div>

				<div v-else class="flex flex-col gap-2 max-h-96 overflow-y-auto">
					<article
						v-for="order in orders"
						:key="order.name"
						class="bg-white border border-gray-200 rounded-lg p-3"
						:data-order="order.name"
					>
						<header class="flex items-start justify-between gap-2">
							<div class="min-w-0">
								<p class="break-words text-sm font-semibold leading-6 text-gray-900">{{ order.name }}</p>
								<p v-if="order.customer_name" class="break-words text-sm text-gray-700">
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
						<div class="mt-1 flex flex-wrap items-end justify-between gap-2">
							<div class="min-w-0">
								<div class="text-xs text-gray-600">
									{{ order.total_qty }} {{ __("item") }} ·
									{{ formatCurrency(order.grand_total, currency) }}
									<span v-if="order.dikirim"> · {{ __("Dikirim") }}</span>
								</div>
								<div class="mt-0.5 text-xs text-gray-500">
									{{ String(order.creation || "").slice(0, 16) }}
								</div>
							</div>
							<div class="ms-auto flex shrink-0 items-center gap-1">
								<Button
									size="sm"
									:disabled="Boolean(busy)"
									@click="emit('edit-order', order.name)"
								>
									{{ __("Ubah") }}
								</Button>
								<Button
									v-if="!['Pending', 'Rejected'].includes(order.approval_status)"
									size="sm"
									:loading="busy === order.name + ':print'"
									@click="reprint(order.name)"
								>
									{{ __("Cetak") }}
								</Button>
								<Button
									size="sm"
									theme="red"
									:loading="busy === order.name + ':cancel'"
									@click="cancel(order.name)"
								>
									{{ __("Batal") }}
								</Button>
							</div>
						</div>
						<p
							v-if="order.approval_status === 'Rejected' && order.rejection_reason"
							class="mt-2 break-words rounded-md border-s-2 border-rose-300 bg-rose-50 px-3 py-2 text-sm text-rose-900"
							data-test="order-rejection"
						>
							{{ order.rejection_reason }}
						</p>
						<SpgOrderItems :items="order.items" :currency="currency" />
						<SpgTransferInfo :order-name="order.name" :currency="currency" :pos-profile="posProfile" />
					</article>
				</div>
			</div>
		</template>
	</Dialog>
</template>

<script setup>
import SpgFakturStatus from "@/components/sale/SpgFakturStatus.vue";
import SpgTransferInfo from "@/components/sale/SpgTransferInfo.vue";
import SpgOrderItems from "@/components/sale/SpgOrderItems.vue";
import SpgOrderApprovalBadge from "@/components/sale/SpgOrderApprovalBadge.vue";
import { confirmAction } from "@/composables/useConfirm";
import { useToast } from "@/composables/useToast";
import { call } from "@/utils/apiWrapper";
import { DEFAULT_CURRENCY, formatCurrency } from "@/utils/currency";
import { openSpgOrderSlipWindow, printSpgOrderSlip } from "@/utils/printSpgOrder";
import { Button, Dialog } from "frappe-ui";
import { computed, ref, watch } from "vue";

const props = defineProps({
	modelValue: Boolean,
	posProfile: String,
	currency: {
		type: String,
		default: DEFAULT_CURRENCY,
	},
});

const emit = defineEmits(["update:modelValue", "edit-order", "orders-changed"]);

const { showSuccess, showError } = useToast();

const show = computed({
	get: () => props.modelValue,
	set: (value) => emit("update:modelValue", value),
});

const orders = ref([]);
const loading = ref(false);
const busy = ref(null);

function errorMessage(error, fallback) {
	return error?.messages?.[0] || error?.message || fallback;
}

async function loadOrders() {
	loading.value = true;
	try {
		orders.value = (await call("nextend.pos_order.get_my_orders")) || [];
		emit("orders-changed", orders.value);
	} catch (error) {
		showError(errorMessage(error, __("Gagal memuat pesanan")));
	} finally {
		loading.value = false;
	}
}

async function reprint(name) {
	busy.value = `${name}:print`;
	// Opened before awaiting the server, or the browser blocks it as a popup
	const printWindow = openSpgOrderSlipWindow();
	try {
		const order = await call("nextend.pos_order.get_order", { name });
		printSpgOrderSlip(order, props.currency, printWindow);
	} catch (error) {
		printWindow?.close();
		showError(errorMessage(error, __("Gagal mencetak pesanan")));
	} finally {
		busy.value = null;
	}
}

async function cancel(name) {
	if (!(await confirmAction({ title: __("Batalkan pesanan {0}? Stok yang dikunci akan dilepas.", [name]), danger: true }))) {
		return;
	}
	busy.value = `${name}:cancel`;
	try {
		await call("nextend.pos_order.cancel_order", { name });
		showSuccess(__("Pesanan {0} dibatalkan", [name]));
		await loadOrders();
	} catch (error) {
		showError(errorMessage(error, __("Gagal membatalkan pesanan")));
	} finally {
		busy.value = null;
	}
}

watch(show, (value) => {
	if (value) loadOrders();
});

defineExpose({ loadOrders });
</script>
