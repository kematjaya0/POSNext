/**
 * Fields an offline checkout needs when it makes a Sales Order (nextend POS
 * Terpadu PT/CV, plan 2026-11-29 Fase 6). Without `doctype` the sync sends the
 * queue entry as a Sales Invoice, so an order taken offline became a sale.
 * nextend splits it into PT and CV orders on sync, checks the split against
 * `expected_allocation` and flags the group "Perlu Dicek" when it moved.
 *
 * @param {{targetDoctype: string, deliveryDate?: string, dpSplit?: Object<string, number>,
 *   expectedAllocation?: Array}} cart
 * @returns {Object} fields to merge into the offline invoice data
 */
export function offlineOrderFields({ targetDoctype, deliveryDate, dpSplit, expectedAllocation }) {
	if (targetDoctype !== "Sales Order") return {};
	return {
		doctype: "Sales Order",
		delivery_date: deliveryDate || null,
		nextend_dp_split: dpSplit ? JSON.stringify(dpSplit) : null,
		expected_allocation: expectedAllocation || null,
	};
}
