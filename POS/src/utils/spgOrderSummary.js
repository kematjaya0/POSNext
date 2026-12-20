/**
 * Confirmation summary of an SPG order: cart rows per company (PT / CV) with
 * the stock status of each row, and the total of each company.
 */
import { saleRowKey } from "@/utils/saleSplit";

/** "PT" / "CV" from the company name; the abbreviation when it has neither. */
export function companyTag(company, abbr = "") {
	const name = String(company || "");
	if (/(^|[\s,.])CV([\s,.]|$)/i.test(name)) return "CV";
	if (/(^|[\s,.])PT([\s,.]|$)/i.test(name)) return "PT";
	return abbr || name || "";
}

/**
 * @param {Array} items - posCart invoiceItems
 * @param {Object|null} split - posCart saleSplit ({rows: Map, groups: []})
 * @param {Array} shortItems - orderOnlyItems result
 * @param {number|null} grandTotal - cart total after discount: each company's `payable` is its
 *   share of it (the session company takes the rounding rest, like the cashier's split)
 * @returns {{groups: Array<{key: string, tag: string, total: number, payable: number, rows: Array}>}}
 */
export function orderTotals(items, split, shortItems = [], grandTotal = null) {
	const shortOf = new Map((shortItems || []).map((entry) => [entry.item_code, entry]));
	const groups = new Map();
	const add = (key, tag, row, qty, amount) => {
		if (!groups.has(key)) groups.set(key, { key, tag, total: 0, rows: [] });
		const group = groups.get(key);
		const entry = shortOf.get(row.item_code);
		group.total += amount;
		group.rows.push({
			key: `${row.item_code}|${row.uom}|${group.rows.length}`,
			item_name: row.item_name || row.item_code,
			qty,
			uom: row.uom || "",
			amount,
			short: Boolean(entry),
			available: entry ? entry.available : null,
		});
	};
	for (const row of items || []) {
		const qty = Number(row.quantity ?? row.qty) || 0;
		const amount = (Number(row.amount) || 0) + (Number(row.tax_amount) || 0);
		const chunks = split?.rows?.get(saleRowKey(row));
		if (!chunks?.length) {
			add("_", companyTag(split?.company), row, qty, amount);
			continue;
		}
		chunks.forEach((chunk) => {
			add(
				chunk.company || "_",
				companyTag(chunk.company, chunk.abbr),
				row,
				chunk.qty,
				qty ? (amount * chunk.qty) / qty : 0
			);
		});
	}
	const list = [...groups.values()];
	const net = list.reduce((sum, group) => sum + group.total, 0);
	const scale = grandTotal != null && net > 0 ? Number(grandTotal) / net : 1;
	list.forEach((group) => (group.payable = Math.round(group.total * scale)));
	if (grandTotal != null && net > 0 && list.length > 1) {
		const main = list.find((group) => group.key === split?.company) || list[0];
		main.payable =
			Math.round(Number(grandTotal)) -
			list.filter((group) => group !== main).reduce((sum, group) => sum + group.payable, 0);
	}
	return { groups: list };
}

/** Saved order (get_order) as the cards of SpgCompanyTotals: one per nota, what its company is paid. */
export function partsToGroups(parts, ppnNote = () => "") {
	return (parts || []).map((part) => ({
		key: part.name,
		tag: companyTag(part.company, part.abbr),
		label: part.label || "",
		note: part.is_pkp ? ppnNote(part) : "",
		payable: Number(part.grand_total) || 0,
	}));
}
