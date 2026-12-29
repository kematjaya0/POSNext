import { roundCurrency, formatCurrencyId } from "@/utils/currency";
import { saleRowKey } from "@/utils/saleSplit";
import { normalizeJob } from "@/utils/tintingJob";

const num = (value) => Number.parseFloat(value) || 0;
const uomOf = (row) => row.uom || row.stock_uom || "";
/** Item + UOM of a row, whatever line it belongs to. */
const itemKey = (row) =>
	saleRowKey({ item_code: row.item_code, uom: uomOf(row), is_free_item: row.is_free_item });
const lineKey = (row) => `${row.line_id}|${itemKey(row)}`;

const chunkOf = (row, qty, discount) => ({
	warehouse: row.warehouse,
	...(row.company ? { company: row.company } : {}),
	qty,
	...(discount ? { discount_amount: discount } : {}),
});

/**
 * The rows of an SPG order (POS Order Item, one per warehouse) as cart lines.
 * A row carries the `line_id` of its cart line. Orders saved before that are
 * grouped by item + UOM + machine job: a row with a job starts that job's line,
 * a row without one is a split chunk of the tinted line above it unless it is
 * marked `tanpa_tinta` (a plain can of an item also sold tinted).
 *
 * @returns {Array<Object>} the first row of each line with summed `qty` and
 *   `discount_amount`, plus `chunks` ([{ warehouse, company?, qty, discount_amount? }])
 */
export function groupPosOrderRows(rows, { editable = false } = {}) {
	const lines = new Map();
	const lastTinted = new Map();
	for (const row of rows || []) {
		if (row.addon_parent_key || (editable && row.is_free_item)) continue;
		const qty = num(row.qty);
		const discount = num(row.discount_amount);
		const base = `${saleRowKey({ ...row, line_id: null })}|${row.batch_no || ""}|${row.serial_no || ""}`;
		let key = base;
		if (row.line_id) {
			key = `${lineKey(row)}|${row.batch_no || ""}|${row.serial_no || ""}`;
		} else if (row.tinting_job) {
			key = `${base}|job:${row.tinting_job}`;
			lastTinted.set(base, key);
		} else if (Number(row.tanpa_tinta)) {
			key = `${base}|plain`;
		} else if (lastTinted.has(base)) {
			key = lastTinted.get(base);
		}
		const line = lines.get(key);
		if (!line) {
			lines.set(key, {
				...row,
				qty,
				discount_amount: discount,
				chunks: [chunkOf(row, qty, discount)],
			});
			continue;
		}
		line.qty += qty;
		line.discount_amount += discount;
		line.addon_key = line.addon_key || row.addon_key;
		line.tinting_job = line.tinting_job || row.tinting_job;
		line.hpp_tinta = line.hpp_tinta || row.hpp_tinta;
		line.chunks.push(chunkOf(row, qty, discount));
		line.kurang_stok = line.kurang_stok || Number(row.kurang_stok) || 0;
	}
	return [...lines.values()];
}

/** Price per unit a cart line bills, discount included (computeBackendRate). */
function lineRate(line) {
	if (line.is_free_item) return 0;
	const price =
		line.is_rate_manually_edited === 1 ? num(line.rate) : num(line.price_list_rate) || num(line.rate);
	return roundCurrency(price - num(line.discount_amount) / (num(line.quantity) || 1));
}

function add(map, key, info, qty, amount, hpp = 0) {
	const entry = map.get(key) || { ...info, qty: 0, amount: 0, hpp: 0 };
	entry.qty += qty;
	entry.amount += amount;
	entry.hpp += hpp;
	map.set(key, entry);
}

const sameQty = (a, b) => Math.abs((a?.qty || 0) - (b?.qty || 0)) < 1e-6;
const sameMoney = (a, b, within = 1) => Math.abs((a || 0) - (b || 0)) < within;
/** `rate` is rounded to the sen, so a line's value can drift that much per unit. */
const driftOf = (qty) => Math.max(1, qty * 0.01);

/**
 * Compare an SPG order with the cart lines built from it, before they are
 * loaded. Per item + UOM + price + job: qty, value and HPP tinta; also the
 * number of lines, the add ons and the nota discount.
 *
 * In `editable` mode promo results are dropped on purpose: free rows are not
 * loaded and an item with pricing rules is compared on qty only.
 *
 * @returns {string} "" when they agree, else an Indonesian reason
 */
export function checkPosOrderLines(order, lines, { editable = false, discount = 0 } = {}) {
	const all = order.items || [];
	const rows = all.filter((r) => !r.addon_parent_key && !(editable && r.is_free_item));
	const qtyOnly = new Set(editable ? rows.filter((r) => r.pricing_rules).map(itemKey) : []);

	// The job of a chunk row: the job of the row that started its line
	const jobOfLine = new Map();
	const tintedItems = new Set();
	for (const row of rows) {
		if (!row.tinting_job) continue;
		tintedItems.add(itemKey(row));
		if (row.line_id) jobOfLine.set(lineKey(row), normalizeJob(row.tinting_job));
	}
	// Items with a chunk whose line (and so job) is unknown: orders without line_id
	const unknownJob = new Set();

	// Price groups per item: rates a few sen apart are one price
	const prices = new Map();
	const priceOf = (item, rate) => {
		const known = prices.get(item) || [];
		prices.set(item, known);
		const found = known.find((price) => Math.abs(price - rate) <= 0.02);
		if (found !== undefined) return found;
		known.push(rate);
		return rate;
	};

	const expected = { price: new Map(), job: new Map() };
	const actual = { price: new Map(), job: new Map() };
	const put = (side, row, job, price, qty, amount, hpp) => {
		const item = itemKey(row);
		const loose = qtyOnly.has(item);
		const info = { item, name: row.item_name || row.item_code, loose };
		const priceKey = loose ? item : `${item}|${priceOf(item, price)}`;
		add(side.price, priceKey, info, qty, loose ? 0 : amount);
		if (job) add(side.job, `${priceKey}|${job}`, { ...info, job }, qty, loose ? 0 : amount, hpp);
	};

	const orderLines = new Set();
	for (const row of rows) {
		const job = row.tinting_job
			? normalizeJob(row.tinting_job)
			: (row.line_id && jobOfLine.get(lineKey(row))) || "";
		if (!job && !row.line_id && !Number(row.tanpa_tinta) && tintedItems.has(itemKey(row))) {
			unknownJob.add(itemKey(row));
		}
		if (row.line_id) orderLines.add(lineKey(row));
		const rate = num(row.rate);
		put(expected, row, job, rate, num(row.qty), num(row.qty) * rate, num(row.hpp_tinta));
	}
	for (const line of lines) {
		const rate = lineRate(line);
		put(
			actual,
			line,
			normalizeJob(line.tinting?.job),
			rate,
			num(line.quantity),
			num(line.quantity) * rate,
			num(line.tinting?.hpp_tinta)
		);
	}

	const describe = (entry) => {
		if (!entry) return __("tidak ada");
		if (entry.loose) return __("{0} buah", [entry.qty]);
		return __("{0} buah = {1}", [entry.qty, formatCurrencyId(roundCurrency(entry.amount))]);
	};
	const refuse = (detail) =>
		__("Pesanan {0} tidak dimuat karena isi keranjang tidak sama dengan pesanan SPG. {1} {2}", [
			order.kode || order.name,
			detail,
			editable
				? __("Pesanan tidak dibatalkan dan struknya masih berlaku. Hubungi admin dengan nomor pesanan ini.")
				: __("Jangan dibayar dulu. Minta SPG membuat pesanan baru, lalu hubungi admin dengan nomor pesanan ini."),
		]);
	const differs = (name, job, want, got) =>
		refuse(
			__("{0}: di pesanan {1}, di keranjang {2}.", [
				job ? __("{0} (no. job {1})", [name, job]) : name,
				describe(want),
				describe(got),
			])
		);

	for (const key of new Set([...expected.price.keys(), ...actual.price.keys()])) {
		const want = expected.price.get(key);
		const got = actual.price.get(key);
		if (!sameQty(want, got) || !sameMoney(want?.amount, got?.amount, driftOf(want?.qty || 0))) {
			return differs((want || got).name, "", want, got);
		}
	}
	for (const key of new Set([...expected.job.keys(), ...actual.job.keys()])) {
		const want = expected.job.get(key);
		const got = actual.job.get(key);
		const entry = want || got;
		// A chunk of unknown job can only add to a job's line
		const partial = unknownJob.has(entry.item);
		const qtyOk = partial ? (got?.qty || 0) >= (want?.qty || 0) - 1e-6 : sameQty(want, got);
		const moneyOk = partial || sameMoney(want?.amount, got?.amount, driftOf(want?.qty || 0));
		if (!qtyOk || !moneyOk) return differs(entry.name, entry.job, want, got);
		if (!sameMoney(want?.hpp, got?.hpp)) {
			return refuse(
				__("{0} (no. job {1}): HPP tinta di pesanan {2}, di keranjang {3}.", [
					entry.name,
					entry.job,
					formatCurrencyId(want?.hpp || 0),
					formatCurrencyId(got?.hpp || 0),
				])
			);
		}
	}

	if (rows.every((r) => r.line_id) && orderLines.size !== lines.length) {
		return refuse(__("Jumlah baris di pesanan {0}, di keranjang {1}.", [orderLines.size, lines.length]));
	}

	const addonOrder = all
		.filter((r) => r.addon_parent_key)
		.reduce((sum, r) => sum + (num(r.qty) || 1) * num(r.rate), 0);
	const addonCart = lines
		.flatMap((l) => l.addons || [])
		.reduce((sum, a) => sum + num(a.amount), 0);
	if (!sameMoney(addonOrder, addonCart)) {
		return refuse(
			__("Biaya add on di pesanan {0}, di keranjang {1}.", [
				formatCurrencyId(addonOrder),
				formatCurrencyId(addonCart),
			])
		);
	}
	if (!sameMoney(num(order.discount_amount), discount)) {
		return refuse(
			__("Diskon nota di pesanan {0}, di keranjang {1}.", [
				formatCurrencyId(num(order.discount_amount)),
				formatCurrencyId(discount),
			])
		);
	}
	return "";
}
