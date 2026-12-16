<template>
	<Dialog v-model="show" :options="{ title: dialogTitle, size: 'xl' }">
		<template #body-content>
			<div class="flex flex-col gap-3">
				<p class="text-sm text-gray-600" data-test="queue-hint">
					{{
						__(
							"Pelanggan bawa struk? Scan QR-nya saja, jendela ini tidak perlu dibuka. Daftar ini untuk pelanggan yang lupa membawa struk."
						)
					}}
				</p>

				<div class="flex items-center gap-2">
					<input
						ref="searchRef"
						v-model="query"
						type="text"
						data-test="queue-search"
						class="min-w-0 flex-1 rounded-lg border border-gray-300 px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-teal-500"
						:placeholder="__('Cari nama pelanggan, nama SPG, atau nomor pesanan')"
						:aria-label="__('Cari pesanan')"
					/>
					<div class="flex items-center gap-1 shrink-0">
						<Button size="sm" variant="subtle" @click="emit('open-camera')">
							{{ __("Scan QR (Kamera)") }}
						</Button>
						<Button
							size="sm"
							:loading="loading"
							:disabled="offline"
							@click="loadOrders"
						>
							{{ __("Muat Ulang") }}
						</Button>
					</div>
				</div>

				<div v-if="offline" class="text-center py-6 text-sm text-gray-500">
					{{ __("Sedang offline - scan QR di struk pesanan untuk memprosesnya.") }}
				</div>

				<div
					v-else-if="loading && orders.length === 0"
					class="text-center py-6 text-sm text-gray-500"
				>
					{{ __("Memuat antrian...") }}
				</div>

				<div v-else-if="orders.length === 0" class="text-center py-6">
					<p class="text-sm font-medium text-gray-900">
						{{ __("Tidak ada pesanan SPG yang menunggu pembayaran") }}
					</p>
				</div>

				<div v-else-if="visibleOrders.length === 0" class="text-center py-6">
					<p class="text-sm font-medium text-gray-900">
						{{ __("Tidak ada pesanan yang cocok dengan pencarian") }}
					</p>
				</div>

				<div v-else class="flex flex-col gap-2 max-h-[28rem] overflow-y-auto">
					<div
						v-for="order in visibleOrders"
						:key="order.name"
						data-test="queue-card"
						class="bg-white border border-gray-200 rounded-lg p-3"
					>
						<div class="flex items-center justify-between gap-3">
							<div class="flex-1 min-w-0">
								<div class="text-base font-bold text-gray-900 truncate">
									{{ order.customer_name || order.customer || __("Tanpa pelanggan") }}
								</div>
								<SpgFakturStatus :faktur="order.faktur" />
								<div class="text-sm text-gray-600 mt-0.5">
									{{ __("SPG") }} <b>{{ order.spg_name }}</b> ·
									{{ order.total_qty }} {{ __("barang") }}
								</div>
								<div class="text-xs text-gray-500 mt-0.5">
									{{ order.name }} · {{ __("dibuat") }}
									{{ createdAt(order.creation) }}
									<span
										v-if="order.dikirim"
										class="ms-1 font-medium bg-amber-100 text-amber-800 px-1.5 py-0.5 rounded"
									>
										{{ __("Dikirim") }}
									</span>
									<span
										v-if="!order.is_own_shift && order.cashier_name"
										class="ms-1 text-gray-500"
									>
										· {{ __("Kasir: {0}", [order.cashier_name]) }}
									</span>
								</div>
							</div>
							<div class="text-end shrink-0 text-base font-bold text-gray-900">
								{{ formatCurrency(order.grand_total, currency) }}
							</div>
							<div class="flex items-center gap-2 shrink-0">
								<Button
									size="md"
									:loading="busy === order.name + ':detail'"
									@click="toggleDetail(order.name)"
								>
									{{ details[order.name] ? __("Tutup") : __("Detail") }}
								</Button>
								<button
									type="button"
									data-test="queue-proses"
									class="h-11 px-5 rounded-lg bg-teal-600 text-white text-sm font-bold hover:bg-teal-700 active:bg-teal-800"
									@click="emit('load-order', order.name)"
								>
									{{ __("Proses") }}
								</button>
							</div>
						</div>

						<template v-if="details[order.name]">
							<table class="w-full mt-2 text-xs border-t border-gray-100">
								<tbody>
									<tr
										v-for="item in details[order.name]"
										:key="item.name"
										class="border-b border-gray-50 last:border-0"
									>
										<td
											class="py-1 pe-2 text-gray-900"
											:class="{ 'ps-3 text-gray-600': item.addon_parent_key }"
										>
											<template v-if="item.addon_parent_key">+ </template>
											{{
												item.addon_parent_key && !item.addon_item
													? item.addon_group
													: item.item_name || item.addon_item || item.item_code
											}}
											<div class="text-[10px] text-gray-400">
												{{ item.warehouse }}
											</div>
										</td>
										<td class="py-1 pe-2 text-gray-600 whitespace-nowrap">
											{{ item.qty }} {{ item.uom }} ×
											{{ formatCurrency(item.rate || 0, currency) }}
										</td>
										<td class="py-1 text-end text-gray-900 whitespace-nowrap">
											{{ formatCurrency(item.amount || 0, currency) }}
										</td>
									</tr>
								</tbody>
							</table>
							<div class="flex justify-end pt-2">
								<Button
									size="sm"
									theme="red"
									data-test="queue-batal"
									:loading="busy === order.name + ':cancel'"
									@click="cancel(order.name)"
								>
									{{ __("Batal") }}
								</Button>
							</div>
						</template>
					</div>
				</div>
			</div>
		</template>
	</Dialog>
</template>

<script setup>
import SpgFakturStatus from "@/components/sale/SpgFakturStatus.vue";
import { confirmAction } from "@/composables/useConfirm";
import { useToast } from "@/composables/useToast";
import { call } from "@/utils/apiWrapper";
import { DEFAULT_CURRENCY, formatCurrency } from "@/utils/currency";
import { Button, Dialog } from "frappe-ui";
import { computed, nextTick, ref, watch } from "vue";

/**
 * Cashier: Pending SPG orders (nextend POS Order) of the shift's Warehouse
 * Group, including orders an SPG addressed to another cashier there.
 * "Proses" hands the order to the same loader as a scanned QR slip.
 */
const props = defineProps({
	modelValue: Boolean,
	shiftName: String,
	offline: Boolean,
	currency: {
		type: String,
		default: DEFAULT_CURRENCY,
	},
});

const emit = defineEmits(["update:modelValue", "load-order", "queue-changed", "open-camera"]);

const { showSuccess, showError } = useToast();

const show = computed({
	get: () => props.modelValue,
	set: (value) => emit("update:modelValue", value),
});

const orders = ref([]);
const query = ref("");
const searchRef = ref(null);
const details = ref({});
const loading = ref(false);
const busy = ref(null);

const dialogTitle = computed(() =>
	orders.value.length
		? `${__("Ambil Pesanan SPG")} (${orders.value.length})`
		: __("Ambil Pesanan SPG")
);

// Client-side filter on customer, SPG name and order number
const visibleOrders = computed(() => {
	const text = query.value.trim().toLowerCase();
	if (!text) return orders.value;
	return orders.value.filter((order) =>
		[order.customer_name, order.customer, order.spg_name, order.name].some((field) =>
			String(field || "").toLowerCase().includes(text)
		)
	);
});

function createdAt(creation) {
	return String(creation || "").slice(11, 16).replace(":", ".");
}

function errorMessage(error, fallback) {
	return error?.messages?.[0] || error?.message || fallback;
}

async function loadOrders() {
	if (!props.shiftName || props.offline) return;
	loading.value = true;
	try {
		const queue = await call("nextend.pos_order.get_queue_orders", {
			pos_opening_shift: props.shiftName,
		});
		orders.value = queue?.orders || [];
		emit("queue-changed", orders.value.length);
	} catch (error) {
		showError(errorMessage(error, __("Gagal memuat antrian pesanan")));
	} finally {
		loading.value = false;
	}
}

async function toggleDetail(name) {
	if (details.value[name]) {
		delete details.value[name];
		return;
	}
	busy.value = `${name}:detail`;
	try {
		const order = await call("nextend.pos_order.get_order", { name });
		details.value[name] = order.items || [];
	} catch (error) {
		showError(errorMessage(error, __("Gagal memuat detail pesanan")));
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
	if (value) {
		details.value = {};
		query.value = "";
		loadOrders();
		nextTick(() => searchRef.value?.focus());
	}
});

defineExpose({ loadOrders });
</script>
