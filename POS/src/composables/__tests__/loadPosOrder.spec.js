import { describe, it, expect, beforeEach, vi } from "vitest";
import { setActivePinia, createPinia } from "pinia";

vi.mock("frappe-ui", () => ({ createResource: () => ({ fetch: vi.fn(), submit: vi.fn() }) }));
vi.mock("@/utils/offline", () => ({ isOffline: () => false, getCachedItem: vi.fn() }));
vi.mock("@/utils/offline/uuid", () => ({ generateUUID: () => "uuid" }));
vi.mock("@/utils/offline/db", () => ({ db: {} }));
globalThis.__ = (s, args = []) => String(s).replace(/\{(\d+)\}/g, (_, i) => args[i]);

import { useInvoice } from "@/composables/useInvoice";
import { previewSaleSplit } from "@/utils/saleSplit";

// SPG order: base row with promo discount, tinted open price row split over two
// warehouses, promo free item.
const ORDER = {
	name: "SPO-261007-0001",
	sales_person: "SPG Ani",
	discount_amount: 5000,
	coupon_code: "HEMAT",
	items: [
		{ item_code: "A", qty: 2, uom: "Nos", warehouse: "W1", price_list_rate: 100, rate: 90,
			discount_percentage: 10, discount_amount: 10, pricing_rules: "PRLE-1" },
		{ item_code: "B", qty: 1, uom: "Nos", warehouse: "W1", price_list_rate: 50, rate: 70,
			is_rate_manually_edited: 1, hpp_tinta: 12, tinting_job: "J-9" },
		{ item_code: "B", qty: 1, uom: "Nos", warehouse: "W2", price_list_rate: 50, rate: 70,
			is_rate_manually_edited: 1 },
		{ item_code: "FREE", qty: 1, uom: "Nos", warehouse: "W1", price_list_rate: 20, rate: 0,
			discount_percentage: 100, pricing_rules: "PRLE-2", is_free_item: 1 },
	],
};

describe("loadPosOrder", () => {
	it("keeps a saved price list when loading an order", () => {
		setActivePinia(createPinia());
		const invoice = useInvoice();
		invoice.loadPosOrder({...ORDER, items: [{...ORDER.items[0], custom_selling_price_list: "Harga Spesial"}]});
		expect(invoice.formatItemsForSubmission(invoice.invoiceItems.value)[0].custom_selling_price_list).toBe("Harga Spesial");
	});

	let invoice;
	beforeEach(() => {
		setActivePinia(createPinia());
		invoice = useInvoice();
	});

	it("cashier: rows read-only with locked prices, cart tied to the order", () => {
		invoice.loadPosOrder(ORDER);
		const rows = invoice.invoiceItems.value;
		expect(rows.map((r) => r.item_code)).toEqual(["A", "B", "FREE"]);
		expect(rows.every((r) => r.pos_order_row && r.is_resolved_barcode)).toBe(true);
		expect(rows[0].discount_percentage).toBe(10);
		// The SPG's open price and tinting come back on the merged line.
		expect(rows[1]).toMatchObject({
			quantity: 2,
			rate: 70,
			price_list_rate: 50,
			is_rate_manually_edited: 1,
			original_rate: 50,
			tinting: { job: "J-9", hpp_tinta: 12 },
		});
		expect(rows[0].tinting).toBeUndefined();
		const submitted = invoice.formatItemsForSubmission(rows);
		expect(submitted.filter((r) => r.item_code === "B").map((r) => [r.warehouse, r.rate, r.custom_tinting_job])).toEqual([
			["W1", 70, "J-9"],
			["W2", 70, undefined],
		]);
		expect(invoice.posOrder.value).toBe(ORDER.name);
		expect(invoice.couponCode.value).toBe("HEMAT");
		expect(invoice.posOrderSalesPerson.value).toBe("SPG Ani");
	});

	it("SPG edit: rows editable, promo results dropped, manual discount kept", () => {
		invoice.loadPosOrder(ORDER, { editable: true });
		const rows = invoice.invoiceItems.value;
		expect(rows.map((r) => r.item_code)).toEqual(["A", "B"]);
		expect(rows.some((r) => r.pos_order_row || r.is_resolved_barcode)).toBe(false);
		expect(rows[0]).toMatchObject({ discount_percentage: 0, pricing_rules: "", quantity: 2 });
		expect(rows[1]).toMatchObject({ rate: 70, tinting: { job: "J-9", hpp_tinta: 12 } });
		expect(invoice.posOrder.value).toBe(null);
		expect(invoice.couponCode.value).toBe(null);
		expect(invoice.additionalDiscount.value).toBe(5000);
		expect(invoice.posOrderSalesPerson.value).toBe(null);
	});

	it("the SPG's delivery choice follows the order to the cashier and back to the SPG", () => {
		invoice.loadPosOrder(ORDER);
		expect(invoice.posOrderDelivery.value).toBe(null);

		const delivered = { ...ORDER, dikirim: 1, alamat_kirim: "Jl. Kenanga 14", catatan_kirim: "sore", jalur_kirim: "Cabang" };
		invoice.loadPosOrder(delivered);
		expect(invoice.posOrderDelivery.value).toEqual({ alamat: "Jl. Kenanga 14", catatan: "sore", jalur: "Cabang" });
		invoice.loadPosOrder(delivered, { editable: true });
		expect(invoice.posOrderDelivery.value).toEqual({ alamat: "Jl. Kenanga 14", catatan: "sore", jalur: "Cabang" });

		invoice.resetInvoice();
		expect(invoice.posOrderDelivery.value).toBe(null);
	});
});

describe("loadPosOrder: one line per machine job", () => {
	let invoice;
	beforeEach(() => {
		setActivePinia(createPinia());
		invoice = useInvoice();
	});

	// Cream (J1) split over two warehouses, grey (J2), and a plain can of the same
	// base marked tanpa_tinta (also split): scenarios 1 + 3 saved by an SPG.
	const ORDER_BASE = {
		name: "SPO-1",
		items: [
			{ item_code: "BASE", qty: 1, uom: "Nos", warehouse: "W1", price_list_rate: 150000, rate: 185000,
				is_rate_manually_edited: 1, tinting_job: "J1", hpp_tinta: 12000 },
			{ item_code: "BASE", qty: 1, uom: "Nos", warehouse: "W2", price_list_rate: 150000, rate: 185000,
				is_rate_manually_edited: 1 },
			{ item_code: "BASE", qty: 1, uom: "Nos", warehouse: "W1", price_list_rate: 150000, rate: 210000,
				is_rate_manually_edited: 1, tinting_job: "J2", hpp_tinta: 31000 },
			{ item_code: "BASE", qty: 2, uom: "Nos", warehouse: "W1", price_list_rate: 150000, rate: 150000,
				tanpa_tinta: 1 },
			{ item_code: "BASE", qty: 1, uom: "Nos", warehouse: "W2", price_list_rate: 150000, rate: 150000,
				tanpa_tinta: 1 },
		],
	};

	it("cashier: three lines, both jobs and HPPs kept, the plain line without job", () => {
		invoice.loadPosOrder(ORDER_BASE);
		const lines = invoice.invoiceItems.value;
		expect(lines).toHaveLength(3);
		expect(new Set(lines.map((l) => l.line_id)).size).toBe(3);
		expect(lines.map((l) => [l.quantity, l.tinting?.job, l.tinting?.hpp_tinta, l.rate])).toEqual([
			[2, "J1", 12000, 185000],
			[1, "J2", 31000, 210000],
			[3, undefined, undefined, 150000],
		]);
		expect(lines[0].pos_order_chunks).toEqual([
			{ warehouse: "W1", qty: 1 },
			{ warehouse: "W2", qty: 1 },
		]);
		expect(lines[2].pos_order_chunks).toEqual([
			{ warehouse: "W1", qty: 2 },
			{ warehouse: "W2", qty: 1 },
		]);
		const rows = invoice.formatItemsForSubmission(lines);
		expect(rows.map((r) => [r.warehouse, r.qty, r.custom_tinting_job, r.custom_tanpa_tinta])).toEqual([
			["W1", 1, "J1", undefined],
			["W2", 1, undefined, undefined],
			["W1", 1, "J2", undefined],
			["W1", 2, undefined, 1],
			["W2", 1, undefined, 1],
		]);
	});

	it("SPG edit keeps the same three lines editable", () => {
		invoice.loadPosOrder(ORDER_BASE, { editable: true });
		const lines = invoice.invoiceItems.value;
		expect(lines).toHaveLength(3);
		expect(lines.some((l) => l.pos_order_row)).toBe(false);
		expect(lines.map((l) => l.tinting?.job)).toEqual(["J1", "J2", undefined]);
	});

	it("an order of an item with one tinted line and its chunk still loads as one line", () => {
		invoice.loadPosOrder({ ...ORDER_BASE, items: ORDER_BASE.items.slice(0, 2) });
		expect(invoice.invoiceItems.value).toHaveLength(1);
		expect(invoice.invoiceItems.value[0].quantity).toBe(2);
	});

	it("never drops a second job: same item, two jobs, no marker", () => {
		invoice.loadPosOrder({
			name: "SPO-2",
			items: [
				{ item_code: "BASE", qty: 1, uom: "Nos", warehouse: "W1", price_list_rate: 100, rate: 100, tinting_job: "J7", hpp_tinta: 5 },
				{ item_code: "BASE", qty: 1, uom: "Nos", warehouse: "W1", price_list_rate: 100, rate: 100, tinting_job: "J8", hpp_tinta: 6 },
			],
		});
		expect(invoice.invoiceItems.value.map((l) => [l.tinting.job, l.tinting.hpp_tinta])).toEqual([
			["J7", 5],
			["J8", 6],
		]);
	});
});

describe("loadPosOrder with variant rows", () => {
	it("keeps each variant, its unit and its price", () => {
		setActivePinia(createPinia());
		const invoice = useInvoice();
		const row = (item_code, uom, rate) => ({
			item_code,
			qty: 1,
			uom,
			warehouse: "W1",
			price_list_rate: rate,
			rate,
		});
		invoice.loadPosOrder({
			...ORDER,
			items: [row("TPL-5", "Nos", 100), row("TPL-25", "Box", 450)],
		});
		expect(invoice.invoiceItems.value.map((r) => [r.item_code, r.uom, r.rate])).toEqual([
			["TPL-5", "Nos", 100],
			["TPL-25", "Box", 450],
		]);
	});
});

// One line per warehouse the SPG picked (plan 2026-12-28)
describe("loadPosOrder: gudang pilihan per baris", () => {
	const line = (line_id, warehouse, extra = {}) => ({
		item_code: "X", qty: 1, uom: "Nos", warehouse, price_list_rate: 100, rate: 100, line_id,
		...extra,
	});
	const ORDER_AB = {
		name: "SPO-261228-0001",
		items: [line("L1", "A"), line("L2", "B", { gudang_pilihan: "B" })],
	};
	const load = (order, options) => {
		setActivePinia(createPinia());
		const invoice = useInvoice();
		invoice.loadPosOrder(order, options);
		return invoice.invoiceItems.value;
	};
	const summary = (rows) =>
		rows.map((r) => [r.warehouse, r.quantity, Boolean(r.warehouse_manual)]);

	it("cashier: two lines, submitted as the order locked them", () => {
		const rows = load(ORDER_AB);
		expect(summary(rows)).toEqual([
			["A", 1, false],
			["B", 1, false],
		]);
		expect(rows.map((r) => r.pos_order_chunks)).toEqual([
			[{ warehouse: "A", qty: 1 }],
			[{ warehouse: "B", qty: 1 }],
		]);
	});

	it("reopened order keeps the two lines and the pick", () => {
		expect(summary(load(ORDER_AB, { editable: true }))).toEqual([
			["A", 1, false],
			["B", 1, true],
		]);
	});

	it("a short row keeps its pick, not the warehouse of its first chunk", () => {
		const rows = load({
			name: "SPO-1",
			items: [line("L1", "A", { gudang_pilihan: "B", kurang_stok: 1 })],
		});
		expect(summary(rows)).toEqual([["B", 1, true]]);
	});

	it("an order without the field loads as before", () => {
		const items = [line("L1", "A", { kurang_stok: 1 })];
		expect(summary(load({ name: "SPO-1", items }))).toEqual([["A", 1, false]]);
	});
});

describe("loadPosOrder: gudang di luar cabang milik company lain", () => {
	const BRANCH = {
		native: "Toko - PTU",
		company: "PT Uji",
		companyByWarehouse: {
			"Toko - PTU": { company: "PT Uji", abbr: "PTU", is_pkp: 1 },
			"Toko - CVU": { company: "CV Uji", abbr: "CVU", is_pkp: 0 },
		},
	};
	const orderRow = (item_code, warehouse, company, price, extra = {}) => ({
		line_id: item_code,
		item_code,
		qty: 1,
		uom: "Sak",
		warehouse,
		...(company ? { company } : {}),
		price_list_rate: price,
		rate: price,
		...extra,
	});
	const OUT = orderRow("COR", "Jauh - CVU", "CV Uji", 38000);
	const IN = orderRow("PAKU", "Toko - CVU", "CV Uji", 12000);

	let invoice;
	beforeEach(() => {
		setActivePinia(createPinia());
		invoice = useInvoice();
	});

	const split = (items) => {
		invoice.loadPosOrder({ name: "SPO-UJI", items });
		return previewSaleSplit(invoice.invoiceItems.value, BRANCH, () => ({}));
	};

	it.each([
		["luar cabang dulu", [OUT, IN]],
		["cabang dulu", [IN, OUT]],
	])("satu grup CV (%s)", (_, items) => {
		expect(split(items).groups).toEqual([
			{ company: "CV Uji", abbr: "CVU", is_pkp: 0, amount: 50000 },
		]);
	});

	it("campuran PT + CV tetap dua grup", () => {
		const pt = orderRow("PAKU", "Toko - PTU", "PT Uji", 12000);
		expect(split([OUT, pt]).groups).toEqual([
			{ company: "PT Uji", abbr: "PTU", is_pkp: 1, amount: 12000 },
			{ company: "CV Uji", abbr: "CVU", is_pkp: 0, amount: 38000 },
		]);
	});

	it("satu baris terpecah ke gudang luar CV dan gudang cabang PT", () => {
		const result = split([
			orderRow("COR", "Toko - PTU", "PT Uji", 10000, { qty: 2 }),
			orderRow("COR", "Jauh - CVU", "CV Uji", 10000, { qty: 3 }),
		]);
		expect(result.groups).toEqual([
			{ company: "PT Uji", abbr: "PTU", is_pkp: 1, amount: 20000 },
			{ company: "CV Uji", abbr: "CVU", is_pkp: 0, amount: 30000 },
		]);
	});

	it("data ke server tidak memuat company dari chunk", () => {
		split([
			orderRow("COR", "Toko - PTU", "PT Uji", 10000),
			orderRow("COR", "Jauh - CVU", "CV Uji", 10000),
		]);
		const sent = invoice.formatItemsForSubmission(invoice.invoiceItems.value);
		expect(sent).toHaveLength(2);
		expect(sent.some((r) => "company" in r)).toBe(false);
	});
});
