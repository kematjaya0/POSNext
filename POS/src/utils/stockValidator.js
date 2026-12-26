/**
 * Stock Validation Utility
 * Single source of truth for stock availability checks.
 */

import { call } from "frappe-ui";

/**
 * Determine whether an item requires stock validation.
 * Centralises the skip-logic so every call site uses the same rules.
 *
 * @param {Object} item - Item object (from search API or cart)
 * @returns {boolean} true when stock should be enforced for this item
 */
export function shouldValidateItemStock(item) {
	if (!item) return false;

	// SPG order rows (nextend POS Order): their stock is already reserved for the
	// order, except rows the SPG saved as short (pos_order_short): they hold no stock.
	// The server marks only stock items short, and a loaded order row carries no
	// is_stock_item / stock fields, so the flag alone decides.
	if (item.pos_order_row) return Boolean(item.pos_order_short);

	// Non-stock items are never validated
	if (item.is_stock_item === 0 || item.is_stock_item === false) return false;

	// Item-level allow_negative_stock bypasses validation
	if (item.allow_negative_stock === 1 || item.allow_negative_stock === true) return false;

	// Batch / serial items have their own dialog-level validation
	if (item.has_serial_no || item.has_batch_no) return false;

	// Must be a stock item or bundle (or have stock data)
	const hasStockData = item.actual_qty !== undefined || item.stock_qty !== undefined;
	return !!(item.is_stock_item || item.is_bundle || hasStockData);
}

/**
 * Check if the requested quantity exceeds available stock.
 *
 * @param {Object}  item       - Item with actual_qty / stock_qty
 * @param {number}  requestedQty - Total quantity to validate against
 * @param {string}  [warehouse]  - Warehouse name (for error message)
 * @returns {{ available: boolean, actualQty: number, error: string|null }}
 */
export function checkStockAvailability(item, requestedQty, warehouse) {
	const actualQty = item.actual_qty ?? item.stock_qty ?? 0;
	const wh = warehouse || item.warehouse || "";

	if (actualQty >= requestedQty) {
		return { available: true, actualQty, error: null };
	}

	return {
		available: false,
		actualQty,
		error: formatStockError(item.item_name, requestedQty, actualQty, wh),
	};
}

/**
 * Stock-UOM quantity of `itemCode` already in the cart.
 *
 * @param {Array}  cartItems - posCart invoiceItems
 * @param {string} itemCode
 * @returns {number}
 */
export function cartStockQty(cartItems, itemCode) {
	return (cartItems || [])
		.filter((row) => row.item_code === itemCode)
		.reduce(
			(sum, row) => sum + (Number(row.quantity) || 0) * (Number(row.conversion_factor) || 1),
			0
		);
}

/**
 * Stock of an item across the whole territory (plan 2026-12-16 K1): the
 * branch's warehouses (`actual_qty`) plus the same companies' warehouses
 * elsewhere in the territory (`outside_qty`), in stock UOM.
 *
 * @param {Object} item - Item payload or cart row
 * @returns {number}
 */
export function territoryQty(item) {
	return (Number(item?.actual_qty ?? item?.stock_qty ?? 0) || 0) + (Number(item?.outside_qty) || 0);
}

/**
 * Cart items whose total quantity exceeds the territory stock. Such a basket
 * can only become a Sales Order. Rows are summed per item_code across UOMs and
 * lines (stock UOM). Free items, bundles and anything `shouldValidateItemStock`
 * skips (non-stock, batch/serial, SPG order rows) never count.
 *
 * @param {Array} cartItems - posCart invoiceItems
 * @param {(itemCode: string) => number|null} [stockOf] - live territory stock
 *   (stock store); null/undefined falls back to the row's own snapshot
 * @returns {Array<{item_code: string, item_name: string, requested: number, available: number, uom: string}>}
 */
export function orderOnlyItems(cartItems, stockOf) {
	const byItem = new Map();
	for (const row of cartItems || []) {
		if (!row?.item_code || row.is_free_item || row.is_bundle) continue;
		if (!shouldValidateItemStock(row)) continue;
		const qty = (Number(row.quantity) || 0) * (Number(row.conversion_factor) || 1);
		if (qty <= 0) continue;
		const entry = byItem.get(row.item_code);
		if (entry) entry.requested += qty;
		else byItem.set(row.item_code, { row, requested: qty });
	}
	const short = [];
	for (const [item_code, { row, requested }] of byItem) {
		const live = stockOf ? stockOf(item_code) : null;
		const available = live ?? territoryQty(row);
		if (requested > available) {
			short.push({
				item_code,
				item_name: row.item_name || item_code,
				requested,
				available: Math.max(0, available),
				uom: row.stock_uom || "",
			});
		}
	}
	return short;
}

/**
 * Plain-Indonesian reason a basket is locked to a Sales Order, readable to the
 * customer. Names the first short item (and how many more).
 *
 * @param {ReturnType<typeof orderOnlyItems>} shortItems
 * @returns {string} "" when nothing is short
 */
export function orderOnlyReason(shortItems) {
	if (!shortItems?.length) return "";
	const [first, ...rest] = shortItems;
	const fmt = (n) => String(Math.round(n * 1000) / 1000).replace(".", ",");
	const unit = first.uom ? ` ${first.uom}` : "";
	const more = rest.length ? ` Ada ${rest.length} barang lain yang juga kurang.` : "";
	return `${first.item_name}: stok di semua gudang teritori ${fmt(first.available)}${unit}, diminta ${fmt(first.requested)}${unit}. Transaksi ini hanya bisa jadi Pesanan.${more}`;
}

/**
 * SPG wording of a short basket: the order is saved, the short items become a
 * Sales Order at the cashier (paid in full).
 *
 * @param {ReturnType<typeof orderOnlyItems>} shortItems
 * @returns {string} "" when nothing is short
 */
export function spgShortReason(shortItems) {
	if (!shortItems?.length) return "";
	const [first, ...rest] = shortItems;
	const fmt = (n) => String(Math.round(n * 1000) / 1000).replace(".", ",");
	const unit = first.uom ? ` ${first.uom}` : "";
	const more = rest.length ? ` dan ${rest.length} barang lain` : "";
	return `${first.item_name}${more}: stok ${fmt(first.available)}${unit}, dipesan ${fmt(first.requested)}${unit}. Barang yang kurang akan diproses sebagai Sales Order di kasir.`;
}

/**
 * Default warehouse for a cart row by the session's stock tiers: the first
 * branch warehouse (native first) that covers `neededQty` on its own, else the
 * branch warehouse holding the most. "outside" rows are never picked - the
 * cashier chooses those by hand.
 *
 * @param {Array<{warehouse: string, stock_qty: number, tier?: string}>} rows - tier order
 * @param {number} neededQty - Same UOM as the rows' stock_qty
 * @returns {string|null}
 */
export function pickSessionWarehouse(rows, neededQty) {
	const branch = (rows || []).filter((row) => row.tier !== "outside");
	if (!branch.length) return null;
	const covering = branch.find((row) => (Number(row.stock_qty) || 0) >= neededQty);
	if (covering) return covering.warehouse;
	return branch.reduce((best, row) =>
		(Number(row.stock_qty) || 0) > (Number(best.stock_qty) || 0) ? row : best
	).warehouse;
}

/**
 * True when the POS session spans more than one warehouse for this item
 * (nextend Warehouse Group, or stock elsewhere) - the cashier then picks the
 * warehouse in the item dialog instead of the row going straight to the cart.
 *
 * @param {Object} item - Item payload from get_items / get_items_bulk
 * @returns {boolean}
 */
export function hasWarehouseChoice(item) {
	return Object.keys(item?.stock_by_warehouse || {}).length > 1 || (item?.outside_qty || 0) > 0;
}

/**
 * Sellable stock of an item in one warehouse, from the same source as the warehouse
 * list (WarehouseStockList). Reading Bin directly is filtered by the user's Warehouse
 * permissions and returns nothing, which looks like zero stock.
 *
 * Throws when the check itself fails, so the caller never mistakes that for zero stock.
 *
 * @param {string} itemCode - Item code
 * @param {string} warehouse - Warehouse
 * @param {{uom?: string, posProfile?: string}} [options] - Quantity UOM and POS session scope
 * @returns {Promise<number>} - Available quantity in `uom`
 */
export async function getItemStock(itemCode, warehouse, { uom, posProfile } = {}) {
	const rows = await call("pos_next.api.items.get_item_warehouse_stock", {
		item_code: itemCode,
		uom,
		pos_profile: posProfile,
	});
	const row = (rows || []).find((candidate) => candidate.warehouse === warehouse);
	return Number.parseFloat(row?.stock_qty || 0);
}

/**
 * Format stock error message for user
 * @param {string} itemName - Item name
 * @param {number} requested - Requested quantity
 * @param {number} available - Available quantity
 * @param {string} warehouse - Warehouse name
 * @returns {string} - Formatted error message
 */
export function formatStockError(itemName, requested, available, warehouse) {
	if (available <= 0) {
		return `"${itemName}" is out of stock in warehouse "${warehouse}".`;
	}

	const unit = requested === 1 ? "unit" : "units";
	const availableUnit = available === 1 ? "unit" : "units";
	return `Not enough stock for "${itemName}".\n\nYou requested ${requested} ${unit}, but only ${available} ${availableUnit} available in "${warehouse}".`;
}
