<template>
	<Dialog v-model="show" :options="{ title: dialogTitle, size: 'xl' }">
		<template #body-content>
			<div class="flex flex-col gap-3">
				<div
					class="flex items-start gap-2 rounded-lg bg-blue-50 px-3 py-2.5 text-sm text-blue-900"
					data-test="queue-hint"
				>
					<FeatherIcon name="info" class="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
					<p>
						{{
							__(
								"Pelanggan bawa struk? Scan QR-nya saja, jendela ini tidak perlu dibuka. Daftar ini untuk pelanggan yang lupa membawa struk."
							)
						}}
					</p>
				</div>

				<div class="flex items-center gap-2">
					<div class="relative min-w-0 flex-1">
						<FeatherIcon
							name="search"
							class="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400"
							aria-hidden="true"
						/>
						<input
							ref="searchRef"
							v-model="query"
							type="text"
							data-test="queue-search"
							class="h-11 w-full rounded-lg border border-gray-300 bg-white ps-9 pe-3 text-sm focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-200"
							:placeholder="__('Cari nama pelanggan, nama SPG, atau nomor pesanan')"
							:aria-label="__('Cari pesanan')"
							@keydown.enter.prevent="loadScanned"
						/>
					</div>
					<div class="flex shrink-0 items-center gap-2">
						<Button size="lg" variant="outline" @click="emit('open-camera')">
							<template #prefix><FeatherIcon name="camera" class="h-4 w-4" /></template>
							{{ __("Scan QR (Kamera)") }}
						</Button>
						<Button
							size="lg"
							variant="outline"
							:loading="loading"
							:disabled="offline"
							@click="loadOrders"
						>
							<template #prefix><FeatherIcon name="refresh-cw" class="h-4 w-4" /></template>
							{{ __("Muat Ulang") }}
						</Button>
					</div>
				</div>

				<div
					v-if="offline"
					class="flex items-start gap-2 rounded-lg bg-amber-50 px-3 py-3 text-sm text-amber-900"
				>
					<FeatherIcon name="wifi-off" class="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
					{{ __("Sedang offline - pesanan SPG bisa diproses lagi setelah POS tersambung ke internet.") }}
				</div>

				<div
					v-else-if="loading && orders.length === 0"
					class="flex items-center justify-center gap-2 py-10 text-sm text-gray-500"
				>
					<FeatherIcon name="loader" class="h-4 w-4 animate-spin" aria-hidden="true" />
					{{ __("Memuat antrian...") }}
				</div>

				<div
					v-else-if="orders.length === 0"
					class="flex flex-col items-center gap-2 rounded-lg border border-dashed border-gray-300 py-10 text-center"
				>
					<FeatherIcon name="inbox" class="h-8 w-8 text-gray-400" aria-hidden="true" />
					<p class="text-sm font-medium text-gray-900">
						{{ __("Tidak ada pesanan SPG yang menunggu pembayaran") }}
					</p>
				</div>

				<div
					v-else-if="visibleOrders.length === 0"
					class="flex flex-col items-center gap-2 rounded-lg border border-dashed border-gray-300 py-10 text-center"
				>
					<FeatherIcon name="search" class="h-8 w-8 text-gray-400" aria-hidden="true" />
					<p class="text-sm font-medium text-gray-900">
						{{ __("Tidak ada pesanan yang cocok dengan pencarian") }}
					</p>
				</div>

				<div v-else class="flex max-h-[28rem] flex-col gap-2.5 overflow-y-auto pe-1">
					<div
						v-for="order in visibleOrders"
						:key="order.name"
						data-test="queue-card"
						class="rounded-lg border border-gray-200 bg-white p-3 shadow-sm"
					>
						<div class="flex items-center justify-between gap-3">
							<div class="min-w-0 flex-1">
								<div class="truncate text-base font-bold text-gray-900">
									{{ order.customer_name || order.customer || __("Tanpa pelanggan") }}
								</div>
								<div class="mt-1.5 flex flex-wrap items-center gap-1.5">
									<span
										v-if="order.approval_status === 'Approved'"
										class="inline-flex items-center gap-1 rounded-full bg-green-100 px-2 py-0.5 text-xs font-semibold text-green-800"
										data-test="order-approved-badge"
									>
										<FeatherIcon name="check-circle" class="h-3 w-3" aria-hidden="true" />
										{{ __("Disetujui") }}
									</span>
									<span
										v-else
										class="inline-flex items-center gap-1 rounded-full bg-blue-100 px-2 py-0.5 text-xs font-semibold text-blue-800"
									>
										<FeatherIcon name="clock" class="h-3 w-3" aria-hidden="true" />
										{{ __("Menunggu pembayaran") }}
									</span>
									<span
										v-if="order.ada_kurang_stok"
										class="inline-flex items-center gap-1 rounded-full bg-orange-100 px-2 py-0.5 text-xs font-semibold text-orange-800"
										data-test="order-short-badge"
									>
										<FeatherIcon name="alert-triangle" class="h-3 w-3" aria-hidden="true" />
										{{ __("{0} barang stok kurang", [order.kurang_stok_count]) }}
									</span>
									<span
										v-if="order.dikirim"
										class="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2 py-0.5 text-xs font-semibold text-amber-800"
									>
										<FeatherIcon name="truck" class="h-3 w-3" aria-hidden="true" />
										{{ __("Dikirim") }}
									</span>
									<SpgFakturStatus :faktur="order.faktur" />
								</div>
								<div class="mt-1.5 text-sm text-gray-700">
									{{ __(order.pembuat_peran || "SPG") }} <b>{{ order.spg_name }}</b> ·
									{{ order.total_qty }} {{ __("barang") }}
								</div>
								<div class="mt-0.5 text-xs text-gray-500">
									{{ order.name }} · {{ __("dibuat") }}
									{{ createdAt(order.creation) }}
								</div>
							</div>
							<div
								class="shrink-0 text-end text-lg font-bold tabular-nums text-gray-900"
							>
								{{ formatCurrency(order.grand_total, currency) }}
							</div>
							<div class="flex shrink-0 items-center gap-2">
								<Button
									size="lg"
									variant="outline"
									:loading="busy === order.name + ':detail'"
									@click="toggleDetail(order.name)"
								>
									<template #prefix>
										<FeatherIcon
											:name="details[order.name] ? 'chevron-up' : 'list'"
											class="h-4 w-4"
										/>
									</template>
									{{ details[order.name] ? __("Tutup") : __("Detail") }}
								</Button>
								<button
									type="button"
									data-test="queue-proses"
									class="inline-flex h-10 items-center justify-center gap-2 rounded-lg bg-blue-600 px-5 text-base font-semibold text-white shadow-sm hover:bg-blue-700 active:bg-blue-800 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-300"
									@click="emit('load-order', order.name)"
								>
									<FeatherIcon name="shopping-cart" class="h-4 w-4" aria-hidden="true" />
									{{ __("Proses") }}
								</button>
							</div>
						</div>

						<template v-if="details[order.name]">
							<div
								v-if="parts[order.name]?.length > 1"
								class="mt-3 grid gap-2 sm:grid-cols-2"
								data-test="queue-parts"
							>
								<div
									v-for="part in parts[order.name]"
									:key="part.name"
									class="flex items-center justify-between gap-2 rounded-lg px-3 py-2"
									:class="
										jenisCompany(part.company) === 'CV'
											? 'bg-violet-50'
											: 'bg-blue-50'
									"
								>
									<span
										class="rounded-full px-2.5 py-0.5 text-xs font-semibold"
										:class="
											jenisCompany(part.company) === 'CV'
												? 'bg-violet-100 text-violet-800'
												: 'bg-blue-100 text-blue-800'
										"
										>{{ part.abbr || part.company }}</span
									>
									<span class="text-sm font-bold tabular-nums text-gray-900">
										{{ formatCurrency(part.grand_total || part.total, currency) }}
									</span>
								</div>
							</div>
							<table class="mt-2 w-full border-t border-gray-100 text-xs">
								<tbody>
									<tr
										v-for="item in details[order.name]"
										:key="item.name"
										class="border-b border-gray-50 last:border-0"
									>
										<td
											class="py-1.5 pe-2 text-gray-900"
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
										<td class="whitespace-nowrap py-1.5 pe-2 tabular-nums text-gray-600">
											{{ item.qty }} {{ item.uom }} ×
											{{ formatCurrency(item.rate || 0, currency) }}
										</td>
										<td
											class="whitespace-nowrap py-1.5 text-end font-medium tabular-nums text-gray-900"
										>
											{{ formatCurrency(item.amount || 0, currency) }}
										</td>
									</tr>
								</tbody>
							</table>
							<div class="flex justify-end pt-2">
								<Button
									size="lg"
									variant="outline"
									theme="red"
									data-test="queue-batal"
									:loading="busy === order.name + ':cancel'"
									@click="cancel(order.name)"
								>
									<template #prefix><FeatherIcon name="x-circle" class="h-4 w-4" /></template>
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
import { completeOrderCode } from "@/utils/posOrderCode";
import { Button, Dialog, FeatherIcon } from "frappe-ui";
import { computed, nextTick, onUnmounted, ref, watch } from "vue";

/**
 * Cashier: Pending SPG orders (nextend POS Order) addressed to this cashier's shift.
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
const parts = ref({});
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
	// An order code typed with spaces ("spg 261215 0001") still finds the order
	const code =
		completeOrderCode(text).toLowerCase() ||
		text.replace(/^(spg|spo)[\s_-]+(\d{6})[\s_-]+(\d+)$/, "$1-$2-$3");
	return orders.value.filter((order) =>
		[order.customer_name, order.customer, order.spg_name, order.name].some((field) => {
			const value = String(field || "").toLowerCase();
			return value.includes(text) || value.includes(code);
		})
	);
});

// This box has the focus while the dialog is open, so a scanned QR lands here: a complete
// order code is loaded like "Proses". An order for another cashier's shift is not in the
// list; the server decides whether this cashier may open it.
const SCAN_PAUSE_MS = 250;
let scanTimer = null;

function loadScanned() {
	clearTimeout(scanTimer);
	const code = completeOrderCode(query.value);
	if (!code || !show.value || props.offline) return;
	query.value = "";
	const listed = orders.value.find(
		(order) => order.name === code || order.orders?.includes(code)
	);
	emit("load-order", listed?.name || code);
}

watch(query, (text) => {
	clearTimeout(scanTimer);
	if (completeOrderCode(text)) scanTimer = setTimeout(loadScanned, SCAN_PAUSE_MS);
});
onUnmounted(() => clearTimeout(scanTimer));

// Only for the badge colour: PT blue, CV violet.
const jenisCompany = (company) => (/(^|[\s,])CV\b/i.test(company || "") ? "CV" : "PT");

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
		delete parts.value[name];
		return;
	}
	busy.value = `${name}:detail`;
	try {
		const order = await call("nextend.pos_order.get_order", { name });
		details.value[name] = order.items || [];
			parts.value[name] = order.parts || [];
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
