/**
 * Preview of how a basket splits across the branch's warehouses and companies.
 *
 * The server decides the allocation (pos_next/api/split_invoice.py). Online
 * the cart shows the server's own answer (preview_allocation) and the sale is
 * refused if it changed by the time it is paid; the local allocation here
 * only fills the gap until that answer arrives, or while offline. It differs
 * from the server in one way: the server orders the non-session warehouses by
 * oldest restock, this by most stock.
 */

/**
 * @typedef {Object} SaleScope
 * @property {string} native - Session warehouse (POS Profile.warehouse)
 * @property {string} company - POS Profile company
 * @property {Object<string, {company: string, abbr: string}>} companyByWarehouse - Branch warehouses
 */

/**
 * Cart line key. A line carries its own `line_id` (two lines may hold the same
 * item + UOM: plain cans and each tinted mix); a row without one (free-item
 * rows, carts from before line ids) is keyed by item + UOM and its free flag.
 * Rows of the same line (an SPG order line split over warehouses) share the key.
 */
export function saleRowKey(row) {
	const free = row.is_free_item ? 1 : 0;
	if (row.line_id) return `${row.line_id}|${free}`;
	return `${row.item_code}|${row.uom || row.stock_uom || ""}|${free}`;
}

/**
 * Whether the server may re-allocate this cart row (mirrors _is_auto_allocated).
 * @param {Object} row - posCart invoice item
 * @param {SaleScope} scope
 */
export function isAutoAllocated(row, scope) {
	// A short SPG order row locked no stock: it is allocated like any cashier row
	if (row.pos_order_row && !row.pos_order_short) return false;
	if (row.batch_no || row.serial_no) return false;
	// A warehouse outside the branch only comes in when the cashier picked it
	return (
		!row.warehouse ||
		row.warehouse in (scope.companyByWarehouse || {}) ||
		Boolean(row.warehouse_manual)
	);
}

/**
 * Whether the cart can ship from more than one warehouse: the branch has
 * several, or the cashier picked one outside it - mirrors _allocate_rows.
 */
export function needsAllocation(rows, scope) {
	const branch = scope?.companyByWarehouse || {};
	if (!rows?.length) return false;
	return (
		Object.keys(branch).length > 1 ||
		rows.some((row) => row.warehouse_manual && row.warehouse && !(row.warehouse in branch))
	);
}

/**
 * Session warehouse first, then the rest by stock. A warehouse the cashier
 * picked by hand goes in front when `pickedFirst` (store_stock_first off); one
 * outside the branch always does - mirrors _allocate_rows.
 */
function warehouseOrder(stockByWarehouse, scope, picked = null, pickedFirst = false) {
	const branch = Object.keys(scope.companyByWarehouse || {});
	const others = branch
		.filter((wh) => wh !== scope.native)
		.sort((a, b) => (Number(stockByWarehouse[b]) || 0) - (Number(stockByWarehouse[a]) || 0));
	const order = branch.includes(scope.native) ? [scope.native, ...others] : others;
	if (!picked || (order.includes(picked) && !pickedFirst)) return order;
	return [picked, ...order.filter((wh) => wh !== picked)];
}

/**
 * Whether a Sales Order basket can split even though `needsAllocation` says
 * no: an item whose order company (where a shortfall is booked) is not the
 * session's company - mirrors nextend rencana_pesanan.
 * @param {(itemCode: string) => string|null} [orderCompanyOf]
 */
export function needsOrderAllocation(rows, scope, orderCompanyOf) {
	if (needsAllocation(rows, scope)) return true;
	return Boolean(
		orderCompanyOf &&
			rows?.some((row) => {
				const company = orderCompanyOf(row.item_code);
				return company && company !== scope?.company;
			})
	);
}

/** First warehouse in `order` (then the branch) of `company`, or null. */
function companyWarehouse(company, order, scope) {
	const byWarehouse = scope.companyByWarehouse || {};
	return (
		order.find((wh) => byWarehouse[wh]?.company === company) ||
		Object.keys(byWarehouse).find((wh) => byWarehouse[wh]?.company === company) ||
		null
	);
}

/**
 * Split `qty` (row UOM) over warehouses in order, drawing from `remaining`
 * (stock UOM, mutated). Shortfall goes to `shortfallTo` - the first warehouse
 * by default (a sale), the order company's warehouse for a Sales Order.
 * @returns {Array<{warehouse: string, qty: number}>}
 */
export function allocateQty(qty, factor, warehouses, remaining, shortfallTo = warehouses[0]) {
	const chunks = [];
	let left = qty;
	for (const warehouse of warehouses) {
		if (left <= 0) break;
		const take = Math.min(left, Math.max(0, (Number(remaining[warehouse]) || 0) / factor));
		if (take <= 0) continue;
		chunks.push({ warehouse, qty: take });
		remaining[warehouse] = (Number(remaining[warehouse]) || 0) - take * factor;
		left -= take;
	}
	if (left > 0 && shortfallTo) {
		const first = chunks.find((chunk) => chunk.warehouse === shortfallTo);
		if (first) first.qty += left;
		else if (shortfallTo === warehouses[0]) chunks.unshift({ warehouse: shortfallTo, qty: left });
		else chunks.push({ warehouse: shortfallTo, qty: left });
		remaining[shortfallTo] = (Number(remaining[shortfallTo]) || 0) - left * factor;
	}
	return chunks;
}

/**
 * Marks what a chunk's warehouse does not have: `short` (row UOM), set only when > 0.
 * The allocation books a shortfall on a warehouse (_split_row), but the goods do not
 * come from there, so the cart must not show it as a source. Draws from `onHand` (stock
 * UOM, mutated); a warehouse whose stock is not known is taken to have enough.
 */
function markShort(chunks, factor, onHand) {
	return chunks.map((chunk) => {
		if (!chunk.warehouse) return { ...chunk, short: chunk.qty };
		if (!(chunk.warehouse in onHand)) return chunk;
		const stock = Number(onHand[chunk.warehouse]) || 0;
		onHand[chunk.warehouse] = stock - chunk.qty * factor;
		const have = Math.max(0, stock / factor);
		const missing = chunk.qty - (chunk.whole_uom ? Math.floor(have + 1e-9) : have);
		return missing > 1e-6 ? { ...chunk, short: missing } : chunk;
	});
}

/**
 * What one warehouse can supply towards `qty`: whole units only when the UOM cannot be
 * split (mirrors _split_row). A fractional `qty` mixes the item's UOMs across cart rows,
 * so it is not rounded.
 */
export function usableStock(row, qty) {
	const stock = Math.max(0, Number(row.stock_qty) || 0);
	return row.whole_uom && Number.isInteger(Number(qty)) ? Math.floor(stock + 1e-9) : stock;
}

/**
 * Where `qty` of one item would be drawn from, for the warehouse picker of the
 * add/edit item dialogs (WarehouseStockList) - same order as previewSaleSplit.
 *
 * @param {Array<{warehouse: string, tier: string, stock_qty: number}>} warehouses
 *   get_item_warehouse_stock rows, stock already in the dialog's UOM
 * @param {number} qty - What the item needs in that UOM (whole cart included)
 * @param {{selected?: string, manual?: boolean, storeStockFirst?: boolean}} [options]
 * @returns {{chunks: Array<{warehouse: string, qty: number}>, shortfall: number}}
 */
export function previewWarehousePick(
	warehouses,
	qty,
	{ selected = null, manual = false, storeStockFirst = false } = {}
) {
	const stockByWarehouse = {};
	const companyByWarehouse = {};
	let native = null;
	for (const row of warehouses || []) {
		stockByWarehouse[row.warehouse] = usableStock(row, qty);
		if (row.tier === "outside") continue;
		companyByWarehouse[row.warehouse] = {};
		if (row.tier === "native") native = row.warehouse;
	}
	const picked = manual ? selected : null;
	const order = warehouseOrder(
		stockByWarehouse,
		{ native, companyByWarehouse },
		picked,
		!storeStockFirst
	);

	const chunks = [];
	let left = Number(qty) || 0;
	for (const warehouse of order) {
		if (left <= 0) break;
		const take = Math.min(left, stockByWarehouse[warehouse] || 0);
		if (take <= 0) continue;
		chunks.push({ warehouse, qty: take });
		left -= take;
	}
	return { chunks, shortfall: left > 1e-9 ? left : 0 };
}

/**
 * @param {Array<Object>} rows - posCart invoiceItems
 * @param {SaleScope} scope
 * @param {(itemCode: string) => Object<string, number>} stockOf - stock UOM per warehouse
 * @param {{storeStockFirst?: boolean, allocation?: Array<Array<{warehouse: string, qty: number}>>,
 *   orderMode?: boolean, orderCompanyOf?: (itemCode: string) => string|null}} [options]
 *   POS Settings.store_stock_first, the server's allocation per row of `rows`, and for a
 *   Sales Order the company each item's shortfall is booked on (nextend rencana_pesanan)
 * @returns {{
 *   rows: Map<string, Array<{warehouse: string, qty: number, company: string, abbr: string, short?: number}>>,
 *   groups: Array<{company: string, abbr: string, amount: number}>,
 *   company: string,
 *   native: string
 * }} `company` / `native` are the session's own (POS Profile) company / warehouse;
 *   a group's `amount` is what its invoice bills before the basket discount
 */
export function previewSaleSplit(
	rows,
	scope,
	stockOf,
	{ storeStockFirst = false, allocation = null, orderMode = false, orderCompanyOf = null } = {}
) {
	const companyByWarehouse = scope?.companyByWarehouse || {};
	const result = {
		rows: new Map(),
		groups: [],
		company: scope?.company || null,
		native: scope?.native || null,
	};
	const needed = orderMode
		? needsOrderAllocation(rows, scope, orderCompanyOf)
		: needsAllocation(rows, scope);
	if (!needed) return result;

	const remaining = {};
	const onHand = {};
	const groups = new Map();

	// Lines whose pick is honoured (outside the branch, or store_stock_first off)
	// draw first, so another line cannot take that stock (_allocate_rows)
	const honoured = (row) =>
		Boolean(row.warehouse_manual && row.warehouse) &&
		(!storeStockFirst || !(row.warehouse in companyByWarehouse));
	const drawOrder = rows.map((row, index) => index);
	drawOrder.sort((a, b) => honoured(rows[b]) - honoured(rows[a]));
	const chunksOfRow = [];

	for (const index of drawOrder) {
		const row = rows[index];
		const qty = Number(row.quantity ?? row.qty) || 0;
		const factor = Number(row.conversion_factor) || 1;
		let chunks;
		if (allocation?.[index]?.length) {
			chunks = allocation[index];
		} else if (qty > 0 && isAutoAllocated(row, scope)) {
			if (!remaining[row.item_code])
				remaining[row.item_code] = { ...(stockOf(row.item_code) || {}) };
			const picked = row.warehouse_manual ? row.warehouse : null;
			// Outside the branch and its stock not known here (an older offline cache)
			if (picked && !(picked in remaining[row.item_code]))
				remaining[row.item_code][picked] = Number.POSITIVE_INFINITY;
			const order = warehouseOrder(remaining[row.item_code], scope, picked, !storeStockFirst);
			if (orderMode) {
				// A Sales Order books what the branch lacks on the item's order company
				const company = orderCompanyOf?.(row.item_code) || scope.company;
				const target = companyWarehouse(company, order, scope);
				chunks = allocateQty(qty, factor, order, remaining[row.item_code], target);
				const booked = chunks.reduce((sum, chunk) => sum + chunk.qty, 0);
				if (!target && qty - booked > 1e-9) chunks.push({ warehouse: null, qty: qty - booked, company });
			} else {
				// What the branch and the outside pick both lack stays on the branch
				const outside = picked && !(picked in companyByWarehouse);
				chunks = allocateQty(
					qty,
					factor,
					order,
					remaining[row.item_code],
					(outside && order[1]) || order[0]
				);
			}
		} else {
			// An SPG order row keeps the split the order locked (loadPosOrder)
			chunks = row.pos_order_chunks || [{ warehouse: row.warehouse, qty }];
		}
		// An order row that locked its stock has it, whatever is left for others
		if (qty > 0 && row.is_stock_item !== 0 && isAutoAllocated(row, scope)) {
			onHand[row.item_code] ||= { ...(stockOf(row.item_code) || {}) };
			chunks = markShort(chunks, factor, onHand[row.item_code]);
		}
		chunksOfRow[index] = chunks;
	}

	rows.forEach((row, rowIndex) => {
		const qty = Number(row.quantity ?? row.qty) || 0;
		const chunks = chunksOfRow[rowIndex];

		// What the row bills: net + tax, i.e. the price after discount plus any
		// tax added on top (each company's invoice carries its own PPN)
		const amount = (Number(row.amount) || 0) + (Number(row.tax_amount) || 0);
		// Add ons bill with the row's first chunk, as on the server.
		const addons = (row.addons || []).reduce((sum, a) => sum + (Number(a.amount) || 0), 0);
		const withCompany = chunks.map((chunk, index) => {
			// Outside the branch: the chunk's own company, with that company's branch info
			const info = companyByWarehouse[chunk.warehouse] ||
				(chunk.company &&
					(Object.values(companyByWarehouse).find((b) => b.company === chunk.company) || {
						company: chunk.company,
						abbr: chunk.abbr || "",
					})) || {
					company: scope.company,
					abbr: companyByWarehouse[scope.native]?.abbr || "",
				};
			const group = groups.get(info.company) || { ...info, amount: 0 };
			group.amount += (qty ? (amount * chunk.qty) / qty : 0) + (index ? 0 : addons);
			groups.set(info.company, group);
			return { ...chunk, ...info };
		});
		result.rows.set(saleRowKey(row), withCompany);
	});

	result.groups = [...groups.values()].sort(
		(a, b) => (a.company !== scope.company) - (b.company !== scope.company)
	);
	return result;
}

/**
 * Stock of one item that cart lines already draw, `{warehouse: qty}` in a UOM of
 * `factor`, for the item dialogs. A line without a split draws from its own
 * warehouse. `excludeLine`: the line_id being edited.
 */
export function takenByWarehouse(rows, splitRows, itemCode, factor = 1, excludeLine = null) {
	const taken = {};
	for (const row of rows || []) {
		if (row.item_code !== itemCode) continue;
		if (excludeLine && row.line_id === excludeLine) continue;
		const chunks = splitRows?.get(saleRowKey(row)) || [
			{ warehouse: row.warehouse, qty: Number(row.quantity) || 0 },
		];
		const toDialog = (Number(row.conversion_factor) || 1) / (Number(factor) || 1);
		for (const { warehouse, qty } of chunks) {
			if (warehouse) taken[warehouse] = (taken[warehouse] || 0) + qty * toDialog;
		}
	}
	return taken;
}

/**
 * What the cart shows a sale ships from, as `[[item_code, warehouse, stock_qty]]`
 * - the server refuses the sale when its allocation differs (check_allocation).
 * Null when the session sells from one warehouse only.
 */
export function expectedAllocation(rows, split) {
	if (!split.rows.size) return null;
	// An order shortfall on a company outside the branch has no warehouse until
	// the server picks one: nothing the server could compare it with.
	if ([...split.rows.values()].some((chunks) => chunks.some((chunk) => !chunk.warehouse)))
		return null;
	return rows.flatMap((row) => {
		const factor = Number(row.conversion_factor) || 1;
		return (split.rows.get(saleRowKey(row)) || [])
			.filter((chunk) => chunk.qty > 0)
			.map((chunk) => [row.item_code, chunk.warehouse, chunk.qty * factor]);
	});
}

/**
 * Submission rows (formatItemsForSubmission) grouped per company of a
 * previewSaleSplit result - for the temporary receipts printed offline.
 * Add on rows follow their base row's first chunk, as on the server.
 *
 * @returns {Array<{company: string, abbr: string, items: Array<Object>}>} session company first
 */
export function splitSubmissionItems(items, split) {
	const groups = new Map();
	const sessionAbbr = split.groups.find((g) => g.company === split.company)?.abbr || "";
	const push = (company, abbr, row) => {
		if (!groups.has(company)) groups.set(company, { company, abbr, items: [] });
		groups.get(company).items.push(row);
	};
	const baseOf = {};
	const rowsPerKey = new Map();
	for (const row of items || []) {
		if (row.custom_addon_parent_key) continue;
		rowsPerKey.set(saleRowKey(row), (rowsPerKey.get(saleRowKey(row)) || 0) + 1);
	}

	for (const row of items || []) {
		if (row.custom_addon_parent_key) continue;
		const qty = Number(row.qty) || 0;
		const fallback = [
			{ company: split.company, abbr: sessionAbbr, warehouse: row.warehouse, qty },
		];
		let chunks = split.rows.get(saleRowKey(row)) || fallback;
		// An SPG order line is submitted as one row per warehouse already
		if (rowsPerKey.get(saleRowKey(row)) > 1) {
			const own = chunks.find((chunk) => chunk.warehouse === row.warehouse);
			chunks = own ? [{ ...own, qty }] : fallback;
		}
		// Chunks follow the cart quantity; a bundled free qty is billed on its own row
		const chunkTotal = chunks.reduce((sum, c) => sum + c.qty, 0) || 1;
		chunks.forEach((chunk, index) => {
			const share = chunk.qty / chunkTotal;
			push(chunk.company, chunk.abbr, {
				...row,
				warehouse: chunk.warehouse,
				qty: qty * share,
				discount_amount: (Number(row.discount_amount) || 0) * share,
			});
			if (index === 0 && row.custom_addon_key) baseOf[row.custom_addon_key] = chunk;
		});
	}
	for (const row of items || []) {
		if (!row.custom_addon_parent_key) continue;
		const base = baseOf[row.custom_addon_parent_key] || {
			company: split.company,
			abbr: sessionAbbr,
		};
		push(base.company, base.abbr, row);
	}

	return [...groups.values()].sort(
		(a, b) => (a.company !== split.company) - (b.company !== split.company)
	);
}

/** The same configured cash modes and companies used by the checkout server. */
export function mixedTransferCashPriority(groups, modeAmounts, policy) {
	const firstCompanies = new Set(policy?.first_companies || []);
	const cashModes = new Set(policy?.cash_modes || []);
	const hasPreferred = groups.some(({ company }) => firstCompanies.has(company));
	const hasOther = groups.some(({ company }) => !firstCompanies.has(company));
	const positiveModes = Object.keys(modeAmounts).filter((mode) => modeAmounts[mode] > 0);
	const hasCash = positiveModes.some((mode) => cashModes.has(mode));
	const hasTransfer = positiveModes.some((mode) => !cashModes.has(mode) && policy?.transfer_modes?.includes(mode));
	return hasPreferred && hasOther && hasCash && hasTransfer ? { firstCompanies, cashModes } : null;
}

function allocateCashFirst(groups, modeAmounts, priority, change, round) {
	const cashBalances = new Map(Object.entries(modeAmounts).filter(([mode]) => priority.cashModes.has(mode)));
	let available = Math.max(0, round([...cashBalances.values()].reduce((sum, amount) => sum + amount, 0) - change));
	const preferred = [...groups].sort(
		(a, b) => Number(priority.firstCompanies.has(b.company)) - Number(priority.firstCompanies.has(a.company))
	);
	const cashRows = [];
	for (const group of preferred) {
		for (const [mode, balance] of cashBalances) {
			const amount = round(Math.min(group.amount, balance, available));
			if (amount <= 0) continue;
			cashRows.push({ company: group.company, mode, amount });
			group.amount = round(group.amount - amount);
			cashBalances.set(mode, round(balance - amount));
			available = round(available - amount);
		}
	}
	// The primary invoice retains any cash counted as change.
	for (const [mode, amount] of cashBalances) {
		if (amount <= 0) continue;
		const row = cashRows.find((row) => row.company === groups[0].company && row.mode === mode);
		if (row) row.amount = round(row.amount + amount);
		else cashRows.push({ company: groups[0].company, mode, amount });
	}
	const otherModes = Object.fromEntries(Object.entries(modeAmounts).filter(([mode]) => !cashBalances.has(mode)));
	const secondary = groups.slice(1).sort(
		(a, b) => Number(priority.firstCompanies.has(a.company)) - Number(priority.firstCompanies.has(b.company))
	);
	return [...cashRows, ...transferByCompany([groups[0], ...secondary], otherModes, 0)];
}

/**
 * How much of each transfer payment mode lands on each company's account, so
 * the cashier can tell the customer what to send where. Follows the server
 * (split_invoice._allocate_payments): every invoice but the first is paid
 * exactly its total in the basket's mode proportions, the first (session
 * company) takes the rest. Group amounts are previews, scaled to the grand
 * total to carry the invoice discount.
 *
 * Mixed cash and transfer may apply configured cash first, then share other modes
 * over the unpaid balances. The group totals are a preview and may differ slightly
 * from server rounding.
 *
 * @param {Array<{company: string, amount: number}>} groups session company first
 * @param {Object<string, number>} modeAmounts tendered amount per payment mode
 * @param {number} grandTotal
 * @param {{cashPriority?: object, change?: number}} options
 * @returns {Array<{company: string, mode: string, amount: number}>} zero amounts dropped
 */
export function transferByCompany(groups, modeAmounts, grandTotal, { cashPriority, change = 0 } = {}) {
	const round = (n) => Math.round(n * 100) / 100;
	const tendered = Object.values(modeAmounts).reduce((sum, a) => sum + a, 0);
	if (!tendered || !groups.length) return [];
	const net = groups.reduce((sum, g) => sum + g.amount, 0);
	const scale = net > 0 && grandTotal > 0 ? grandTotal / net : 1;

	if (cashPriority) {
		const balances = groups.map((group) => ({ ...group, amount: round(group.amount * scale) }));
		if (net > 0 && grandTotal > 0) {
			balances[0].amount = round(grandTotal - balances.slice(1).reduce((sum, group) => sum + group.amount, 0));
		}
		return allocateCashFirst(balances, modeAmounts, cashPriority, change, round);
	}

	const left = { ...modeAmounts };
	let unspent = tendered;
	const rows = [];
	groups.slice(1).forEach((group) => {
		const due = Math.min(round(group.amount * scale), unspent);
		unspent = round(unspent - due);
		const entries = Object.entries(modeAmounts);
		const shares = entries.map(([, amount]) => round((due * amount) / tendered));
		shares[0] = round(due - shares.slice(1).reduce((sum, share) => sum + share, 0));
		for (const [index, [mode]] of entries.entries()) {
			const share = shares[index];
			left[mode] = round(left[mode] - share);
			if (share > 0) rows.push({ company: group.company, mode, amount: share });
		}
	});
	const first = Object.entries(left)
		.filter(([, amount]) => amount > 0)
		.map(([mode, amount]) => ({ company: groups[0].company, mode, amount }));
	return [...first, ...rows];
}
