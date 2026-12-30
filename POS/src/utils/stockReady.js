/**
 * When the item list treats an item as out of stock. No imports: the offline
 * worker uses the same rule as the screen.
 */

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
 * An item the "Ready" option of the item list hides: a Product Bundle whose
 * components are short, else a stock item with nothing left in the territory.
 * An item that carries no stock data is never hidden.
 *
 * @param {Object} item - Item payload of the item list (not reduced by the cart)
 * @param {{qty: number, outside: number}|null} [entry] - stock store entry
 */
export function isNotReady(item, entry) {
	if (item?.actual_qty === undefined && item?.stock_qty === undefined) return false;
	if (item.is_bundle) return (Number(entry?.qty ?? item.actual_qty ?? item.stock_qty) || 0) <= 0;
	return isStockEmpty(item, entry);
}
