<template>
	<div v-if="showList" class="mb-4">
		<label class="block text-sm font-medium text-gray-700 mb-2 text-start">
			{{ __("Warehouse") }}
			<span v-if="uom" class="font-normal text-gray-400">{{
				__("(stock in {0})", [uom])
			}}</span>
		</label>
		<template v-for="section in sections" :key="section.key">
			<div
				v-if="section.key === 'outside'"
				class="flex items-baseline justify-between gap-2 mt-3 mb-1.5"
			>
				<span class="text-xs font-semibold text-gray-600">{{
					__("Other Warehouses")
				}}</span>
				<span v-if="!orderMode" class="text-[11px] text-orange-700" data-test="outside-hint">
					{{
						branchCovers
							? __("Perlu persetujuan Kepala Toko")
							: __("Branch stock is short - pick up from the warehouse")
					}}
				</span>
			</div>
			<div class="flex flex-col gap-2">
				<button
					v-for="row in section.rows"
					:key="row.warehouse"
					type="button"
					:disabled="isDisabled(row)"
					@click="select(row)"
					:class="[
						'rounded-xl px-3 py-2.5 flex items-center justify-between gap-2.5 text-start transition-colors touch-manipulation',
						isActive(row)
							? 'bg-blue-600 text-white shadow-lg ring-2 ring-blue-300'
							: isDisabled(row)
							? 'bg-gray-50 text-gray-400 cursor-not-allowed'
							: 'bg-gray-100 text-gray-700 hover:bg-gray-200 active:bg-gray-300',
					]"
				>
					<div class="flex items-center gap-2 min-w-0">
						<span
							class="w-4 h-4 rounded-full border-2 flex-shrink-0"
							:class="
								isActive(row) ? 'border-white bg-white' : 'border-gray-300'
							"
						/>
						<span class="font-semibold text-sm truncate">{{
							row.warehouse_name
						}}</span>
						<span
							v-if="row.company_abbr"
							class="text-[10px] font-mono font-bold px-1.5 py-0.5 rounded flex-shrink-0"
							:class="
								isActive(row)
									? 'bg-white/25'
									: 'bg-blue-100 text-blue-700'
							"
						>
							{{ row.company_abbr }}
						</span>
					</div>
					<div class="flex flex-col items-end flex-shrink-0">
						<span
							class="text-sm font-bold"
							:class="
								row.stock_qty <= 0
									? isActive(row)
										? 'text-red-100'
										: 'text-red-600'
									: ''
							"
						>
							{{ formatQty(row.stock_qty) }}{{ uom ? " " + uom : "" }}
						</span>
						<span
							v-if="takeOf(row)"
							class="text-[11px] font-semibold"
							:class="isActive(row) ? 'text-blue-100' : 'text-blue-700'"
						>
							{{ __("Diambil {0}", [formatQty(takeOf(row)) + (uom ? " " + uom : "")]) }}
						</span>
					</div>
				</button>
			</div>
		</template>
		<p
			v-if="pickSummary"
			class="text-xs text-blue-800 bg-blue-50 border border-blue-200 rounded-lg p-2 mt-2"
		>
			{{ pickSummary }}
		</p>
		<p
			v-if="pick.shortfall > 0"
			class="text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg p-2 mt-2"
		>
			{{
				__("Stok kurang {0} dari jumlah {1} yang diminta.", [
					formatQty(pick.shortfall) + (uom ? " " + uom : ""),
					formatQty(wanted),
				])
			}}
		</p>
		<div
			v-if="needsApproval"
			data-test="cabang-lain"
			class="mt-2 rounded-lg border border-amber-200 bg-amber-50 p-2 text-start"
		>
			<p class="text-xs text-amber-900">
				{{
					__("Stok cabang ini masih cukup ({0}). Ambil dari {1} perlu persetujuan Kepala Toko.", [
						formatQty(branchStock) + (uom ? " " + uom : ""),
						selectedRow.warehouse_name,
					])
				}}
			</p>
			<label :for="reasonId" class="mt-2 block text-xs font-semibold text-gray-800">{{
				__("Alasan ambil dari cabang lain")
			}}</label>
			<input
				:id="reasonId"
				:value="reason"
				type="text"
				maxlength="140"
				data-test="alasan-cabang-lain"
				:placeholder="__('Contoh: lebih dekat ke alamat customer')"
				:aria-describedby="needsReason ? `${reasonId}-wajib` : undefined"
				class="mt-1 h-11 w-full rounded-lg border border-gray-300 bg-white px-3 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
				@input="emit('update:reason', $event.target.value)"
			/>
			<p v-if="needsReason" :id="`${reasonId}-wajib`" class="mt-1 text-xs text-red-700">
				{{ __("Isi alasannya dulu supaya bisa disimpan.") }}
			</p>
		</div>
		<p
			v-else-if="orderMode && outsidePicked"
			class="text-xs text-gray-700 bg-gray-50 border border-gray-200 rounded-lg p-2 mt-2"
		>
			{{ __("Sales Order: gudang ditentukan saat barang dikirim.") }}
		</p>
		<p
			v-if="storeStockNotice"
			:class="[
				'text-xs rounded-lg p-2 mt-2 border',
				storeStockNotice.blocking
					? 'text-gray-700 bg-gray-50 border-gray-200'
					: 'text-amber-800 bg-amber-50 border-amber-200',
			]"
		>
			{{ storeStockNotice.message }}
		</p>
		<p
			v-if="selectedCrossCompany"
			class="text-xs text-orange-700 bg-orange-50 border border-orange-200 rounded-lg p-2 mt-2 flex items-center gap-1.5"
		>
			<svg
				class="w-4 h-4 flex-shrink-0"
				fill="none"
				stroke="currentColor"
				viewBox="0 0 24 24"
			>
				<path
					stroke-linecap="round"
					stroke-linejoin="round"
					stroke-width="2"
					d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z"
				/>
			</svg>
			{{
				__(
					"Different company from your session ({0}) - this sale will split into 2 receipts.",
					[selectedCrossCompany.company]
				)
			}}
		</p>
	</div>
</template>

<script setup>
/**
 * Warehouse + stock picker for the item add/edit dialogs.
 *
 * Reused by ItemSelectionDialog (mode 'uom') and EditItemDialog - a single
 * source of truth for "which warehouse, with what stock, should this cart
 * row come from". POS Settings' own warehouse picker is unrelated to this
 * component and always stays locked to POS Profile.warehouse.
 *
 * Rows come in session tiers (pos_next.api.items.get_session_scope): the
 * branch (native warehouse + rest of its Warehouse Group) first, then the
 * branch companies' other warehouses. Those may always be picked and then
 * supply first; while the branch itself could cover `qty` the pick needs a
 * reason (`reason`, `needs-reason`) and the Kepala Toko's approval
 * (nextend.cabang_lain decides). Not for a Sales Order (`orderMode`): its
 * warehouse is chosen when the goods ship.
 *
 * `qty` is what the whole cart needs of the item and decides whether the branch
 * covers it. `lineQty` is this line alone: what is drawn is previewed for it, from
 * the stock the other lines (`taken`) leave.
 *
 * `autoSelect` (add dialog): the selection follows the tier rule
 * (pickSessionWarehouse) for this line's quantity until the cashier picks a row
 * by hand. Without it (edit dialog) the row's own warehouse is kept.
 *
 * Self-hiding: renders nothing when the cashier has no more than one
 * candidate warehouse (no nextend Warehouse Group) - falls back to today's
 * single-warehouse behavior.
 *
 * Only rows with stock > 0 are listed; the selected row stays visible even
 * at 0 so the cashier can see where the cart row currently comes from.
 *
 * Rows the qty is drawn from are highlighted like the selection, with a
 * "Diambil" badge (previewWarehousePick), whenever it is not simply the
 * selected row alone - e.g. 3 Kg against 2 Kg in the store: the store row
 * takes 2, the picked warehouse the other 1.
 *
 * Store stock first: while the session (native) warehouse can cover `qty`,
 * another branch warehouse is locked when POS Settings.store_stock_first is
 * on, and only warned about when it is off. The server draws the session
 * warehouse first either way when the setting is on (split_invoice.py).
 */
import { call } from "@/utils/apiWrapper";
import { usePOSSettingsStore } from "@/stores/posSettings";
import { previewWarehousePick, usableStock } from "@/utils/saleSplit";
import { pickSessionWarehouse } from "@/utils/stockValidator";
import { computed, ref, useId, watch } from "vue";

const props = defineProps({
	itemCode: { type: String, default: "" },
	uom: { type: String, default: "" },
	posProfile: { type: String, default: "" },
	modelValue: { type: String, default: "" },
	// Requested quantity in `uom` - tells whether the branch can cover it
	qty: { type: Number, default: 0 },
	// This line's quantity in `uom`; `qty` when not given
	lineQty: { type: Number, default: null },
	// Stock other cart lines of the item draw, {warehouse: qty} in `uom`
	taken: { type: Object, default: () => ({}) },
	autoSelect: { type: Boolean, default: false },
	// The cart row was already pinned by hand (edit dialog)
	manual: { type: Boolean, default: false },
	// Why the goods come from another branch (v-model:reason)
	reason: { type: String, default: "" },
	orderMode: { type: Boolean, default: false },
});

const emit = defineEmits([
	"update:modelValue",
	"warehouse-stock",
	"picked-by-hand",
	"pick-stock",
	"update:reason",
	"needs-reason",
]);
const reasonId = useId();

const settingsStore = usePOSSettingsStore();

const warehouses = ref([]);
const loading = ref(false);
const pickedByHand = ref(false);
watch(pickedByHand, (value) => emit("picked-by-hand", value), { immediate: true });

const visibleRows = computed(() =>
	warehouses.value.filter(
		(w) => Number(w.stock_qty) > 0 || w.warehouse === props.modelValue
	)
);

const showList = computed(() => warehouses.value.length > 1 && visibleRows.value.length > 0);

const sections = computed(() =>
	[
		{ key: "branch", rows: visibleRows.value.filter((w) => w.tier !== "outside") },
		{ key: "outside", rows: visibleRows.value.filter((w) => w.tier === "outside") },
	].filter((section) => section.rows.length)
);

const branchStock = computed(() =>
	warehouses.value
		.filter((w) => w.tier !== "outside")
		.reduce((sum, w) => sum + usableStock(w, props.qty), 0)
);

const branchCovers = computed(() => branchStock.value + 1e-9 >= props.qty);

const nativeStock = computed(() =>
	warehouses.value
		.filter((w) => w.tier === "native")
		.reduce((sum, w) => sum + usableStock(w, props.qty), 0)
);

// The session warehouse alone covers what the cart row needs
const storeCovers = computed(() => nativeStock.value > 0 && nativeStock.value >= props.qty);

const isStoreLocked = (row) =>
	row.tier === "branch" && settingsStore.storeStockFirst && storeCovers.value;

const isDisabled = isStoreLocked;

const selectedRow = computed(
	() => warehouses.value.find((w) => w.warehouse === props.modelValue) || null
);

const isManual = computed(() => pickedByHand.value || props.manual);
const outsidePicked = computed(() => isManual.value && selectedRow.value?.tier === "outside");
const needsApproval = computed(
	() =>
		outsidePicked.value && !props.orderMode && props.qty > 0 && branchCovers.value && showList.value
);
const needsReason = computed(() => needsApproval.value && !props.reason.trim());
watch(needsReason, (value) => emit("needs-reason", value), { immediate: true });

const wanted = computed(() => props.lineQty ?? props.qty);

// What is left for this line
const available = computed(() =>
	warehouses.value.map((row) => ({
		...row,
		stock_qty: Math.max(0, (Number(row.stock_qty) || 0) - (props.taken[row.warehouse] || 0)),
	}))
);

const pick = computed(() =>
	previewWarehousePick(available.value, wanted.value, {
		selected: props.modelValue,
		manual: isManual.value,
		storeStockFirst: settingsStore.storeStockFirst,
	})
);

// Only once the qty no longer comes from the selected row alone
const splitShown = computed(() => {
	const { chunks } = pick.value;
	return chunks.length > 1 || (chunks.length === 1 && chunks[0].warehouse !== props.modelValue);
});

const takeByWarehouse = computed(() =>
	splitShown.value
		? Object.fromEntries(pick.value.chunks.map((chunk) => [chunk.warehouse, chunk.qty]))
		: {}
);

const takeOf = (row) => takeByWarehouse.value[row.warehouse] || 0;

// Highlighted like the selection: the selected row, and every row the qty is
// drawn from (the store row too when it covers part of the qty)
const isActive = (row) => row.warehouse === props.modelValue || takeOf(row) > 0;

const pickSummary = computed(() => {
	if (!splitShown.value) return null;
	const parts = pick.value.chunks.map((chunk) => {
		const name =
			warehouses.value.find((w) => w.warehouse === chunk.warehouse)?.warehouse_name ||
			chunk.warehouse;
		return `${name} ${formatQty(chunk.qty)}${props.uom ? " " + props.uom : ""}`;
	});
	return __("Diambil dari: {0}", [parts.join(" + ")]);
});

const storeStockNotice = computed(() => {
	const nativeName = warehouses.value.find((w) => w.tier === "native")?.warehouse_name;
	if (!nativeName || nativeStock.value <= 0 || outsidePicked.value) return null;
	const stock = `${formatQty(nativeStock.value)}${props.uom ? " " + props.uom : ""}`;

	if (settingsStore.storeStockFirst) {
		if (storeCovers.value && sections.value.some((s) => s.rows.some(isStoreLocked))) {
			return {
				blocking: true,
				message: __(
					"Stok {0} masih cukup ({1}) - wajib dihabiskan dulu sebelum mengambil dari gudang lain.",
					[nativeName, stock]
				),
			};
		}
		if (!splitShown.value && selectedRow.value && selectedRow.value.tier !== "native") {
			return {
				blocking: false,
				message: __("Stok {0} ({1}) dipakai dulu, sisanya diambil dari gudang lain.", [
					nativeName,
					stock,
				]),
			};
		}
		return null;
	}

	if (pickedByHand.value && selectedRow.value?.tier === "branch") {
		return {
			blocking: false,
			message: __(
				"Stok {0} masih ada ({1}). Sebaiknya habiskan stok toko dulu sebelum mengambil dari gudang lain.",
				[nativeName, stock]
			),
		};
	}
	return null;
});

const selectedCrossCompany = computed(() =>
	selectedRow.value && !selectedRow.value.is_native_company ? selectedRow.value : null
);

watch(selectedRow, (row) => emit("warehouse-stock", row), { immediate: true });

// Stock the qty is drawn from across the warehouses (null without a list)
watch(
	() => (showList.value ? pick.value.chunks.reduce((sum, c) => sum + c.qty, 0) : null),
	(qty) => emit("pick-stock", qty),
	{ immediate: true }
);

function autoSelect() {
	if (!props.autoSelect || pickedByHand.value) return;
	const warehouse = pickSessionWarehouse(available.value, wanted.value);
	if (warehouse && warehouse !== props.modelValue) emit("update:modelValue", warehouse);
}

watch(() => [props.qty, wanted.value, JSON.stringify(props.taken)], autoSelect);

// The session warehouse covers the qty again under store_stock_first: a
// branch pick is no longer allowed.
watch(
	() => selectedRow.value && isDisabled(selectedRow.value),
	(disabled) => {
		if (disabled && warehouses.value.length) {
			emit("update:modelValue", warehouses.value[0].warehouse);
		}
	}
);

function formatQty(qty) {
	const num = Number(qty) || 0;
	return num % 1 === 0 ? String(num) : num.toFixed(2);
}

function select(row) {
	if (isDisabled(row)) return;
	pickedByHand.value = true;
	emit("update:modelValue", row.warehouse);
}

async function load() {
	if (!props.itemCode || !props.posProfile) {
		warehouses.value = [];
		return;
	}

	loading.value = true;
	try {
		const response = await call("pos_next.api.items.get_item_warehouse_stock", {
			item_code: props.itemCode,
			uom: props.uom,
			pos_profile: props.posProfile,
		});
		warehouses.value = response || [];

		const hasCurrentSelection = warehouses.value.some((w) => w.warehouse === props.modelValue);
		if (!hasCurrentSelection && warehouses.value.length > 0) {
			emit("update:modelValue", warehouses.value[0].warehouse);
		}
		autoSelect();
	} catch (err) {
		console.error("Error loading warehouse stock:", err);
		warehouses.value = [];
	} finally {
		loading.value = false;
	}
}

watch(
	() => [props.itemCode, props.uom, props.posProfile],
	([itemCode], previous) => {
		if (itemCode !== previous?.[0]) pickedByHand.value = false;
		load();
	},
	{ immediate: true }
);

defineExpose({ warehouses, load });
</script>
