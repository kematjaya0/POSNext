import { beforeEach, describe, expect, it, vi } from "vitest";
import { createPinia, setActivePinia } from "pinia";

let companyTaxes = {};
vi.mock("frappe-ui", () => ({
	createResource: () => ({ fetch: vi.fn(), submit: vi.fn(async () => companyTaxes) }),
}));
vi.mock("@/utils/offline", () => ({ isOffline: () => false, getCachedItem: vi.fn() }));
vi.mock("@/utils/offline/uuid", () => ({ generateUUID: () => "uuid" }));
vi.mock("@/utils/offline/db", () => ({ db: {} }));
globalThis.__ = (s, args = []) => String(s).replace(/\{(\d+)\}/g, (_, i) => args[i]);

import { useInvoice } from "@/composables/useInvoice";
import { checkPosOrderLines } from "@/utils/posOrderLines";

const newCart = () => {
	setActivePinia(createPinia());
	return useInvoice();
};
const sen = (value) => Math.round(value * 100) / 100;

/** One SPG cart line: a typed price (or the list price), a line discount in % or Rp. */
const cartLine = ({ id, item = "A", list = 150000, typed = null, qty = 1, pct = 0, cash = 0, job = null }) => {
	const base = qty * (typed ?? list);
	const discount_amount = pct ? sen((base * pct) / 100) : cash;
	return {
		line_id: id,
		item_code: item,
		uom: "Nos",
		stock_uom: "Nos",
		quantity: qty,
		price_list_rate: list,
		rate: typed ?? list,
		is_rate_manually_edited: typed ? 1 : 0,
		original_rate: typed ? list : null,
		discount_amount,
		discount_percentage: pct || (discount_amount / base) * 100,
		pricing_rules: discount_amount ? "PRLE-1" : "",
		warehouse: "PT",
		tax_amount: 0,
		amount: base - discount_amount,
		...(job ? { tinting: { job, hpp_tinta: 1000 } } : {}),
	};
};

/**
 * What the SPG cart sends, split over warehouses the way the server does it
 * (pos_next.api.split_invoice._split_row) and saved on POS Order Item.
 */
function savedOrder(cart, lines, splits, discount_amount = 0) {
	cart.invoiceItems.value = lines;
	for (const line of cart.invoiceItems.value) cart.recalculateItem(line);
	const sent = cart.formatItemsForSubmission(cart.invoiceItems.value);
	const rows = [];
	sent.forEach((row, index) => {
		const chunks = splits[index] || [["PT", row.qty]];
		chunks.forEach(([warehouse, qty], n) => {
			const saved = {
				...row,
				warehouse,
				qty,
				discount_amount: sen((row.discount_amount * qty) / row.qty),
				tinting_job: n ? null : row.custom_tinting_job || null,
				hpp_tinta: n ? 0 : row.custom_hpp_tinta || 0,
				tanpa_tinta: row.custom_tanpa_tinta || 0,
			};
			rows.push(saved);
		});
	});
	rows.sort((a, b) => (a.warehouse < b.warehouse ? 1 : a.warehouse > b.warehouse ? -1 : 0));
	const total = rows.reduce((sum, r) => sum + r.qty * r.rate, 0) - discount_amount;
	return { name: "SPO-1", kode: "SPG-1", discount_amount, items: rows, total };
}

const billed = (rows) =>
	rows
		.map((r) => [r.item_code, r.warehouse, r.qty, r.rate, sen(r.discount_amount)].join("|"))
		.sort();

describe("order lines with a typed price and a line discount", () => {
	beforeEach(() => {
		companyTaxes = {};
	});

	const PROMO = () => [
		cartLine({ id: "a", typed: 185000, cash: 15000, job: "1001" }),
		cartLine({ id: "b", typed: 210000, cash: 15000, job: "1002" }),
	];

	it("cashier: two tinted colours with a promo bill 365.000, typed price shown gross", () => {
		const order = savedOrder(newCart(), PROMO(), []);
		const cart = newCart();

		expect(cart.loadPosOrder(order)).toBe("");
		expect(cart.grandTotal.value).toBe(365000);
		expect(cart.invoiceItems.value.map((l) => [l.rate, l.discount_amount, l.original_rate])).toEqual([
			[185000, 15000, 150000],
			[210000, 15000, 150000],
		]);
		expect(billed(cart.formatItemsForSubmission(cart.invoiceItems.value))).toEqual(billed(order.items));
	});

	it("cashier: an uneven discount over a PT/CV split is submitted row by row as saved", () => {
		const lines = [cartLine({ id: "a", typed: 99995, qty: 9, cash: 3504, job: "1001" })];
		const order = savedOrder(newCart(), lines, [[["PT", 5], ["CV", 4]]]);
		const cart = newCart();

		expect(cart.loadPosOrder(order)).toBe("");
		const rows = cart.formatItemsForSubmission(cart.invoiceItems.value);
		expect(billed(rows)).toEqual(billed(order.items));
		expect(rows.map((r) => [r.custom_tinting_job, r.custom_job_potongan])).toEqual([
			["1001", undefined],
			[undefined, "1001"],
		]);
		expect(Math.abs(cart.grandTotal.value - order.total)).toBeLessThan(1);
	});

	it("edit mode drops the promo and brings back the full typed price", () => {
		const order = savedOrder(newCart(), PROMO(), [[["PT", 1]]]);
		const cart = newCart();

		expect(cart.loadPosOrder(order, { editable: true })).toBe("");
		expect(cart.invoiceItems.value.map((l) => [l.rate, l.discount_amount])).toEqual([
			[185000, 0],
			[210000, 0],
		]);
		expect(cart.grandTotal.value).toBe(395000);
		expect(cart.formatItemsForSubmission(cart.invoiceItems.value).map((r) => r.rate)).toEqual([
			185000, 210000,
		]);
	});

	it("edit mode keeps a manual discount (no promo rule) on the typed price", () => {
		const lines = [{ ...cartLine({ id: "a", typed: 185000, qty: 2, cash: 10000, job: "1001" }), pricing_rules: "" }];
		const order = savedOrder(newCart(), lines, []);
		const cart = newCart();

		expect(cart.loadPosOrder(order, { editable: true })).toBe("");
		expect(cart.invoiceItems.value[0].rate).toBe(185000);
		expect(cart.grandTotal.value).toBe(360000);
	});

	it("a changed line is billed from the cart again, not from the order", () => {
		const order = savedOrder(newCart(), PROMO(), []);
		const cart = newCart();
		cart.loadPosOrder(order);
		const line = cart.invoiceItems.value[0];
		line.discount_amount = 0;
		line.discount_percentage = 0;
		cart.recalculateItem(line);

		expect(cart.formatItemsForSubmission(cart.invoiceItems.value)[0].rate).toBe(185000);
	});
});

/** mulberry32: the same baskets on every run. */
function random(seed) {
	let state = seed;
	return () => {
		state = (state + 0x6d2b79f5) | 0;
		let t = Math.imul(state ^ (state >>> 15), 1 | state);
		t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
		return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
	};
}

function basket(rand) {
	const int = (min, max) => min + Math.floor(rand() * (max - min + 1));
	const pick = (list) => list[int(0, list.length - 1)];
	const lines = [];
	const splits = [];
	const plain = new Set();
	for (let i = 0, count = int(1, 4); i < count; i++) {
		const item = pick(["A", "B", "C"]);
		const list = { A: 150000, B: 99995, C: 277500 }[item];
		const tinted = rand() < 0.6;
		if (!tinted && plain.has(item)) continue;
		if (!tinted) plain.add(item);
		const typed = rand() < 0.5 ? int(10000, 500000) : null;
		const qty = int(1, 15);
		const base = qty * (typed ?? list);
		const kind = pick(["none", "percent", "rupiah"]);
		lines.push(
			cartLine({
				id: `l${i}`,
				item,
				list,
				typed,
				qty,
				pct: kind === "percent" ? pick([10, 2.5, 3.33, int(1, 4999) / 100]) : 0,
				cash: kind === "rupiah" ? int(1, Math.floor(base / 2)) : 0,
				job: tinted ? `9${i}` : null,
			})
		);
		const first = int(1, qty);
		splits.push(
			rand() < 0.5 || first === qty ? [["PT", qty]] : [["PT", first], ["CV", qty - first]]
		);
	}
	const net = lines.reduce((sum, l) => sum + l.quantity * l.rate - l.discount_amount, 0);
	return { lines, splits, discount: rand() < 0.25 ? int(1, Math.floor(net / 10)) : 0 };
}

describe("random baskets (seeded)", () => {
	const TAXES = {
		none: {},
		included: { company: "PT Co", taxes: { "PT Co": [{ charge_type: "On Net Total", rate: 11, included_in_print_rate: 1 }] } },
		added: { company: "PT Co", taxes: { "PT Co": [{ charge_type: "On Net Total", rate: 11, included_in_print_rate: 0 }] } },
	};

	it.each(Object.keys(TAXES))(
		"every correct order loads and bills as saved; a tampered one is refused (tax %s)",
		async (tax) => {
			companyTaxes = TAXES[tax];
			const rand = random(20261222);
			const cashier = newCart();
			const spg = newCart();
			await cashier.loadTaxRules("Kasir");
			await spg.loadTaxRules("Kasir");
			const failed = [];
			for (let n = 0; n < 1500; n++) {
				const { lines, splits, discount } = basket(rand);
				const order = savedOrder(spg, lines, splits, discount);
				const reason = cashier.loadPosOrder(order);
				if (reason) {
					failed.push([n, "refused", reason]);
					continue;
				}
				const loaded = cashier.invoiceItems.value;
				const rows = cashier.formatItemsForSubmission(loaded);
				if (JSON.stringify(billed(rows)) !== JSON.stringify(billed(order.items))) {
					failed.push([n, "rows", billed(rows), billed(order.items)]);
				}
				// The nota discount comes off the grand total, PPN added on top included
				const goods = order.total + discount;
				const total = goods * (tax === "added" ? 1.11 : 1) - discount;
				// Rows carry the rate rounded to the sen, the cart the line value
				if (Math.abs(cashier.grandTotal.value - total) > 1) {
					failed.push([n, "total", cashier.grandTotal.value, total]);
				}
				const target = Math.floor(rand() * loaded.length);
				const field = loaded[target].is_rate_manually_edited ? "rate" : "price_list_rate";
				for (const change of [{ quantity: loaded[target].quantity + 1 }, { [field]: loaded[target][field] - 100 }]) {
					const tampered = loaded.map((l, i) => (i === target ? { ...l, ...change } : l));
					if (!checkPosOrderLines(order, tampered, { discount })) failed.push([n, "accepted", change]);
				}
			}
			expect(failed.slice(0, 3)).toEqual([]);
		},
		60000
	);
});
