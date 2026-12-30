/**
 * Stock Validation Utility
 * Single source of truth for stock availability checks.
 */

import { call } from "frappe-ui";
import { saleRowKey } from "@/utils/saleSplit";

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
 * A stock item with nothing left anywhere in the territory: the SPG cannot pick it
 * (only the Kepala Toko may order it, as a Sales Order). Templates stay open, their
 * variants are checked one by one.
 *
 * @param {Object} item - Item payload of the item list
 * @param {{qty: number, outside: number}|null} [entry] - stock store entry, not reduced
 *   by what the cart holds
 */
export function isStockEmpty(item, entry) {
	if (!item?.is_stock_item || item.has_variants) return false;
	if (entry) return (Number(entry.qty) || 0) + (Number(entry.outside) || 0) <= 0;
	if (item.actual_qty === undefined && item.stock_qty === undefined) return false;
	return territoryQty(item) <= 0;
}

/**
 * Stock-UOM quantity no warehouse supplies. Outside stock counts only where a line picked
 * it; what a pick lacks falls to the branch, like split_invoice._allocate_rows.
 *
 * @param {Map<string, number>} picked - quantity per hand-picked warehouse
 */
function lackOf(stock, requested, picked) {
	let need = requested;
	for (const [warehouse, qty] of picked) {
		if (warehouse in (stock.byWarehouse || {})) continue;
		need -= Math.min(qty, Number(stock.outsideByWarehouse?.[warehouse]) || 0);
	}
	return Math.max(0, need - Math.max(0, Number(stock.qty) || 0));
}

/** The fewest outside warehouses that cover `requested` with the branch, [] if none do. */
function warehousesToPick(stock, requested) {
	const rows = Object.entries(stock.outsideByWarehouse || {})
		.map(([warehouse, qty]) => ({ warehouse, qty: Number(qty) || 0 }))
		.filter((row) => row.qty > 0)
		.sort((a, b) => b.qty - a.qty);
	const picks = [];
	let need = requested - Math.max(0, Number(stock.qty) || 0);
	for (const row of rows) {
		picks.push(row);
		need -= row.qty;
		if (need <= 1e-6) return picks;
	}
	return [];
}

/** Stock to name in the message: the branch's when other warehouses can help, else all of it. */
function stockToName(stock, requested, gap, picks) {
	const branch = Math.max(0, Number(stock?.qty) || 0);
	if (picks.length) return Math.min(branch, requested - gap);
	const outside = Object.values(stock?.outsideByWarehouse || {});
	const territory = outside.reduce((sum, qty) => sum + (Number(qty) || 0), branch);
	return stock && territory < requested ? territory : requested - gap;
}

/**
 * Cart items the stock cannot supply. Such a line cannot be saved as a pesanan nor
 * billed directly. Rows are summed per item_code across UOMs and lines (stock UOM).
 * Free items, bundles and anything `shouldValidateItemStock` skips (non-stock,
 * batch/serial, SPG order rows with their own stock) never count.
 *
 * @param {Array} cartItems - posCart invoiceItems
 * @param {(itemCode: string) => Object|number|null} [stockOf] - stock store entry
 *   (branch `qty` plus the picked outside warehouses) or a plain quantity; nothing
 *   falls back to the row's own snapshot
 * @param {Map} [splitRows] - saleSplit rows: a warehouse that lacks its share (`short`)
 * @param {{allStock?: boolean}} [options] - count every stock item, as the server does for a
 *   pesanan of the Kepala Toko (batch, serial and negative-stock items too)
 * @returns {Array<{item_code: string, item_name: string, requested: number,
 *   available: number, uom: string, picks?: Array<{warehouse: string, qty: number}>}>}
 */
export function orderOnlyItems(cartItems, stockOf, splitRows, { allStock = false } = {}) {
	const byItem = new Map();
	for (const row of cartItems || []) {
		if (!row?.item_code || row.is_free_item || row.is_bundle) continue;
		if (!shouldValidateItemStock(allStock ? everyStockItem(row) : row)) continue;
		const factor = Number(row.conversion_factor) || 1;
		const qty = (Number(row.quantity) || 0) * factor;
		if (qty <= 0) continue;
		let entry = byItem.get(row.item_code);
		if (!entry) {
			entry = { row, requested: 0, missing: 0, picked: new Map() };
			byItem.set(row.item_code, entry);
		}
		entry.requested += qty;
		if (row.warehouse_manual && row.warehouse) {
			entry.picked.set(row.warehouse, (entry.picked.get(row.warehouse) || 0) + qty);
		}
		for (const chunk of splitRows?.get(saleRowKey(row)) || []) {
			entry.missing += (Number(chunk.short) || 0) * factor;
		}
	}
	const short = [];
	for (const [item_code, { row, requested, missing, picked }] of byItem) {
		const live = stockOf ? stockOf(item_code) : null;
		const stock = live && typeof live === "object" ? live : null;
		const lack = stock
			? lackOf(stock, requested, picked)
			: Math.max(0, requested - (live ?? territoryQty(row)));
		const gap = lack > 1e-6 ? lack : missing;
		if (gap > 1e-6) {
			const picks = stock ? warehousesToPick(stock, requested) : [];
			short.push({
				item_code,
				item_name: row.item_name || item_code,
				requested,
				available: Math.max(0, stockToName(stock, requested, gap, picks)),
				uom: row.stock_uom || "",
				...(picks.length ? { picks } : {}),
			});
		}
	}
	return short;
}

function everyStockItem(row) {
	return {
		...row,
		is_stock_item: row.is_stock_item ?? row.order_stock_item,
		allow_negative_stock: 0,
		has_serial_no: 0,
		has_batch_no: 0,
	};
}

/**
 * Which goods of a Kepala Toko cart are ready (pesanan) and which the whole territory
 * cannot supply (Sales Order) - the same rule as nextend pos_order.periksa_stok. Rows are
 * summed per item in stock UOM; whole units count per warehouse. Non-stock items, bundles,
 * free items and add ons belong to neither group.
 *
 * @param {Array} cartItems - posCart invoiceItems
 * @param {(itemCode: string) => Object|null} stockOf - stock store entry
 * @param {Set<string>} [wholeUoms] - UOMs that cannot be split
 * @returns {{ready: Array, kurang: Array<{item_code: string, item_name: string,
 *   requested: number, available: number, uom: string}>}}
 */
export function classifyCart(cartItems, stockOf, wholeUoms = new Set()) {
	const byItem = new Map();
	for (const row of cartItems || []) {
		if (!row?.item_code || row.is_free_item || row.is_bundle) continue;
		if (!(row.is_stock_item ?? row.order_stock_item)) continue;
		const factor = Number(row.conversion_factor) || 1;
		const qty = (Number(row.quantity) || 0) * factor;
		if (qty <= 0) continue;
		const entry = byItem.get(row.item_code) || { row, requested: 0, units: new Map() };
		entry.requested += qty;
		entry.units.set(`${row.uom}|${factor}`, { uom: row.uom, factor });
		byItem.set(row.item_code, entry);
	}

	const result = { ready: [], kurang: [] };
	for (const [item_code, { row, requested, units }] of byItem) {
		const stock = stockOf?.(item_code);
		const branch = Object.values(stock?.byWarehouse || {});
		const perWarehouse = stock
			? [
					...(branch.length ? branch : [stock.qty]),
					...Object.values(stock.outsideByWarehouse || {}),
				]
			: [territoryQty(row)];
		const [unit] = units.values();
		const whole = units.size === 1 && wholeUoms.has(unit.uom);
		const available = perWarehouse.reduce((sum, value) => {
			const have = Math.max(0, Number(value) || 0);
			return sum + (whole ? Math.floor(have / unit.factor + 1e-9) * unit.factor : have);
		}, 0);
		result[requested > available + 1e-6 ? "kurang" : "ready"].push({
			item_code,
			item_name: row.item_name || item_code,
			requested,
			available,
			uom: row.stock_uom || "",
		});
	}
	return result;
}

/** `__` with {0} placeholders filled here, so the text also reads right without Frappe. */
function say(text, args) {
	const translated = typeof __ === "function" ? __(text, args) : text;
	return translated.replace(/\{(\d+)\}/g, (match, index) => args[index] ?? match);
}

const qtyText = (n) => String(Math.round(n * 1000) / 1000).replace(".", ",");

/** One short item, in the server's words (nextend pos_order._tolak_stok_kurang). */
export function shortageLine(short) {
	const unit = short.uom || "";
	const args = [short.item_name, qtyText(short.available), qtyText(short.requested), unit];
	if (short.picks?.length === 1) {
		return say("Stok {0} di cabang ini {1} {3}, diminta {2}. Pilih gudang {4} (stok {5}).", [
			...args,
			short.picks[0].warehouse,
			qtyText(short.picks[0].qty),
		]).replace(/ ,/g, ",");
	}
	if (short.picks?.length) {
		const list = short.picks.map((row) => `${row.warehouse} (stok ${qtyText(row.qty)})`);
		return say(
			"Stok {0} di cabang ini {1} {3}, diminta {2}. Ambil dari beberapa gudang, satu baris per gudang: {4}.",
			[...args, list.join(", ")]
		).replace(/ ,/g, ",");
	}
	// The Kepala Toko is the one who makes Sales Orders: never "ask the Kepala Toko"
	return say(
		short.kt
			? "Stok {0} hanya {1} {3}, diminta {2}. Kurangi jumlahnya."
			: "Stok {0} hanya {1} {3}, diminta {2}. Kurangi jumlahnya atau minta Kepala Toko membuat Sales Order.",
		args
	).replace(/ ,/g, ",");
}

/**
 * Why the basket cannot go on, readable to the customer. Names the first short
 * item (and how many more).
 *
 * @param {ReturnType<typeof orderOnlyItems>} shortItems
 * @returns {string} "" when nothing is short
 */
export function shortageReason(shortItems) {
	if (!shortItems?.length) return "";
	const [first, ...rest] = shortItems;
	const more = rest.length ? ` ${say("Ada {0} barang lain yang juga kurang.", [rest.length])}` : "";
	return `${shortageLine(first)}${more}`;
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
