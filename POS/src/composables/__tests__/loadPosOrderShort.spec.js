import { describe, it, expect, beforeEach, vi } from "vitest";
import { setActivePinia, createPinia } from "pinia";

vi.mock("frappe-ui", () => ({ createResource: () => ({ fetch: vi.fn(), submit: vi.fn() }) }));
vi.mock("@/utils/offline", () => ({ isOffline: () => false, getCachedItem: vi.fn() }));
vi.mock("@/utils/offline/uuid", () => ({ generateUUID: () => "uuid" }));
vi.mock("@/utils/offline/db", () => ({ db: {} }));
globalThis.__ = (s, args = []) => String(s).replace(/\{(\d+)\}/g, (_, i) => args[i]);

import { useInvoice } from "@/composables/useInvoice";
import { orderOnlyItems } from "@/utils/stockValidator";
import { previewSaleSplit, expectedAllocation, saleRowKey } from "@/utils/saleSplit";

// Branch with two PT warehouses; UTAMA is the session (and order) warehouse.
const SCOPE = {
	native: "UTAMA - MJP",
	company: "PT MJP",
	companyByWarehouse: {
		"UTAMA - MJP": { company: "PT MJP", abbr: "MJP" },
		"GUDANG 2 - MJP": { company: "PT MJP", abbr: "MJP" },
	},
};

// Rows exactly as the order API returns them: no is_stock_item / actual_qty.
const short = (extra = {}) => ({
	item_code: "ITEM0830", qty: 1, uom: "Nos", warehouse: "UTAMA - MJP",
	price_list_rate: 100, rate: 100, kurang_stok: 1, ...extra,
});
const locked = (extra = {}) => ({
	item_code: "ITEM1", qty: 2, uom: "Nos", warehouse: "GUDANG 2 - MJP",
	price_list_rate: 50, rate: 50, kurang_stok: 0, ...extra,
});
const order = (...items) => ({ name: "SPO-1", items });

describe("loadPosOrder: baris kurang stok", () => {
	let invoice;
	beforeEach(() => {
		setActivePinia(createPinia());
		invoice = useInvoice();
	});

	const stock = (map) => (code) => map[code] || {};
	const territory = (map) => (code) => (code in map ? map[code] : null);

	it("gudang pesanan kosong, gudang lain cukup: Sales Invoice dari gudang yang ada stoknya", () => {
		invoice.loadPosOrder(order(short()));
		const rows = invoice.invoiceItems.value;
		expect(orderOnlyItems(rows, territory({ ITEM0830: 3 }))).toEqual([]);
		const split = previewSaleSplit(rows, SCOPE, stock({ ITEM0830: { "UTAMA - MJP": 0, "GUDANG 2 - MJP": 3 } }));
		expect(split.rows.get(saleRowKey(rows[0])).map((c) => [c.warehouse, c.qty])).toEqual([
			["GUDANG 2 - MJP", 1],
		]);
		expect(expectedAllocation(rows, split)).toEqual([["ITEM0830", "GUDANG 2 - MJP", 1]]);
		const sent = invoice.formatItemsForSubmission(rows);
		expect(sent).toHaveLength(1);
		expect(sent[0].pos_order_short).toBe(1);
	});

	it("stok seluruh wilayah tidak cukup: terkunci Sales Order", () => {
		invoice.loadPosOrder(order(short({ qty: 4 })));
		const found = orderOnlyItems(invoice.invoiceItems.value, territory({ ITEM0830: 3 }));
		expect(found.map((r) => [r.item_code, r.requested, r.available])).toEqual([["ITEM0830", 4, 3]]);
	});

	it("diproses sebagai Sales Order: pesanan tidak mengikat gudang dan tidak menolak", () => {
		invoice.loadPosOrder(order(short({ qty: 4 })));
		const rows = invoice.invoiceItems.value;
		expect(rows[0].pos_order_chunks).toBeUndefined();
		const split = previewSaleSplit(
			rows, SCOPE, stock({ ITEM0830: { "UTAMA - MJP": 0, "GUDANG 2 - MJP": 0 } }),
			{ orderMode: true }
		);
		const chunks = split.rows.get(saleRowKey(rows[0]));
		expect(chunks.reduce((s, c) => s + c.qty, 0)).toBe(4);
	});

	it("baris pesanan biasa tetap memakai gudang kunci pesanan", () => {
		invoice.loadPosOrder(order(locked({ qty: 1 }), locked({ qty: 1, warehouse: "UTAMA - MJP" })));
		const rows = invoice.invoiceItems.value;
		expect(rows[0].pos_order_chunks).toHaveLength(2);
		const split = previewSaleSplit(rows, SCOPE, stock({ ITEM1: { "UTAMA - MJP": 9, "GUDANG 2 - MJP": 0 } }));
		expect(split.rows.get(saleRowKey(rows[0])).map((c) => c.warehouse)).toEqual([
			"GUDANG 2 - MJP", "UTAMA - MJP",
		]);
		const sent = invoice.formatItemsForSubmission(rows);
		expect(sent.map((r) => r.warehouse)).toEqual(["GUDANG 2 - MJP", "UTAMA - MJP"]);
		expect(sent.some((r) => r.pos_order_short)).toBe(false);
	});

	it("campuran: baris kurang dialokasikan ulang, baris biasa tetap", () => {
		invoice.loadPosOrder(order(locked(), short()));
		const rows = invoice.invoiceItems.value;
		expect(orderOnlyItems(rows, territory({ ITEM0830: 3, ITEM1: 0 }))).toEqual([]);
		const split = previewSaleSplit(
			rows, SCOPE,
			stock({
				ITEM0830: { "UTAMA - MJP": 0, "GUDANG 2 - MJP": 3 },
				ITEM1: { "UTAMA - MJP": 9, "GUDANG 2 - MJP": 0 },
			})
		);
		expect(split.rows.get(saleRowKey(rows[0])).map((c) => c.warehouse)).toEqual(["GUDANG 2 - MJP"]);
		expect(split.rows.get(saleRowKey(rows[1])).map((c) => c.warehouse)).toEqual(["GUDANG 2 - MJP"]);
		const sent = invoice.formatItemsForSubmission(rows);
		expect(sent.map((r) => [r.item_code, !!r.pos_order_short])).toEqual([
			["ITEM1", false], ["ITEM0830", true],
		]);
	});
});
