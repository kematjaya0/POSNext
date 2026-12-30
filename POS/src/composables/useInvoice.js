import { createResource } from "frappe-ui";
import { computed, ref, toRaw } from "vue";
import { isOffline, getCachedItem } from "@/utils/offline";
import { useSerialNumberStore } from "@/stores/serialNumber";
import { CoalescingMutex } from "@/utils/mutex";
import { logger } from "@/utils/logger";
import { roundCurrency } from "@/utils/currency";
import { getAddonCarrierItem } from "@/utils/itemAddons";
import { generateUUID } from "@/utils/offline/uuid";
import { saleRowKey } from "@/utils/saleSplit";
import { getSelectedUomPrice } from "@/utils/itemPricing";
import { localIso } from "@/utils/tanggal";
import { checkPosOrderLines, groupPosOrderRows } from "@/utils/posOrderLines";

const log = logger.create("Invoice");

let lineCounter = 0;
/** Id of a cart line: a line is no longer told apart by item_code + uom (see addItem). */
export function newLineId() {
	try {
		if (globalThis.crypto?.randomUUID) return globalThis.crypto.randomUUID();
	} catch {
		// insecure context: fall back to the counter
	}
	lineCounter += 1;
	return `L${Date.now().toString(36)}-${lineCounter}`;
}

/** A line the same item may be added onto: not tinted, no typed (open) price. */
export function isPlainLine(line) {
	return !line.tinting && line.is_rate_manually_edited !== 1;
}

/**
 * The warehouse picked by hand for a line, "" without a pick. Plain cans of one
 * item + UOM share a line only when this is the same.
 */
export function warehousePick(row) {
	return (row.warehouse_manual && row.warehouse) || "";
}

/** Same line key of two rows of one item: item + UOM. */
function sameItemUom(line, itemCode, uom) {
	return line.item_code === itemCode && (line.uom || line.stock_uom) === uom;
}

const REASON_TINTING =
	"No. job mesin dan HPP tinta (lebih dari 0) wajib diisi sebelum baris tinta dipakai.";

/**
 * Indonesian reason when a tinted line has no job number or no HPP, else "".
 * Such a line would reach the matching of the machine file with no cost.
 */
export function invalidTintingReason(items) {
	for (const item of items || []) {
		if (!item.tinting || item.is_free_item) continue;
		const job = String(item.tinting.job || "").trim();
		const hpp = Number.parseFloat(item.tinting.hpp_tinta) || 0;
		if (!job || !(hpp > 0)) return `${item.item_name || item.item_code}: ${REASON_TINTING}`;
	}
	return "";
}

// Shared mutex for invoice submission across all useInvoice instances
// This prevents duplicate invoice creation from rapid clicks or concurrent submissions
const submitMutex = new CoalescingMutex({
	timeout: 60000,
	name: "InvoiceSubmit",
});

export function useInvoice() {
	// Serial Number Store for returning serials when items are removed
	const serialStore = useSerialNumberStore();

	function resolveCustomerName() {
		return customer.value?.name || customer.value || defaultCustomerName.value || null;
	}

	// State
	const invoiceItems = ref([]);
	const customer = ref(null);
	const defaultCustomerName = ref(null);
	const payments = ref([]);
	const salesTeam = ref([]); // Sales team for Sales Invoice
	const posProfile = ref(null);
	const posOpeningShift = ref(null); // POS Opening Shift name
	const additionalDiscount = ref(0);
	const couponCode = ref(null);
	/** nextend POS Order (SPG order) this cart pays for - its rows are read-only */
	const posOrder = ref(null);
	const posOrderApprovalState = ref(null);
	// Sales Person of the loaded SPG order - the invoice is credited to them
	const posOrderSalesPerson = ref(null);
	// Display name of that SPG (cart strip)
	const posOrderSpgName = ref(null);
	/** Role of the loaded order's maker: "SPG" or "Kepala Toko" */
	const posOrderPeran = ref("SPG");
	// What the slip shows and the cashier scans: the group code of a PT/CV
	// order (posOrder is its first order, sent as custom_pos_order)
	const posOrderCode = ref(null);
	/** Direct sale: SPG the cashier picked in the cart ({ sales_person, sales_person_name }), null = none */
	const directSalesPerson = ref(null);
	/** nextend Pengiriman: Dikirim as the loaded order's SPG chose it ({ alamat, catatan }), null = taken along */
	const posOrderDelivery = ref(null);
	const spgFaktur = ref(null);
	/** nextend Pengiriman: the sale's delivery as Sales Invoice fields, null = taken along */
	const delivery = ref(null);
	/** nextend Treasury: the transfer's sender/date/reference/proof as document fields, null = no transfer */
	const transfer = ref(null);
	/** nextend Faktur Pajak: { nextend_minta_faktur: 1 } when the customer asked for a tax invoice, null = no */
	const faktur = ref(null);
	// Sales tax rows per company the session bills (get_company_taxes). A row
	// is taxed by the company its stock is billed to, like the split invoices.
	const taxRulesByCompany = ref({});
	const taxCompany = ref(null); // POS Profile company: rows not split elsewhere
	let taxChunksOf = null; // (item) => [{ company, qty }], set by the cart store

	// Submission state - prevents duplicate submissions
	const isSubmitting = ref(false);

	// Performance: Incrementally maintained aggregates (updated on add/remove/change)
	// This avoids O(n) array reductions on every reactive change
	const _cachedSubtotal = ref(0);
	const _cachedTotalTax = ref(0);
	const _cachedTotalDiscount = ref(0);
	const _cachedTotalPaid = ref(0);

	// Resources
	const updateInvoiceResource = createResource({
		url: "pos_next.api.invoices.update_invoice",
		makeParams(params) {
			return { data: JSON.stringify(params.data) };
		},
		auto: false,
	});

	const submitInvoiceResource = createResource({
		url: "pos_next.api.invoices.submit_invoice",
		makeParams(params) {
			return {
				invoice: JSON.stringify(params.invoice),
				data: JSON.stringify(params.data || {}),
			};
		},
		auto: false,
		onError(error) {
			// Store the full error details for later access
			console.error("submitInvoiceResource onError:", error);

			// Attach the resource's error data to the error object
			if (submitInvoiceResource.error) {
				error.resourceError = submitInvoiceResource.error;
			}
		},
	});

	const validateCartItemsResource = createResource({
		url: "pos_next.api.invoices.validate_cart_items",
		makeParams({ items, pos_profile }) {
			return {
				items: JSON.stringify(items),
				pos_profile: pos_profile,
			};
		},
		auto: false,
	});

	const applyOffersResource = createResource({
		url: "pos_next.api.invoices.apply_offers",
		makeParams({ invoice_data, selected_offers }) {
			const params = {
				invoice_data: JSON.stringify(invoice_data),
			};

			if (selected_offers && selected_offers.length) {
				params.selected_offers = JSON.stringify(selected_offers);
			}

			return params;
		},
		auto: false,
	});

	const calculateCouponDiscountResource = createResource({
		url: "pos_next.api.offers.calculate_coupon_discount",
		auto: false,
	});

	const getItemDetailsResource = createResource({
		url: "pos_next.api.items.get_item_details",
		auto: false,
	});

	/**
	 * Resolve UOM pricing from IndexedDB or server.
	 * Offline: reads item from IndexedDB for persisted uom_prices and conversion data.
	 * Online: fetches from server for customer-specific rates.
	 * @param {Object} item - Item with item_code, rate, price_list_rate
	 * @param {string} uom - Target UOM
	 * @param {number} conversionFactor - UOM conversion factor
	 * @param {number} qty - Quantity for pricing
	 * @returns {Promise<{rate: number, price_list_rate: number}>}
	 */
	async function resolveUomPricing(item, uom, conversionFactor, qty) {
		const selectedPrice = await getSelectedUomPrice(item, posProfile.value, uom);
		if (selectedPrice) return selectedPrice;
		// When online, fetch server pricing for customer-specific rates
		if (!isOffline()) {
			try {
				const itemDetails = await getItemDetailsResource.submit({
					item_code: item.item_code,
					pos_profile: posProfile.value,
					customer: resolveCustomerName(),
					qty,
					uom,
				});
				return {
					rate: itemDetails.price_list_rate || itemDetails.rate,
					price_list_rate: itemDetails.price_list_rate,
				};
			} catch (err) {
				log.warn("Server UOM pricing unavailable, resolving from IndexedDB", err);
			}
		}

		// Offline: resolve from IndexedDB
		const cachedItem = await getCachedItem(item.item_code);
		const source = cachedItem || item;

		let rate;
		if (source.uom_prices?.[uom]) {
			rate = source.uom_prices[uom];
		} else {
			const baseRate = source.price_list_rate || source.rate || 0;
			const currentConversion = source.conversion_factor || 1;
			rate = (baseRate / currentConversion) * conversionFactor;
		}

		return { rate, price_list_rate: rate };
	}

	const getTaxesResource = createResource({
		url: "pos_next.api.pos_profile.get_company_taxes",
		auto: false,
	});

	const getDefaultCustomerResource = createResource({
		url: "pos_next.api.pos_profile.get_default_customer",
		makeParams({ pos_profile }) {
			return { pos_profile };
		},
		auto: false,
	});

	const cleanupDraftsResource = createResource({
		url: "pos_next.api.invoices.cleanup_old_drafts",
		auto: false,
	});

	// ========================================================================
	// COMPUTED TOTALS - IMPORTANT: Subtotal uses price_list_rate (original price)
	// ========================================================================
	// Each tax row of the template is either included in the price or added on
	// top ("Included in Print Rate"), per company the row is billed to:
	//
	// - Subtotal: Sum of (price_list_rate × quantity) = prices as sold
	// - Tax: included tax (extracted from prices, display only) + added tax
	// - Grand Total = Subtotal - Discount + added tax
	//
	// This ensures included tax is never counted twice.
	// ========================================================================
	// Use roundCurrency for monetary totals to match ERPNext's currency precision (from System Settings)
	const subtotal = computed(() => roundCurrency(_cachedSubtotal.value));
	const totalTax = computed(() => roundCurrency(_cachedTotalTax.value));
	const totalDiscount = computed(() =>
		roundCurrency(_cachedTotalDiscount.value + (additionalDiscount.value || 0))
	);
	// Summed from the rows, not kept incrementally: it decides what the
	// customer pays, so it must never drift from the rows.
	const addedTax = computed(() =>
		roundCurrency(
			invoiceItems.value.reduce(
				(sum, item) => sum + (item.added_tax_amount || 0) + addonTotals(item).added,
				0
			)
		)
	);
	const grandTotal = computed(() => {
		const discount = _cachedTotalDiscount.value + (additionalDiscount.value || 0);
		return roundCurrency(_cachedSubtotal.value + addedTax.value - discount);
	});
	const totalPaid = computed(() => _cachedTotalPaid.value);

	const remainingAmount = computed(() => {
		return grandTotal.value - totalPaid.value;
	});

	const canSubmit = computed(() => {
		return (
			invoiceItems.value.length > 0 && remainingAmount.value <= 0.01 // Allow small rounding differences
		);
	});

	// Actions
	/** Join a note typed when re-adding an item onto the row's existing note. */
	function mergeKeterangan(current, incoming) {
		const note = (incoming || "").trim();
		if (!note || current === note) return current || "";
		return current ? `${current}; ${note}` : note;
	}

	/** Lines of the item + UOM that carry a tinting job (one machine job each). */
	function tintedLinesOf(itemCode, uom) {
		return invoiceItems.value.filter(
			(i) => !i.is_free_item && i.tinting && i.item_code === itemCode && i.uom === uom
		);
	}

	/** The line plain cans of the item + UOM + picked warehouse are added onto, if any. */
	function findPlainLine(itemCode, uom, pick = "") {
		return invoiceItems.value.find(
			(i) =>
				i.item_code === itemCode &&
				i.uom === uom &&
				isPlainLine(i) &&
				warehousePick(i) === pick
		);
	}

	/**
	 * Find the line a cart action means. `ref` is a line_id, or an item_code (old
	 * callers, drafts from before line ids): then the first line of the item
	 * (and UOM) answers.
	 */
	function findLine(ref, uom = null, { paid = false } = {}) {
		if (ref && typeof ref === "object") ref = ref.line_id || ref.item_code;
		if (!ref) return undefined;
		const byId = invoiceItems.value.find((i) => i.line_id && i.line_id === ref);
		if (byId) return byId;
		return invoiceItems.value.find(
			(i) => i.item_code === ref && (!uom || i.uom === uom) && !(paid && i.is_free_item)
		);
	}

	/** Give every line without an id one (carts and drafts saved before line ids). */
	function ensureLineIds() {
		for (const line of invoiceItems.value) {
			if (!line.line_id) line.line_id = newLineId();
		}
	}

	/**
	 * Add `quantity` of an item. One line per item + UOM + warehouse picked by hand
	 * (warehousePick), except that a tinted can (own machine job, HPP tinta and
	 * price) never shares a line with plain cans or with another job. `options.into`: the line_id of a tinted line of the item
	 * adds onto that line only (same colour again); "new" always starts a new line
	 * (loading saved invoices, "another colour").
	 * @returns {Object|null} the line the quantity went to, null when the asked
	 *   line is no longer in the cart
	 */
	function addItem(item, quantity = 1, options = {}) {
		const itemUom = item.uom || item.stock_uom;
		let existingItem;
		if (options.into && options.into !== "new") {
			existingItem = tintedLinesOf(item.item_code, itemUom).find(
				(i) => i.line_id === options.into
			);
			if (!existingItem) return null;
		} else if (options.into !== "new") {
			existingItem = findPlainLine(item.item_code, itemUom, warehousePick(item));
		}

		if (existingItem) {
			// Store old values before update for incremental cache adjustment.
			// Same rate as the cache uses elsewhere: the typed price on a line whose
			// price was edited (a tinted can), otherwise price_list_rate.
			const effectiveRate =
				existingItem.is_rate_manually_edited === 1
					? existingItem.rate
					: existingItem.price_list_rate || existingItem.rate;
			const oldAmount = roundCurrency(existingItem.quantity * roundCurrency(effectiveRate));
			const oldTax = existingItem.tax_amount || 0;
			const oldDiscount = existingItem.discount_amount || 0;

			// For serial items, merge the serial numbers
			if (existingItem.has_serial_no && item.serial_no) {
				const existingSerials = existingItem.serial_no
					? existingItem.serial_no.split("\n").filter((s) => s.trim())
					: [];
				const newSerials = item.serial_no.split("\n").filter((s) => s.trim());
				// Combine serials (avoid duplicates)
				const allSerials = [...new Set([...existingSerials, ...newSerials])];
				existingItem.serial_no = allSerials.join("\n");
				// For serial items, quantity must match serial count
				existingItem.quantity = allSerials.length;
			} else {
				existingItem.quantity += quantity;
			}
			existingItem.keterangan = mergeKeterangan(existingItem.keterangan, item.keterangan);
			if (item.alasan_cabang_lain) existingItem.alasan_cabang_lain = item.alasan_cabang_lain;
			recalculateItem(existingItem);

			// Update cache incrementally (new values - old values)
			_cachedSubtotal.value +=
				roundCurrency(existingItem.quantity * roundCurrency(effectiveRate)) - oldAmount;
			_cachedTotalTax.value += (existingItem.tax_amount || 0) - oldTax;
			_cachedTotalDiscount.value += (existingItem.discount_amount || 0) - oldDiscount;
			return existingItem;
		}
		const newItem = {
			line_id: item.line_id || newLineId(),
			item_code: item.item_code,
			item_name: item.item_name,
			custom_selling_price_list: item.custom_selling_price_list || null,
			rate: item.rate || item.price_list_rate || 0,
			price_list_rate: item.price_list_rate || item.rate || 0,
			quantity: quantity,
			discount_amount: 0,
			discount_percentage: 0,
			tax_amount: 0,
			amount: quantity * (item.rate || item.price_list_rate || 0),
			stock_qty: item.stock_qty || 0,
			image: item.image,
			uom: item.uom || item.stock_uom,
			stock_uom: item.stock_uom,
			conversion_factor: item.conversion_factor || 1,
			warehouse: item.warehouse,
			keterangan: mergeKeterangan("", item.keterangan),
			actual_batch_qty: item.actual_batch_qty || 0,
			has_batch_no: item.has_batch_no || 0,
			has_serial_no: item.has_serial_no || 0,
			batch_no: item.batch_no,
			serial_no: item.serial_no,
			item_uoms: item.item_uoms || [], // Available UOMs for this item
			// Add item_group and brand for offer eligibility checking
			item_group: item.item_group,
			brand: item.brand,
			// Resolved barcode flag - prevents editing qty/uom/rate for weighted/priced barcodes
			is_resolved_barcode: item.is_resolved_barcode || false,
			// Stock validation fields — needed for qty increase checks in cart
			actual_qty: item.actual_qty ?? 0,
			outside_qty: item.outside_qty ?? 0,
			is_stock_item: item.is_stock_item ?? 1,
			is_bundle: item.is_bundle || false,
			allow_negative_stock: item.allow_negative_stock || 0,
			is_already_discounted: item.is_already_discounted || 0,
			discount_source: item.discount_source || "",
		};
		if (item.warehouse_manual) newItem.warehouse_manual = true;
		if (item.alasan_cabang_lain) newItem.alasan_cabang_lain = item.alasan_cabang_lain;
		invoiceItems.value.push(newItem);
		// Recalculate the newly added item to apply taxes
		recalculateItem(newItem);

		// Update cache incrementally (add new item values)
		// Use rounded price_list_rate for subtotal to match ERPNext
		const priceListRate = newItem.price_list_rate || newItem.rate;
		_cachedSubtotal.value += roundCurrency(
			newItem.quantity * roundCurrency(priceListRate)
		);
		_cachedTotalTax.value += newItem.tax_amount || 0;
		_cachedTotalDiscount.value += newItem.discount_amount || 0;
		// The reactive proxy, so a caller changing the line is seen by the cart
		return invoiceItems.value[invoiceItems.value.length - 1];
	}

	/**
	 * Removes a line from the invoice
	 * @param {string} itemCode - The line_id of the line (or an item code, for old callers)
	 * @param {string|null} uom - Optional UOM to match an item code when the same item
	 *                            exists with different UOMs. Ignored for a line_id.
	 *                            With an item code and no UOM, the first line of the item goes.
	 */
	function removeItem(itemCode, uom = null) {
		if (posOrderApprovalState.value) return;
		const byLineId = invoiceItems.value.find((i) => i.line_id && i.line_id === itemCode);
		let itemToRemove;
		if (byLineId) {
			itemToRemove = byLineId;
		} else if (uom) {
			itemToRemove = invoiceItems.value.find(
				(i) => i.item_code === itemCode && i.uom === uom
			);
		} else {
			itemToRemove = invoiceItems.value.find((i) => i.item_code === itemCode);
		}

		if (itemToRemove) {
			// Update cache incrementally (subtract removed item values)
			// Use effective rate (manually edited rate or price_list_rate)
			const isManuallyEdited = itemToRemove.is_rate_manually_edited === 1;
			const effectiveRate = isManuallyEdited
				? itemToRemove.rate
				: itemToRemove.price_list_rate || itemToRemove.rate;
			_cachedSubtotal.value -= roundCurrency(
				itemToRemove.quantity * roundCurrency(effectiveRate)
			);
			_cachedTotalTax.value -= itemToRemove.tax_amount || 0;
			_cachedTotalDiscount.value -= itemToRemove.discount_amount || 0;
			const addons = addonTotals(itemToRemove);
			_cachedSubtotal.value -= addons.subtotal;
			_cachedTotalTax.value -= addons.tax;

			// Return serial numbers back to cache if item has serials
			if (itemToRemove.serial_no && itemToRemove.has_serial_no) {
				serialStore.returnSerials(itemToRemove.item_code, itemToRemove.serial_no);
			}
		}

		if (byLineId) {
			invoiceItems.value = invoiceItems.value.filter((i) => i.line_id !== itemCode);
		} else if (uom) {
			invoiceItems.value = invoiceItems.value.filter(
				(i) => !(i.item_code === itemCode && i.uom === uom)
			);
		} else {
			invoiceItems.value = invoiceItems.value.filter((i) => i.item_code !== itemCode);
		}
	}

	/**
	 * Updates the quantity of a line in the invoice
	 * @param {string} itemCode - The line_id to update (or an item code, for old callers)
	 * @param {number} quantity - The new quantity value
	 * @param {string|null} uom - Optional UOM to match when same item exists with different UOMs.
	 *                            If provided, only updates the item with matching item_code AND uom.
	 *                            If null, updates the first item matching item_code.
	 */
	function updateItemQuantity(itemCode, quantity, uom = null) {
		const item = findLine(itemCode, uom);

		if (item) {
			// Store old values before update for incremental cache adjustment
			// Use effective rate (manually edited rate or price_list_rate)
			const isManuallyEdited = item.is_rate_manually_edited === 1;
			const effectiveRate = isManuallyEdited ? item.rate : item.price_list_rate || item.rate;
			const oldAmount = roundCurrency(item.quantity * roundCurrency(effectiveRate));
			const oldTax = item.tax_amount || 0;
			const oldDiscount = item.discount_amount || 0;
			const oldQuantity = item.quantity;

			const newQuantity = Number.parseFloat(quantity) || 1;

			// Handle serial number items - adjust serials when quantity changes
			if (item.has_serial_no && item.serial_no) {
				const serialList = item.serial_no.split("\n").filter((s) => s.trim());

				if (newQuantity < oldQuantity) {
					// Quantity decreased - return excess serials to cache
					const serialsToReturn = serialList.slice(newQuantity);
					const serialsToKeep = serialList.slice(0, newQuantity);

					if (serialsToReturn.length > 0) {
						serialStore.returnSerials(itemCode, serialsToReturn);
						item.serial_no = serialsToKeep.join("\n");
					}
				}
				// Note: Increasing quantity for serial items requires selecting new serials
				// which should be handled by reopening the serial dialog
			}

			item.quantity = newQuantity;
			recalculateItem(item);

			// Update cache incrementally (new values - old values)
			// Use effective rate for manually edited items
			_cachedSubtotal.value +=
				roundCurrency(item.quantity * roundCurrency(effectiveRate)) - oldAmount;
			_cachedTotalTax.value += (item.tax_amount || 0) - oldTax;
			_cachedTotalDiscount.value += (item.discount_amount || 0) - oldDiscount;
		}
	}

	function updateItemRate(itemCode, rate, isManualEdit = false) {
		const item = findLine(itemCode);
		if (item) {
			// Store old values before update for incremental cache adjustment
			// Use effective rate (manually edited rate or price_list_rate)
			const wasManuallyEdited = item.is_rate_manually_edited === 1;
			const oldEffectiveRate = wasManuallyEdited
				? item.rate
				: item.price_list_rate || item.rate;
			const oldAmount = roundCurrency(item.quantity * roundCurrency(oldEffectiveRate));
			const oldTax = item.tax_amount || 0;
			const oldDiscount = item.discount_amount || 0;

			const newRate = Number.parseFloat(rate) || 0;

			// Update rate but PRESERVE price_list_rate (original catalog price)
			// This maintains auditability - we can always see the original price
			item.rate = newRate;
			// price_list_rate is NOT updated - it remains the original catalog price

			// Track manual rate edits for audit purposes
			const originalPriceListRate = item.price_list_rate || oldEffectiveRate;
			if (isManualEdit && newRate !== originalPriceListRate) {
				item.is_rate_manually_edited = 1;
				item.original_rate = originalPriceListRate;
			}

			recalculateItem(item);

			// Update cache incrementally (new values - old values)
			// Use the new rate for manually edited items
			const isNowManuallyEdited = item.is_rate_manually_edited === 1;
			const newEffectiveRate = isNowManuallyEdited
				? item.rate
				: item.price_list_rate || item.rate;
			_cachedSubtotal.value +=
				roundCurrency(item.quantity * roundCurrency(newEffectiveRate)) - oldAmount;
			_cachedTotalTax.value += (item.tax_amount || 0) - oldTax;
			_cachedTotalDiscount.value += (item.discount_amount || 0) - oldDiscount;
		}
	}

	function updateItemDiscount(itemCode, discountPercentage) {
		const item = findLine(itemCode);
		if (item) {
			// Validate discount percentage (0-100)
			let validDiscount = Number.parseFloat(discountPercentage) || 0;
			if (validDiscount < 0) validDiscount = 0;
			if (validDiscount > 100) validDiscount = 100;

			// Store old values before update for incremental cache adjustment
			// Use effective rate (manually edited rate or price_list_rate)
			const isManuallyEdited = item.is_rate_manually_edited === 1;
			const effectiveRate = isManuallyEdited ? item.rate : item.price_list_rate || item.rate;
			const oldAmount = roundCurrency(item.quantity * roundCurrency(effectiveRate));
			const oldTax = item.tax_amount || 0;
			const oldDiscount = item.discount_amount || 0;

			item.discount_percentage = validDiscount;
			item.discount_amount = 0; // Let recalculateItem compute it
			recalculateItem(item);

			// Update cache incrementally (new values - old values)
			// Use effective rate for manually edited items
			_cachedSubtotal.value +=
				roundCurrency(item.quantity * roundCurrency(effectiveRate)) - oldAmount;
			_cachedTotalTax.value += (item.tax_amount || 0) - oldTax;
			_cachedTotalDiscount.value += (item.discount_amount || 0) - oldDiscount;
		}
	}

	function calculateDiscountAmount(discount, baseAmount = null) {
		/**
		 * ⭐ SINGLE SOURCE OF TRUTH FOR ALL DISCOUNT CALCULATIONS ⭐
		 *
		 * This function centralizes discount calculation logic.
		 * All components should use this for consistency.
		 *
		 * IMPORTANT: Discounts are ALWAYS calculated on SUBTOTAL (before tax)
		 * This ensures tax is applied AFTER discount, which is the correct order.
		 *
		 * Calculation Order:
		 * 1. Subtotal (item total)
		 * 2. - Discount (calculated here)
		 * 3. = Net Amount
		 * 4. + Tax (on net amount)
		 * 5. = Grand Total
		 *
		 * @param {Object} discount - { percentage, amount, offer }
		 * @param {Number} baseAmount - Base amount to calculate on (defaults to subtotal)
		 * @returns {Number} Calculated discount amount
		 */
		if (!discount) return 0;

		const base = baseAmount !== null ? baseAmount : subtotal.value;

		if (discount.percentage > 0) {
			// Percentage discount on SUBTOTAL (before tax)
			return roundCurrency((base * discount.percentage) / 100);
		} else if (discount.amount > 0) {
			// Fixed amount discount
			return roundCurrency(discount.amount);
		}

		return 0;
	}

	function applyDiscount(discount) {
		/**
		 * Apply coupon discount. Uses line-level updates when provided;
		 * otherwise falls back to header additional discount.
		 * @param {Object} discount - { percentage, amount, name, code, apply_on, line_updates }
		 */
		if (!discount) return;

		if (
			discount.application_mode === "line" ||
			(discount.line_updates && discount.line_updates.length)
		) {
			applyCouponLineDiscounts(discount);
			return;
		}

		// Store coupon code for tracking
		couponCode.value = discount.code || discount.name;

		const baseAmount =
			typeof discount.base_amount === "number" ? discount.base_amount : subtotal.value;

		// Use centralized calculation to handle percentage/amount and clamping
		let discountAmount = calculateDiscountAmount(discount, baseAmount);

		// Clamp discount to the same base the coupon was calculated against
		if (discountAmount > baseAmount) {
			discountAmount = baseAmount;
		}

		// Ensure non-negative
		if (discountAmount < 0) {
			discountAmount = 0;
		}

		// Apply discount as Additional Discount on grand total
		// This preserves item-level pricing rules while applying coupon discount
		additionalDiscount.value = discountAmount;

		// Rebuild cache after applying additional discount
		rebuildIncrementalCache();
	}

	function clearCouponLineDiscounts() {
		invoiceItems.value.forEach((item) => {
			if (!item.coupon_code) return;
			item.coupon_code = null;
			// Restore the offer/manual discount that was on the line before the coupon
			const prePct = Number.parseFloat(item.pre_coupon_discount_percentage);
			const preAmt = Number.parseFloat(item.pre_coupon_discount_amount);
			if (!Number.isNaN(prePct) && prePct > 0) {
				item.discount_percentage = prePct;
				item.discount_amount = 0;
			} else if (!Number.isNaN(preAmt) && preAmt > 0) {
				item.discount_amount = preAmt;
				item.discount_percentage = 0;
			} else {
				item.discount_percentage = 0;
				item.discount_amount = 0;
			}
			item.pre_coupon_discount_percentage = null;
			item.pre_coupon_discount_amount = null;
			recalculateItem(item);
		});
	}

	function applyCouponLineDiscounts(discount) {
		/**
		 * Apply POS Coupon discounts on matrix-eligible lines only.
		 * Snapshot any pre-coupon line discount so clear/revalidate can restore
		 * it (eligible lines should normally have none per Exclusion Rules 5.3).
		 * @param {Object} discount - { code, line_updates, amount, name, type }
		 */
		if (!discount) return;

		clearCouponLineDiscounts();
		additionalDiscount.value = 0;
		couponCode.value = discount.code || discount.name;

		const updates = discount.line_updates || [];
		const matchedIndexes = new Set();

		updates.forEach((update) => {
			const lineKey = update.line_key;
			let itemIndex = -1;

			// Prefer explicit 0-based cart index from the server
			const numericKey = Number(lineKey);
			if (
				lineKey !== null &&
				lineKey !== undefined &&
				lineKey !== "" &&
				Number.isInteger(numericKey) &&
				numericKey >= 0 &&
				numericKey < invoiceItems.value.length &&
				!matchedIndexes.has(numericKey)
			) {
				itemIndex = numericKey;
			}

			if (itemIndex < 0 && update.item_code) {
				itemIndex = invoiceItems.value.findIndex(
					(row, index) =>
						!matchedIndexes.has(index) &&
						row.item_code === update.item_code &&
						!row.is_free_item
				);
			}

			if (itemIndex < 0) return;

			const item = invoiceItems.value[itemIndex];
			matchedIndexes.add(itemIndex);

			// Snapshot offer discount before overwriting with combined values
			const preFrac = Number.parseFloat(update.pre_coupon_discount_fraction);
			if (!Number.isNaN(preFrac) && preFrac > 0) {
				item.pre_coupon_discount_percentage = preFrac * 100;
				item.pre_coupon_discount_amount = 0;
			} else {
				item.pre_coupon_discount_percentage = item.discount_percentage || 0;
				item.pre_coupon_discount_amount = item.discount_amount || 0;
			}

			item.coupon_code = discount.code || update.coupon_code || null;
			const pct = Number.parseFloat(update.discount_percentage) || 0;
			const amt = Number.parseFloat(update.discount_amount) || 0;
			// Prefer absolute amount when provided (fixed coupons and max_amount caps).
			// Percentage alone scales with qty locally and can exceed max_amount.
			if (amt > 0) {
				item.discount_amount = amt;
				item.discount_percentage = 0;
			} else if (pct > 0) {
				item.discount_percentage = pct;
				item.discount_amount = 0;
			} else {
				item.discount_percentage = 0;
				item.discount_amount = 0;
			}
			recalculateItem(item);
		});

		rebuildIncrementalCache();
	}

	function removeDiscount() {
		/**
		 * Remove coupon discount (header additional and/or line-level)
		 */
		clearCouponLineDiscounts();
		additionalDiscount.value = 0;
		couponCode.value = null;
		rebuildIncrementalCache();
	}

	// Percent tax rates per company, split by "Included in Print Rate"
	const taxRatesByCompany = computed(() => {
		const rates = {};
		for (const [company, rows] of Object.entries(taxRulesByCompany.value)) {
			const rate = { included: 0, added: 0 };
			for (const taxRule of rows || []) {
				if (
					taxRule.charge_type === "On Net Total" ||
					taxRule.charge_type === "On Previous Row Total"
				) {
					rate[taxRule.included_in_print_rate ? "included" : "added"] +=
						taxRule.rate || 0;
				}
			}
			rates[company] = rate;
		}
		return rates;
	});

	/**
	 * Tax on a gross amount (price after discount) billed to `company`, as
	 * ERPNext taxes that company's invoice: included rates are extracted from
	 * the gross, added rates go on top of the net.
	 * @returns {{net: number, tax: number, added: number}} `added` = the part of
	 *   `tax` the customer pays on top of the price
	 */
	function taxOnGross(gross, company = taxCompany.value) {
		const rate = taxRatesByCompany.value[company] || { included: 0, added: 0 };
		const net = rate.included ? roundCurrency(gross / (1 + rate.included / 100)) : gross;
		const added = roundCurrency((net * rate.added) / 100);
		return { net, tax: roundCurrency(gross - net + added), added };
	}

	/**
	 * Share of a row billed to each company, from the warehouses its stock
	 * ships from (the cart store's split preview). The POS Profile company
	 * takes the whole row when nothing is split.
	 * @returns {Array<{company: string, share: number}>}
	 */
	function rowTaxShares(item) {
		const qtyByCompany = new Map();
		for (const chunk of taxChunksOf?.(item) || []) {
			if (chunk.qty > 0) {
				qtyByCompany.set(
					chunk.company,
					(qtyByCompany.get(chunk.company) || 0) + chunk.qty
				);
			}
		}
		const total = [...qtyByCompany.values()].reduce((sum, qty) => sum + qty, 0);
		if (!total) return [{ company: taxCompany.value, share: 1 }];
		return [...qtyByCompany].map(([company, qty]) => ({ company, share: qty / total }));
	}

	/**
	 * Tell the composable which companies a row's stock is billed to.
	 * @param {(item: Object) => Array<{company: string, qty: number}> | undefined} chunksOf
	 */
	function setTaxChunks(chunksOf) {
		taxChunksOf = chunksOf;
	}

	/**
	 * Totals of a line's add ons (Add On Jual - services charged on top of the
	 * line). Add on amounts are typed by the cashier as the line total (not per
	 * unit) and are taxed like items, by the company of the row's first chunk
	 * (they bill with it, see split_invoice).
	 */
	function addonTotals(item) {
		const gross = roundCurrency(
			(item.addons || []).reduce((sum, a) => sum + (Number.parseFloat(a.amount) || 0), 0)
		);
		if (!gross) return { subtotal: gross, tax: 0, added: 0 };
		const { tax, added } = taxOnGross(gross, rowTaxShares(item)[0].company);
		return { subtotal: gross, tax, added };
	}

	/**
	 * Replace the add ons of a line (its line_id, or item_code + uom).
	 * @param {Array} addons - [{ item_code, addon_group, item_name, amount }]
	 *   Amounts of 0 are dropped.
	 */
	function setItemAddons(itemCode, uom, addons) {
		const item = findLine(itemCode, uom, { paid: true });
		if (!item) return;

		const before = addonTotals(item);
		item.addons = addons
			.map((a) => ({
				item_code: a.item_code || null,
				addon_group: a.addon_group || null,
				item_name: a.item_name,
				amount: roundCurrency(Number.parseFloat(a.amount) || 0),
			}))
			.filter((a) => a.amount > 0);
		if (item.addons.length && !item.addon_key) {
			item.addon_key = generateUUID();
		}
		const after = addonTotals(item);
		_cachedSubtotal.value += after.subtotal - before.subtotal;
		_cachedTotalTax.value += after.tax - before.tax;
	}

	/** Sales Invoice rows for a line's add ons - see nextend.item_addon. */
	function addonRowsForSubmission(item) {
		const carrier = getAddonCarrierItem();
		if (!carrier || !item.addons?.length) return [];
		return item.addons.map((addon) => ({
			item_code: carrier,
			item_name: addon.item_name,
			qty: 1,
			rate: addon.amount,
			price_list_rate: addon.amount,
			warehouse: item.warehouse,
			conversion_factor: 1,
			discount_percentage: 0,
			discount_amount: 0,
			pricing_rules: "",
			is_rate_manually_edited: 0,
			original_rate: null,
			is_free_item: 0,
			custom_addon_item: addon.item_code || null,
			custom_addon_group: addon.addon_group || null,
			custom_addon_parent_key: item.addon_key,
		}));
	}

	/**
	 * Mark a line (its line_id, or item_code + uom) as tinted, or clear it with null.
	 * The HPP tinta is a cost for Sales Approval, not part of the price.
	 * @param {{ job: string, hpp_tinta: number } | null} tinting one total HPP
	 *   tinta; the per tinta detail comes from the machine file.
	 * @returns {{ ok: boolean, reason: string }} an incomplete tinting (no job or
	 *   no HPP) clears the line and says why in Indonesian
	 */
	function setItemTinting(itemCode, uom, tinting) {
		const item = findLine(itemCode, uom, { paid: true });
		if (!item) return { ok: false, reason: "Baris tidak ditemukan di keranjang." };
		const hpp = roundCurrency(Number.parseFloat(tinting?.hpp_tinta) || 0);
		const job = String(tinting?.job || "").trim();
		item.tinting = hpp > 0 && job ? { job, hpp_tinta: hpp } : null;
		if (tinting && !item.tinting) return { ok: false, reason: REASON_TINTING };
		return { ok: true, reason: "" };
	}

	function rebuildIncrementalCache() {
		/**
		 * Rebuild cache from scratch - used when bulk operations modify all items
		 * (e.g., loading tax rules, applying discounts to all items)
		 */
		_cachedSubtotal.value = 0;
		_cachedTotalTax.value = 0;
		_cachedTotalDiscount.value = 0;

		for (const item of invoiceItems.value) {
			// Use manually edited rate if set, otherwise use price_list_rate
			const isManuallyEdited = item.is_rate_manually_edited === 1;
			const effectiveRate = isManuallyEdited ? item.rate : item.price_list_rate || item.rate;
			_cachedSubtotal.value += roundCurrency(item.quantity * roundCurrency(effectiveRate));
			_cachedTotalTax.value += item.tax_amount || 0;
			_cachedTotalDiscount.value += item.discount_amount || 0;
			const addons = addonTotals(item);
			_cachedSubtotal.value += addons.subtotal;
			_cachedTotalTax.value += addons.tax;
		}

		_cachedTotalPaid.value = 0;
		for (const payment of payments.value) {
			_cachedTotalPaid.value += payment.amount || 0;
		}
	}

	/**
	 * Recalculates all pricing fields for an invoice item.
	 *
	 * This function is the single source of truth for item-level calculations,
	 * ensuring consistency between UI display and backend invoice data.
	 *
	 * Calculation Flow:
	 * 1. Base Amount    = price_list_rate × quantity
	 * 2. Discount       = Applied based on percentage or fixed amount
	 * 3. Net Amount     = Base Amount - Discount (may include/exclude tax)
	 * 4. Tax Amount     = Per company the row is billed to, by its tax rows
	 * 5. Final Amount   = Stored in item.amount for backend processing
	 *
	 * Important Design Decisions:
	 * - item.rate always reflects the original list price (price_list_rate)
	 * - Discounts are stored separately (discount_amount, discount_percentage)
	 * - This allows UI to display original prices with clear discount visibility
	 * - Backend receives calculated net rate (amount/quantity) for accurate totals
	 *
	 * Tax Modes (each tax row of the company's template, see taxOnGross):
	 * - Included in print rate: Price includes tax. Extract net = gross / (1 + tax_rate)
	 * - Not included: Tax added on top. Tax = net × tax_rate
	 *
	 * @param {Object} item - Invoice item object with quantity, rates, and discount fields
	 */
	function recalculateItem(item) {
		// Determine the base unit price
		// If rate was manually edited, use the edited rate; otherwise use price_list_rate
		const isManuallyEdited = item.is_rate_manually_edited === 1;
		const effectiveRate = isManuallyEdited ? item.rate : item.price_list_rate || item.rate;
		const roundedRate = roundCurrency(effectiveRate);
		const baseAmount = roundCurrency(item.quantity * roundedRate);

		// Calculate discount from either percentage or fixed amount
		let discountAmount = 0;
		// GWP: exact discount = free_qty * unit_price (no percentage rounding)
		const gwpFreeQty = Number.parseFloat(item.gwp_free_qty) || 0;
		const couponPct = Number.parseFloat(item.discount_percentage) || 0;
		const couponAmt = Number.parseFloat(item.discount_amount) || 0;

		// Coupon (possibly stacked on free-item / offer) must win over the
		// free_item / gwp branches — those would otherwise wipe discount_% and
		// leave Grand Total at the free-item-only amount (coupon toast shows
		// savings but the cart never changes).
		if (item.coupon_code && couponAmt > 0) {
			discountAmount = roundCurrency(couponAmt);
			if (discountAmount > baseAmount) {
				discountAmount = baseAmount;
			}
			item.discount_percentage = 0;
		} else if (item.coupon_code && couponPct > 0) {
			discountAmount = roundCurrency((baseAmount * couponPct) / 100);
			if (discountAmount > baseAmount) {
				discountAmount = baseAmount;
			}
		} else if (item.discount_source === "gwp" && gwpFreeQty > 0) {
			discountAmount = roundCurrency(gwpFreeQty * roundedRate);
			if (discountAmount > baseAmount) {
				discountAmount = baseAmount;
			}
			// Keep exact amount; do not derive % (e.g. 1/3 → 33.33% rounds wrong).
			item.discount_percentage = 0;
		} else if (item.discount_source === "free_item") {
			const bundledFreeQty = Number.parseFloat(item.free_qty) || 0;
			if (bundledFreeQty > 0) {
				discountAmount = roundCurrency(bundledFreeQty * roundedRate);
				if (discountAmount > baseAmount) {
					discountAmount = baseAmount;
				}
				item.discount_percentage = 0;
			}
		} else if (item.discount_percentage > 0) {
			discountAmount = roundCurrency((baseAmount * item.discount_percentage) / 100);
		} else if (item.discount_amount > 0) {
			discountAmount = roundCurrency(item.discount_amount);
			if (discountAmount > baseAmount) {
				discountAmount = baseAmount;
			}
			// Sync percentage when amount is provided directly
			item.discount_percentage = baseAmount > 0 ? (discountAmount / baseAmount) * 100 : 0;
		}
		item.discount_amount = discountAmount;

		// Tax per company the row is billed to (a row split across PT/CV is taxed
		// like the invoices it splits into); the last share takes the rounding.
		// Use currency precision for all monetary calculations to match ERPNext
		const grossAmount = roundCurrency(baseAmount - discountAmount);
		const shares = rowTaxShares(item);
		let grossLeft = grossAmount;
		let netAmount = 0;
		let taxAmount = 0;
		let addedTaxAmount = 0;
		shares.forEach(({ company, share }, index) => {
			const gross =
				index === shares.length - 1 ? grossLeft : roundCurrency(grossAmount * share);
			grossLeft = roundCurrency(grossLeft - gross);
			const part = taxOnGross(gross, company);
			netAmount += part.net;
			taxAmount += part.tax;
			addedTaxAmount += part.added;
		});
		netAmount = roundCurrency(netAmount);

		// Update item fields with rounded values
		item.tax_amount = roundCurrency(taxAmount);
		item.added_tax_amount = roundCurrency(addedTaxAmount); // Paid on top of the price
		// For manually edited rates, preserve the edited rate; otherwise use price_list_rate
		if (!isManuallyEdited) {
			item.rate = effectiveRate; // Preserve original price for display
		}
		// If manually edited, item.rate is already set to the edited value
		item.amount = netAmount; // Net amount for backend calculations
	}

	/** A manually edited (open) price replaces the list price, as in recalculateItem. */
	function unitPriceOf(item) {
		return item.is_rate_manually_edited === 1
			? item.rate || 0
			: item.price_list_rate || item.rate || 0;
	}

	/** The SPG order's own numbers for a loaded line, null once price, qty or discount change. */
	function orderTerms(item) {
		const terms = item.pos_order_terms;
		const same =
			terms &&
			terms.price === unitPriceOf(item) &&
			terms.qty === item.quantity &&
			Math.abs(terms.discount_amount - (item.discount_amount || 0)) < 0.005;
		return same ? terms : null;
	}

	/**
	 * Compute the rate to send to ERPNext based on tax mode.
	 * - Tax included in the price: gross rate (price - discount, before tax extraction)
	 * - No included tax: net rate (amount / qty, after discount)
	 * Both are the price after discount (only rounding differs), so a row split
	 * across companies with different templates is billed right on each.
	 */
	function computeBackendRate(item) {
		const terms = orderTerms(item);
		if (terms) return terms.rate;
		const qty = item.quantity || item.qty || 1;
		const unitPrice = unitPriceOf(item);
		const discountAmount = item.discount_amount || 0;

		if ((item.tax_amount || 0) > (item.added_tax_amount || 0)) {
			// Gross rate: price minus per-unit discount
			return roundCurrency(unitPrice - discountAmount / qty);
		}
		// Net rate: total amount divided by quantity
		return qty > 0 ? roundCurrency((item.amount || 0) / qty) : item.rate || 0;
	}

	/**
	 * Convert pricing_rules to comma-separated string.
	 * Handles: array, string, or empty value.
	 */
	function stringifyPricingRules(pricingRules) {
		if (!pricingRules) return "";
		if (Array.isArray(pricingRules)) return pricingRules.join(",");
		return String(pricingRules);
	}

	/**
	 * Format cart items for server submission.
	 * Used by both online and offline flows for consistent formatting.
	 *
	 * Legacy carts could mark same-item BOGO only via `free_qty` on the paid line.
	 * Sales Invoice Item has no `free_qty` field — ERPNext expects a second row with
	 * is_free_item=1. When there is no matching dedicated free row, synthesize one.
	 *
	 * @param {Array} items - Raw cart items
	 * @returns {Array} Items formatted for ERPNext Sales Invoice
	 */
	function formatItemsForSubmission(items) {
		// A plain can of an item that is also sold tinted on this nota is marked: its
		// row has no job, but it is no split chunk of the tinted row above it
		// (nextend.tinting_import.matching reads custom_tanpa_tinta).
		const tintedCodes = new Set(
			items.filter((i) => i.tinting && !i.is_free_item).map((i) => i.item_code)
		);
		const mapRow = (item, qtyOverride = null) => ({
			// Ties the row to its cart line (PT/CV preview, saleSplit.js); never saved
			...(item.line_id ? { line_id: item.line_id } : {}),
			...(!item.tinting && !item.is_free_item && tintedCodes.has(item.item_code)
				? { custom_tanpa_tinta: 1 }
				: {}),
			item_code: item.item_code,
			item_name: item.item_name,
			custom_selling_price_list: item.custom_selling_price_list || null,
			qty: qtyOverride ?? item.quantity ?? item.qty ?? 1,
			rate: item.is_free_item ? 0 : computeBackendRate(item),
			price_list_rate: item.is_free_item
				? 0
				: roundCurrency(item.price_list_rate || item.rate),
			uom: item.uom,
			warehouse: item.warehouse,
			// SPG order row saved short: the server picks its warehouse like a cashier row
			...(item.pos_order_short ? { pos_order_short: 1 } : {}),
			batch_no: item.batch_no,
			serial_no: item.serial_no,
			use_serial_batch_fields: item.batch_no || item.serial_no ? 1 : 0,
			conversion_factor: item.conversion_factor || 1,
			discount_percentage: roundCurrency(
				orderTerms(item)?.discount_percentage ?? item.discount_percentage ?? 0
			),
			discount_amount: roundCurrency(item.discount_amount || 0),
			pricing_rules: stringifyPricingRules(item.pricing_rules),
			// Manual rate edit tracking for audit logging
			is_rate_manually_edited: item.is_rate_manually_edited || 0,
			original_rate: item.original_rate || null,
			is_free_item: item.is_free_item || 0,
			// Picked by the cashier: the server must not re-allocate this row
			warehouse_manual: item.warehouse_manual ? 1 : 0,
			custom_keterangan: item.keterangan || "",
			// Why another branch supplies it although this one has enough; the server
			// decides whether it applies (nextend.cabang_lain)
			...(item.alasan_cabang_lain ? { custom_alasan_cabang_lain: item.alasan_cabang_lain } : {}),
		});
		// One machine job per line: the tinting goes on its first row only.
		const tintingOf = (item) =>
			item.tinting
				? { custom_hpp_tinta: item.tinting.hpp_tinta, custom_tinting_job: item.tinting.job }
				: {};

		const out = [];
		for (const item of items) {
			// An SPG order line locked stock in several warehouses: one row each,
			// the row discount shared by qty (the last row takes the rounding)
			if (item.pos_order_chunks?.length > 1) {
				const total = Number(item.quantity) || 1;
				const discount = Number(item.discount_amount) || 0;
				let discountLeft = discount;
				const addonRows = addonRowsForSubmission(item);
				const asOrdered = Boolean(orderTerms(item));
				item.pos_order_chunks.forEach((chunk, index) => {
					const last = index === item.pos_order_chunks.length - 1;
					const share = asOrdered
						? chunk.discount_amount || 0
						: last
							? discountLeft
							: roundCurrency((discount * chunk.qty) / total);
					discountLeft -= share;
					const row = {
						...mapRow(item, chunk.qty),
						warehouse: chunk.warehouse,
						discount_amount: share,
					};
					if (index === 0) {
						Object.assign(row, tintingOf(item));
						if (addonRows.length) row.custom_addon_key = item.addon_key;
					} else if (item.tinting) {
						// The job stays on the first chunk; this one only remembers it
						row.custom_job_potongan = item.tinting.job;
					}
					out.push(row);
				});
				out.push(...addonRows);
				continue;
			}

			const fq = Number.parseFloat(item.free_qty) || 0;
			const bundledSameItemFree =
				!item.is_free_item && fq > 0 && item.discount_source === "free_item";
			const lineQty = item.quantity || item.qty || 1;
			const paidQty = bundledSameItemFree ? Math.max(0, lineQty - fq) : lineQty;

			if (item.is_free_item) {
				out.push(mapRow(item));
				continue;
			}

			const row = { ...mapRow(item, paidQty), ...tintingOf(item) };
			const addonRows = addonRowsForSubmission(item);
			if (addonRows.length) {
				row.custom_addon_key = item.addon_key;
			}
			out.push(row, ...addonRows);

			if (fq > 0) {
				const u = item.uom || item.stock_uom;
				const hasDedicatedFree = items.some(
					(i) =>
						i.is_free_item &&
						i.item_code === item.item_code &&
						(i.uom || i.stock_uom) === u
				);
				if (!hasDedicatedFree) {
					out.push({
						item_code: item.item_code,
						item_name: item.item_name,
						custom_selling_price_list: item.custom_selling_price_list || null,
						qty: fq,
						rate: 0,
						price_list_rate: 0,
						uom: item.uom,
						warehouse: item.warehouse,
						batch_no: item.batch_no,
						serial_no: item.serial_no,
						use_serial_batch_fields: item.batch_no || item.serial_no ? 1 : 0,
						conversion_factor: item.conversion_factor || 1,
						discount_percentage: 0,
						discount_amount: 0,
						pricing_rules: stringifyPricingRules(item.pricing_rules),
						is_rate_manually_edited: 0,
						original_rate: null,
						is_free_item: 1,
						warehouse_manual: item.warehouse_manual ? 1 : 0,
						...(item.alasan_cabang_lain
							? { custom_alasan_cabang_lain: item.alasan_cabang_lain }
							: {}),
					});
				}
			}
		}
		return out;
	}

	function addPayment(payment) {
		const amount = Number.parseFloat(payment.amount) || 0;
		payments.value.push({
			mode_of_payment: payment.mode_of_payment,
			amount: amount,
			type: payment.type,
		});
		// Update cache incrementally
		_cachedTotalPaid.value += amount;
	}

	function removePayment(index) {
		if (payments.value[index]) {
			// Update cache incrementally (subtract removed payment)
			_cachedTotalPaid.value -= payments.value[index].amount || 0;
		}
		payments.value.splice(index, 1);
	}

	function updatePayment(index, amount) {
		if (payments.value[index]) {
			// Store old value before update for incremental cache adjustment
			const oldAmount = payments.value[index].amount || 0;
			const newAmount = Number.parseFloat(amount) || 0;

			payments.value[index].amount = newAmount;

			// Update cache incrementally (new value - old value)
			_cachedTotalPaid.value += newAmount - oldAmount;
		}
	}

	async function validateStock() {
		/**
		 * Validate stock availability before submission
		 * Returns array of errors if stock is insufficient
		 */
		// Use toRaw() to ensure we get current, non-reactive values (prevents stale cached quantities)
		const rawItems = toRaw(invoiceItems.value);

		const items = rawItems.map((item) => ({
			item_code: item.item_code,
			qty: item.quantity,
			warehouse: item.warehouse,
			conversion_factor: item.conversion_factor || 1,
			stock_qty: item.quantity * (item.conversion_factor || 1),
			is_stock_item: item.is_stock_item !== false, // default to true
		}));

		try {
			const result = await validateCartItemsResource.submit({
				items: items,
				pos_profile: posProfile.value,
			});
			return result || [];
		} catch (error) {
			console.error("Stock validation error:", error);
			return [];
		}
	}

	function serializeInvoicePayments(rawPayments) {
		return rawPayments
			.filter((payment) => !payment?.is_customer_credit)
			.map((payment) => ({
				mode_of_payment: payment.mode_of_payment,
				amount: payment.amount,
				type: payment.type,
			}));
	}

	function buildCustomerCreditPayload(rawPayments) {
		const creditPayments = rawPayments.filter((payment) => payment?.is_customer_credit);

		if (!creditPayments.length) {
			return {
				invoicePayments: serializeInvoicePayments(rawPayments),
				redeemedCustomerCredit: 0,
				customerCreditDict: [],
			};
		}

		const creditSources = new Map();
		for (const payment of creditPayments) {
			for (const credit of payment.credit_details || []) {
				if (!credit?.type || !credit?.credit_origin) continue;
				const key = `${credit.type}:${credit.credit_origin}`;
				if (!creditSources.has(key)) {
					creditSources.set(key, credit);
				}
			}
		}

		const redeemedCustomerCredit = roundCurrency(
			creditPayments.reduce((sum, payment) => sum + Number(payment.amount || 0), 0)
		);

		let remainingCreditToAllocate = redeemedCustomerCredit;
		const customerCreditDict = [];

		for (const credit of creditSources.values()) {
			if (remainingCreditToAllocate <= 0) break;

			const availableCredit = roundCurrency(
				Number(credit.available_credit ?? credit.total_credit ?? 0)
			);
			if (availableCredit <= 0) continue;

			const creditToRedeem = Math.min(availableCredit, remainingCreditToAllocate);
			if (creditToRedeem <= 0) continue;

			customerCreditDict.push({
				...credit,
				credit_to_redeem: roundCurrency(creditToRedeem),
			});
			remainingCreditToAllocate = roundCurrency(remainingCreditToAllocate - creditToRedeem);
		}

		if (remainingCreditToAllocate > 0.01) {
			throw new Error("Unable to allocate the selected customer credit");
		}

		return {
			invoicePayments: serializeInvoicePayments(rawPayments),
			redeemedCustomerCredit,
			customerCreditDict,
		};
	}

	async function saveDraft(targetDoctype = "Sales Invoice") {
		/**
		 * Save invoice as draft (Step 1)
		 * This creates the invoice with docstatus=0
		 */
		// Use toRaw() to ensure we get current, non-reactive values (prevents stale cached quantities)
		const rawItems = toRaw(invoiceItems.value);
		const tintingReason = invalidTintingReason(rawItems);
		if (tintingReason) throw new Error(tintingReason);
		const rawPayments = toRaw(payments.value);
		const { invoicePayments } = buildCustomerCreditPayload(rawPayments);

		const invoiceData = {
			doctype: targetDoctype,
			pos_profile: posProfile.value,
			posa_pos_opening_shift: posOpeningShift.value,
			customer: resolveCustomerName(),
			items: formatItemsForSubmission(rawItems),
			payments: invoicePayments,
			discount_amount: additionalDiscount.value || 0,
			coupon_code: couponCode.value,
			is_pos: 1,
			update_stock: 1,
		};
		if (posOrder.value) {
			invoiceData.custom_pos_order = posOrder.value;
		}

		if (targetDoctype === "Sales Order") {
			const today = localIso();
			invoiceData.delivery_date = today;
			invoiceData.transaction_date = today;
		}

		const result = await updateInvoiceResource.submit({ data: invoiceData });
		return result?.data || result;
	}

	async function submitInvoice(
		targetDoctype = "Sales Invoice",
		deliveryDate = null,
		writeOffAmount = 0,
		isCreditSale = false,
		receivableAccount = null,
		directSubmit = false,
		expectedAllocation = null
	) {
		/**
		 * Two-step submission process with mutex protection:
		 * 1. Create/update draft invoice
		 * 2. Validate stock and submit
		 *
		 * The mutex prevents duplicate invoice creation from:
		 * - Rapid double-clicks on payment buttons
		 * - Concurrent submissions from multiple UI interactions
		 * - Credit sales where full amount goes on account
		 *
		 * @param {string} targetDoctype - The document type to create (Sales Invoice or Sales Order)
		 * @param {string|null} deliveryDate - Delivery date for Sales Orders
		 * @param {number} writeOffAmount - Amount to write off (small remaining balances)
		 */
		return await submitMutex.withLock(async () => {
			// Check if already submitting (belt and suspenders with mutex)
			if (isSubmitting.value) {
				log.warn("Invoice submission already in progress, skipping duplicate request");
				return null;
			}

			const tintingReason = invalidTintingReason(toRaw(invoiceItems.value));
			if (tintingReason) throw new Error(tintingReason);

			isSubmitting.value = true;

			try {
				// Step 1: Create invoice draft
				// Use toRaw() to ensure we get current, non-reactive values (prevents stale cached quantities)
				const rawItems = toRaw(invoiceItems.value);
				const rawPayments = toRaw(payments.value);
				const rawSalesTeam = toRaw(salesTeam.value);
				const { invoicePayments, redeemedCustomerCredit, customerCreditDict } =
					buildCustomerCreditPayload(rawPayments);

				const invoiceData = {
					doctype: targetDoctype,
					pos_profile: posProfile.value,
					posa_pos_opening_shift: posOpeningShift.value,
					customer: resolveCustomerName(),
					items: formatItemsForSubmission(rawItems),
					payments: invoicePayments,
					discount_amount: additionalDiscount.value || 0,
					coupon_code: couponCode.value,
					is_pos: 1,
					update_stock: 1, // Critical: Ensures stock is updated
				};
				if (posOrder.value) {
					invoiceData.custom_pos_order = posOrder.value;
				} else if (expectedAllocation) {
					// Warehouses the cart showed - the server refuses the sale (or the
					// Sales Order split, nextend pesanan) if its allocation differs
					// (split_invoice.check_allocation)
					invoiceData.expected_allocation = expectedAllocation;
				}

				if (delivery.value && targetDoctype === "Sales Invoice") {
					Object.assign(invoiceData, delivery.value);
				}

				// "Pay on Receivable Account": route the invoice's debit_to to a chosen AR
				if (receivableAccount) {
					invoiceData.receivable_account = receivableAccount;
				}

				if (targetDoctype === "Sales Order" && deliveryDate) {
					invoiceData.delivery_date = deliveryDate;
				}

				// nextend Faktur Pajak: the consultant's queue is filled from this flag.
				if (faktur.value && targetDoctype === "Sales Invoice") {
					Object.assign(invoiceData, faktur.value);
				}

				// nextend Treasury: Transfer Pelanggan is made from these fields at submit.
				if (transfer.value) {
					Object.assign(invoiceData, transfer.value);
				}
				// A Sales Order has no payments table and would drop what the customer
				// paid; nextend books it as a down payment when the order is submitted.
				if (targetDoctype === "Sales Order" && invoicePayments.length) {
					invoiceData.nextend_pembayaran_kasir = JSON.stringify({
						shift: posOpeningShift.value,
						payments: invoicePayments.map((p) => ({
							mode_of_payment: p.mode_of_payment,
							amount: p.amount,
						})),
					});
				}

				// Add sales_team if provided
				if (rawSalesTeam && rawSalesTeam.length > 0) {
					invoiceData.sales_team = rawSalesTeam.map((member) => ({
						sales_person: member.sales_person,
						allocated_percentage: member.allocated_percentage || 0,
					}));
				}

				// A multi-company session sends the basket unsaved: the server
				// allocates it and may bill several companies (split_invoice.py),
				// which a single-company draft cannot hold.
				// A Sales Order is split into one order per company by nextend
				// (penjualan_grup.pesanan), so it is sent unsaved as well: a draft
				// saved here would be left behind next to the orders made there.
				let invoiceDoc = invoiceData;
				if (!directSubmit && targetDoctype !== "Sales Order") {
					const draftInvoice = await updateInvoiceResource.submit({
						data: invoiceData,
					});

					invoiceDoc = draftInvoice;
					if (draftInvoice && typeof draftInvoice === "object" && "data" in draftInvoice) {
						invoiceDoc = draftInvoice.data;
					}

					if (!invoiceDoc || !invoiceDoc.name) {
						throw new Error("Failed to create draft invoice - no invoice name returned");
					}
				}

				const submitData = {
					change_amount: remainingAmount.value < 0 ? Math.abs(remainingAmount.value) : 0,
					write_off_amount: writeOffAmount || 0,
				};

				if (redeemedCustomerCredit > 0 && customerCreditDict.length > 0) {
					submitData.redeemed_customer_credit = redeemedCustomerCredit;
					submitData.customer_credit_dict = customerCreditDict;
				}
				if (isCreditSale && invoicePayments.length === 0) {
					submitData.is_credit_sale = 1;
				}

				try {
					const result = await submitInvoiceResource.submit({
						invoice: invoiceDoc,
						data: submitData,
					});

					// Check if resource has error (frappe-ui pattern)
					if (submitInvoiceResource.error) {
						const resourceError = submitInvoiceResource.error;
						console.error("Submit invoice resource error:", resourceError);

						// Create a detailed error object
						const detailedError = new Error(
							resourceError.message || "Invoice submission failed"
						);
						detailedError.exc_type = resourceError.exc_type;
						detailedError._server_messages = resourceError._server_messages;
						detailedError.httpStatus = resourceError.httpStatus;
						detailedError.messages = resourceError.messages;

						throw detailedError;
					}

					resetInvoice();
					return result;
				} catch (error) {
					// Preserve original error object with all its properties
					console.error("Submit invoice error:", error);
					console.log("submitInvoiceResource.error:", submitInvoiceResource.error);

					// If resource has error data, extract and attach it
					if (submitInvoiceResource.error) {
						const resourceError = submitInvoiceResource.error;
						console.log("Resource error details:", {
							exc_type: resourceError.exc_type,
							_server_messages: resourceError._server_messages,
							httpStatus: resourceError.httpStatus,
							messages: resourceError.messages,
							messagesContent: JSON.stringify(resourceError.messages),
							data: resourceError.data,
							exception: resourceError.exception,
							keys: Object.keys(resourceError),
						});

						// The messages array likely contains the detailed error info
						if (resourceError.messages && resourceError.messages.length > 0) {
							console.log("First message:", resourceError.messages[0]);
						}

						// Attach all resource error properties to the error
						error.exc_type = resourceError.exc_type || error.exc_type;
						error._server_messages = resourceError._server_messages;
						error.httpStatus = resourceError.httpStatus;
						error.messages = resourceError.messages;
						error.exception = resourceError.exception;
						error.data = resourceError.data;

						console.log("After attaching, error.messages:", error.messages);
					}

					throw error;
				}
			} catch (error) {
				// Outer catch to ensure error propagates
				console.error("Submit invoice outer error:", error);
				throw error;
			} finally {
				isSubmitting.value = false;
			}
		}); // End of submitMutex.withLock
	}

	/**
	 * Sets the default customer from POS Profile if available.
	 * This is called when resetting/clearing the cart to auto-select
	 * the default customer configured in the POS Profile.
	 *
	 * @param {string|null} profileCustomer - Optional customer from the active shift profile (sync seed)
	 */
	async function setDefaultCustomer(profileCustomer = null) {
		customer.value = null;
		defaultCustomerName.value = profileCustomer || null;

		if (profileCustomer) {
			customer.value = {
				name: profileCustomer,
				customer_name: profileCustomer,
			};
		}

		// Only fetch default customer if we have a POS Profile
		if (!posProfile.value) {
			return;
		}

		try {
			const result = await getDefaultCustomerResource.submit({
				pos_profile: posProfile.value,
			});

			// Set the default customer if one is configured
			if (result && result.customer) {
				defaultCustomerName.value = result.customer;
				// Create customer object matching the structure from customer selection
				customer.value = {
					name: result.customer,
					customer_name: result.customer_name || result.customer,
					customer_group: result.customer_group,
				};
			}
		} catch (error) {
			// Silently fail - default customer is optional
			console.log("No default customer set in POS Profile");
		}
	}

	/**
	 * Resets the invoice to a clean state.
	 * If a POS Profile is active and has a default customer, it will be pre-selected.
	 */
	/**
	 * Load a nextend POS Order (made by an SPG) into the cart for payment.
	 * Prices were locked when the order was made, so rows are rebuilt with the
	 * same rate/discount fields the SPG's cart submitted and marked read-only
	 * (`is_resolved_barcode`); the cashier may only remove rows. Their stock is
	 * already reserved for this order (`pos_order_row` skips stock checks).
	 * Add on rows go back onto their base row as `item.addons`, a tinted line
	 * gets its `item.tinting` back, and a price the SPG typed (open price)
	 * stays as typed.
	 *
	 * With `editable` the SPG reopens their own order to change it (the order
	 * itself is cancelled by the caller; saving makes a new one): rows stay
	 * editable, promo free items and pricing-rule discounts are dropped so the
	 * offer engine recomputes them, and the cart is not tied to the order.
	 *
	 * @param {Object} order - { name, discount_amount, coupon_code, items: [POS Order Item] }
	 * @param {Object} [options]
	 * @param {boolean} [options.editable=false]
	 */
	/**
	 * The price the SPG typed. An order row's `rate` is what was billed, net of
	 * the line discount (computeBackendRate), so the discount goes back on top.
	 * `rate` was rounded to the sen: a result that close to whole rupiah is whole.
	 */
	function typedPrice(row, discount) {
		const net = Number.parseFloat(row.rate) || 0;
		if (!discount) return net;
		const price = net + discount / row.qty;
		const whole = Math.round(price);
		return Math.abs(price - whole) <= 0.011 ? whole : roundCurrency(price);
	}

	function buildPosOrderItems(order, editable) {
		const addonsByKey = {};
		for (const row of order.items) {
			if (row.addon_parent_key) {
				if (!addonsByKey[row.addon_parent_key]) addonsByKey[row.addon_parent_key] = [];
				addonsByKey[row.addon_parent_key].push({
					item_code: row.addon_item || null,
					addon_group: row.addon_group || null,
					item_name: row.addon_item ? row.item_name || row.addon_item : row.addon_group,
					amount: Number.parseFloat(row.rate) || 0,
				});
			}
		}

		// The order splits a line over warehouses (stock toko first); the cart
		// keeps one line per SPG cart line and pos_order_chunks the split, shown
		// in the cart and submitted as is (formatItemsForSubmission). An edited
		// order drops the split: its qty can change, so it is allocated again
		return groupPosOrderRows(order.items, { editable }).map((row) => {
			const priceListRate = Number.parseFloat(row.price_list_rate) || row.rate || 0;
			const dropDiscount = editable && Boolean(row.pricing_rules);
			// The order's discount total of the line (chunk shares added up)
			const orderDiscount = roundCurrency(Number.parseFloat(row.discount_amount) || 0);
			const item = {
				line_id: newLineId(),
				item_code: row.item_code,
				item_name: row.item_name || row.item_code,
				custom_selling_price_list: row.custom_selling_price_list || null,
				rate: priceListRate,
				price_list_rate: priceListRate,
				quantity: row.qty,
				discount_percentage: dropDiscount
					? 0
					: Number.parseFloat(row.discount_percentage) || 0,
				discount_amount: dropDiscount ? 0 : orderDiscount,
				tax_amount: 0,
				amount: 0,
				uom: row.uom,
				stock_uom: row.stock_uom || row.uom,
				conversion_factor: Number.parseFloat(row.conversion_factor) || 1,
				warehouse: row.warehouse,
				batch_no: row.batch_no,
				serial_no: row.serial_no,
				has_batch_no: row.batch_no ? 1 : 0,
				has_serial_no: row.serial_no ? 1 : 0,
				item_uoms: [],
				pricing_rules: editable ? "" : row.pricing_rules || "",
				is_free_item: row.is_free_item || 0,
				keterangan: row.keterangan || "",
				...(row.alasan_cabang_lain ? { alasan_cabang_lain: row.alasan_cabang_lain } : {}),
			};
			if (!editable) {
				item.pos_order_short = Boolean(Number(row.kurang_stok));
				// A short row locked no stock, so the order's warehouses do not bind it:
				// the warehouse is chosen when the cashier makes the Sales Invoice
				if (!item.pos_order_short) item.pos_order_chunks = row.chunks;
				item.is_resolved_barcode = true;
				item.pos_order_row = true;
				item.pos_order_terms_locked = Boolean(order.approval_status);
			} else {
				// Ready or Sales Order (Kepala Toko) is decided on stock items only
				item.order_stock_item = row.is_stock_item;
			}
			// A row the server allocates again keeps the warehouse the SPG picked
			if ((editable || item.pos_order_short) && row.gudang_pilihan) {
				item.warehouse = row.gudang_pilihan;
				item.warehouse_manual = true;
			}
			if (row.addon_key && addonsByKey[row.addon_key]) {
				item.addon_key = row.addon_key;
				item.addons = addonsByKey[row.addon_key];
			}
			if (row.tinting_job) {
				item.tinting = {
					job: row.tinting_job,
					hpp_tinta: Number.parseFloat(row.hpp_tinta) || 0,
				};
			}
			if (Number(row.is_rate_manually_edited)) {
				item.rate = typedPrice(row, orderDiscount);
				item.is_rate_manually_edited = 1;
				item.original_rate = priceListRate;
			}
			// An amount that gives the order's rate wins over the 2-decimal
			// percentage, which can be some rupiah off; recalculateItem then
			// derives the exact percentage
			const net = unitPriceOf(item) - item.discount_amount / item.quantity;
			if (item.discount_amount && Math.abs(net - (Number.parseFloat(row.rate) || 0)) <= 0.011) {
				item.discount_percentage = 0;
			}
			recalculateItem(item);
			if (!editable && !item.is_free_item) {
				// What the order bills, submitted as is while the line is unchanged
				item.pos_order_terms = {
					rate: Number.parseFloat(row.rate) || 0,
					price: unitPriceOf(item),
					qty: item.quantity,
					discount_amount: item.discount_amount,
					discount_percentage: Number.parseFloat(row.discount_percentage) || 0,
				};
			}
			return item;
		});
	}

	function checkedPosOrder(order, editable) {
		const items = buildPosOrderItems(order, editable);
		const discount = Number.parseFloat(order.discount_amount) || 0;
		return { items, discount, reason: checkPosOrderLines(order, items, { editable, discount }) };
	}

	/** Why the order cannot be loaded as it is ("" when it can), cart untouched. */
	function checkPosOrder(order, { editable = false } = {}) {
		return checkedPosOrder(order, editable).reason;
	}

	/**
	 * @returns {string} "" when loaded; an Indonesian reason when the cart would
	 *   differ from the order, then nothing is loaded
	 */
	function loadPosOrder(order, { editable = false } = {}) {
		const { items, discount, reason } = checkedPosOrder(order, editable);
		if (reason) return reason;
		invoiceItems.value = items;

		additionalDiscount.value = discount;
		couponCode.value = editable ? null : order.coupon_code || null;
		posOrder.value = editable ? null : order.name;
		posOrderApprovalState.value = editable ? null : order.approval_status || null;
		posOrderSalesPerson.value = editable ? null : order.sales_person || null;
		posOrderSpgName.value = editable ? null : order.spg_name || order.sales_person || null;
		posOrderPeran.value = order.pembuat_peran || "SPG";
		posOrderCode.value = editable ? null : order.kode || order.name;
		spgFaktur.value = order.faktur || null;
		// The SPG's delivery choice follows the order both ways: into the
		// cashier's payment dialog, and back to the SPG who reopens the order
		posOrderDelivery.value = order.dikirim
			? {
					alamat: order.alamat_kirim || "",
					catatan: order.catatan_kirim || "",
					jalur: order.jalur_kirim === "Cabang" ? "Cabang" : "Pusat",
				}
			: null;
		rebuildIncrementalCache();
		return "";
	}

	function resetInvoice() {
		invoiceItems.value = [];
		payments.value = [];
		additionalDiscount.value = 0;
		couponCode.value = null;
		posOrder.value = null;
		posOrderApprovalState.value = null;
		posOrderSalesPerson.value = null;
		posOrderSpgName.value = null;
		posOrderCode.value = null;
		directSalesPerson.value = null;
		posOrderDelivery.value = null;
		spgFaktur.value = null;
		delivery.value = null;
		transfer.value = null;
		faktur.value = null;

		// Reset incremental cache
		_cachedSubtotal.value = 0;
		_cachedTotalTax.value = 0;
		_cachedTotalDiscount.value = 0;
		_cachedTotalPaid.value = 0;

		// Set default customer from POS Profile if available
		setDefaultCustomer();
	}

	/**
	 * Clears the cart and resets to default state.
	 * If a POS Profile is active and has a default customer, it will be pre-selected.
	 */
	async function clearCart() {
		// Return all serial numbers back to cache before clearing
		for (const item of invoiceItems.value) {
			if (item.has_serial_no && item.serial_no) {
				serialStore.returnSerials(item.item_code, item.serial_no);
			}
		}

		invoiceItems.value = [];
		payments.value = [];
		additionalDiscount.value = 0;
		couponCode.value = null;
		posOrder.value = null;
		posOrderApprovalState.value = null;
		posOrderSalesPerson.value = null;
		posOrderSpgName.value = null;
		posOrderCode.value = null;
		directSalesPerson.value = null;
		posOrderDelivery.value = null;
		spgFaktur.value = null;
		delivery.value = null;
		transfer.value = null;
		faktur.value = null;

		// Reset incremental cache
		_cachedSubtotal.value = 0;
		_cachedTotalTax.value = 0;
		_cachedTotalDiscount.value = 0;
		_cachedTotalPaid.value = 0;

		// Set default customer from POS Profile if available
		setDefaultCustomer();

		// Cleanup old draft invoices (older than 1 hour) in background
		// Skip if offline to avoid network errors
		if (!isOffline()) {
			try {
				await cleanupDraftsResource.submit({
					pos_profile: posProfile.value,
					max_age_hours: 1,
				});
			} catch (error) {
				// Silent fail - don't block cart clearing
				console.warn("Failed to cleanup old drafts:", error);
			}
		}
	}

	async function loadTaxRules(profileName) {
		/**
		 * Load the sales tax rows of every company the session bills. Whether a
		 * tax is in the price comes from each row's "Included in Print Rate".
		 */
		try {
			const result = await getTaxesResource.submit({ pos_profile: profileName });
			const data = result?.data || result || {};
			taxRulesByCompany.value = data.taxes || {};
			taxCompany.value = data.company || null;

			// Recalculate all items with the new tax rules
			invoiceItems.value.forEach((item) => recalculateItem(item));

			// Rebuild cache after bulk operation
			rebuildIncrementalCache();

			return taxRulesByCompany.value;
		} catch (error) {
			console.error("Error loading tax rules:", error);
			taxRulesByCompany.value = {};
			return {};
		}
	}

	return {
		// State
		invoiceItems,
		customer,
		payments,
		salesTeam,
		posProfile,
		posOpeningShift,
		additionalDiscount,
		couponCode,
		posOrder,
		posOrderApprovalState,
		posOrderSalesPerson,
		posOrderSpgName,
		posOrderPeran,
		posOrderCode,
		directSalesPerson,
		posOrderDelivery,
		spgFaktur,
		delivery,
		transfer,
		faktur,
		isSubmitting,

		// Computed
		subtotal,
		totalTax,
		totalDiscount,
		grandTotal,
		addedTax,
		totalPaid,
		remainingAmount,
		canSubmit,

		// Actions
		addItem,
		findLine,
		findPlainLine,
		tintedLinesOf,
		ensureLineIds,
		removeItem,
		updateItemQuantity,
		updateItemRate,
		updateItemDiscount,
		calculateDiscountAmount,
		applyDiscount,
		removeDiscount,
		applyCouponLineDiscounts,
		clearCouponLineDiscounts,
		addPayment,
		removePayment,
		updatePayment,
		validateStock,
		saveDraft,
		submitInvoice,
		resetInvoice,
		clearCart,
		setDefaultCustomer,
		loadTaxRules,
		setTaxChunks,
		taxOnGross,
		recalculateItem,
		rebuildIncrementalCache,
		formatItemsForSubmission,
		resolveUomPricing,
		setItemAddons,
		setItemTinting,
		loadPosOrder,
		checkPosOrder,

		// Resources
		updateInvoiceResource,
		submitInvoiceResource,
		validateCartItemsResource,
		applyOffersResource,
		calculateCouponDiscountResource,
		getItemDetailsResource,
		getTaxesResource,
	};
}
