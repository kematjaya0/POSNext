/**
 * Which nota an item lands on: the company owning the source warehouse bills
 * it, a PKP company (Company.is_pkp, the PT) as "Nota PPN", any other (the CV)
 * as "Nota Non PPN". A company that is not known gives no label: never guess.
 */

const LABELS = {
	PPN: {
		className: "ppn-badge-tax bg-blue-100 text-blue-700",
		mobileClass: "items-m-ppn",
		title: () => __("Masuk Nota PPN"),
	},
	"NON PPN": {
		className: "bg-gray-200 text-gray-700",
		mobileClass: "items-m-ppn items-m-ppn--non",
		title: () => __("Masuk Nota Non PPN"),
	},
	MIX: {
		className: "bg-purple-100 text-purple-700",
		mobileClass: "items-m-ppn items-m-ppn--mix",
		title: () => __("Stok ada di gudang PPN dan Non PPN"),
	},
};

export const ppnBadgeClass = (label) => LABELS[label]?.className;
export const ppnBadgeMobileClass = (label) => LABELS[label]?.mobileClass;
export const ppnBadgeTitle = (label) => LABELS[label]?.title();

/**
 * @param {Object} info - an entry of scope.companyByWarehouse
 * @returns {"PPN"|"NON PPN"|null}
 */
function infoLabel(info) {
	if (info?.is_pkp === undefined || info.is_pkp === null) return null;
	return Number(info.is_pkp) ? "PPN" : "NON PPN";
}

const branchInfos = (scope) => Object.values(scope?.companyByWarehouse || {});

/**
 * @param {string} company
 * @param {import("./saleSplit").SaleScope} scope
 */
export function companyPpnLabel(company, scope) {
	return infoLabel(branchInfos(scope).find((info) => info?.company === company));
}

/**
 * Label of the item list, from the positive stock of the branch warehouses.
 * @param {{stock_by_company?: Object<string, number>}} item - stock per company abbr
 * @param {import("./saleSplit").SaleScope} scope
 * @returns {"PPN"|"NON PPN"|"MIX"|null}
 */
export function itemPpnLabel(item, scope) {
	const infos = branchInfos(scope);
	const labels = new Set(
		Object.entries(item?.stock_by_company || {})
			.filter(([, qty]) => Number(qty) > 0)
			.map(([abbr]) => infoLabel(infos.find((info) => info?.abbr === abbr)))
	);
	if (!labels.size || labels.has(null)) return null;
	return labels.size > 1 ? "MIX" : [...labels][0];
}

/**
 * Label of one warehouse part of a cart row (saleSplit chunk).
 *
 * For a warehouse outside the branch previewSaleSplit fills in the session
 * company until the server's allocation arrives, so such a chunk is labelled
 * only when `sources` (the chunks the split was made from) names its company.
 * @param {{warehouse: string|null, company: string}} chunk
 * @param {import("./saleSplit").SaleScope} scope
 * @param {Array<{warehouse: string, company?: string}>} [sources]
 */
export function chunkPpnLabel(chunk, scope, sources = []) {
	const known =
		!chunk.warehouse ||
		chunk.warehouse in (scope?.companyByWarehouse || {}) ||
		sources.some((source) => source.warehouse === chunk.warehouse && source.company);
	return known ? companyPpnLabel(chunk.company, scope) : null;
}

/**
 * The one badge beside the name of a cart row without a warehouse panel: never
 * MIX. A branch with a single warehouse has no split, so the row's warehouse
 * (else the session's) decides.
 */
export function rowPpnLabel(row, chunks, scope, sources) {
	if (chunks?.length) {
		const labels = new Set(chunks.map((chunk) => chunkPpnLabel(chunk, scope, sources)));
		return labels.size === 1 ? [...labels][0] : null;
	}
	return infoLabel(scope?.companyByWarehouse?.[row.warehouse || scope?.native]);
}
