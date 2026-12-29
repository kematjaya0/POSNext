import { describe, expect, it, vi } from "vitest";

vi.mock("frappe-ui", () => ({ call: vi.fn() }));

import { cartStockQty, hasWarehouseChoice, pickSessionWarehouse } from "../stockValidator";

describe("cartStockQty", () => {
	const cart = [
		{ item_code: "A", quantity: 2, conversion_factor: 1 },
		{ item_code: "A", quantity: 1, conversion_factor: 12 },
		{ item_code: "B", quantity: 5, conversion_factor: 1 },
	];

	it("sums the item's rows in stock UOM", () => {
		expect(cartStockQty(cart, "A")).toBe(14);
	});

	it("defaults a missing conversion factor to 1", () => {
		expect(cartStockQty([{ item_code: "A", quantity: 3 }], "A")).toBe(3);
	});

	it("is 0 for an item not in the cart or an empty cart", () => {
		expect(cartStockQty(cart, "Z")).toBe(0);
		expect(cartStockQty(undefined, "A")).toBe(0);
	});
});

describe("pickSessionWarehouse", () => {
	const rows = [
		{ warehouse: "UTAMA - PT", stock_qty: 2, tier: "native" },
		{ warehouse: "UTAMA - CV", stock_qty: 5, tier: "branch" },
		{ warehouse: "DKB - PT", stock_qty: 50, tier: "outside" },
	];

	it("keeps the native warehouse while it covers the qty", () => {
		expect(pickSessionWarehouse(rows, 2)).toBe("UTAMA - PT");
	});

	it("moves to the next branch warehouse that covers the qty", () => {
		expect(pickSessionWarehouse(rows, 3)).toBe("UTAMA - CV");
	});

	it("falls back to the branch warehouse with the most stock, never outside", () => {
		expect(pickSessionWarehouse(rows, 10)).toBe("UTAMA - CV");
	});

	it("returns null without branch rows", () => {
		expect(pickSessionWarehouse([], 1)).toBeNull();
		expect(pickSessionWarehouse([rows[2]], 1)).toBeNull();
	});
});

describe("hasWarehouseChoice", () => {
	it("is false for a single-warehouse session", () => {
		expect(hasWarehouseChoice({ stock_by_warehouse: { A: 3 }, outside_qty: 0 })).toBe(false);
		expect(hasWarehouseChoice({})).toBe(false);
	});

	it("is true for a multi-warehouse branch or stock elsewhere", () => {
		expect(hasWarehouseChoice({ stock_by_warehouse: { A: 0, B: 5 } })).toBe(true);
		expect(hasWarehouseChoice({ stock_by_warehouse: { A: 0 }, outside_qty: 8 })).toBe(true);
	});
});

import {
	isStockEmpty,
	orderOnlyItems,
	shortageReason,
	territoryQty,
} from "../stockValidator";

describe("territoryQty", () => {
	it("adds the other warehouses of the territory to the branch stock", () => {
		expect(territoryQty({ actual_qty: 3, outside_qty: 5 })).toBe(8);
	});

	it("reads stock_qty when actual_qty is missing, and 0 for nothing", () => {
		expect(territoryQty({ stock_qty: 4 })).toBe(4);
		expect(territoryQty({})).toBe(0);
		expect(territoryQty(null)).toBe(0);
	});
});

describe("orderOnlyItems", () => {
	const row = (over) => ({
		item_code: "CAT",
		item_name: "Cat Avian 5 kg",
		stock_uom: "Nos",
		uom: "Nos",
		conversion_factor: 1,
		quantity: 1,
		is_stock_item: 1,
		actual_qty: 10,
		outside_qty: 0,
		...over,
	});

	it("stock 10, asking 2: not short", () => {
		expect(orderOnlyItems([row({ quantity: 2 })])).toEqual([]);
	});

	it("branch 0 but 5 in other territory warehouses, asking 3: not short", () => {
		expect(orderOnlyItems([row({ actual_qty: 0, outside_qty: 5, quantity: 3 })])).toEqual([]);
	});

	it("nothing anywhere: short", () => {
		const short = orderOnlyItems([row({ actual_qty: 0, outside_qty: 0, quantity: 1 })]);
		expect(short).toHaveLength(1);
		expect(short[0]).toMatchObject({ item_code: "CAT", requested: 1, available: 0 });
	});

	it("3 in total, asking 10: short; lowered to 3: not short", () => {
		expect(orderOnlyItems([row({ actual_qty: 3, quantity: 10 })])[0]).toMatchObject({
			requested: 10,
			available: 3,
		});
		expect(orderOnlyItems([row({ actual_qty: 3, quantity: 3 })])).toEqual([]);
	});

	it("sums two lines of one item in different UOMs: 1 dus of 12 + 5 pcs vs 15 pcs", () => {
		const rows = [
			row({ uom: "Dus", conversion_factor: 12, quantity: 1, actual_qty: 15 }),
			row({ uom: "Nos", conversion_factor: 1, quantity: 5, actual_qty: 15 }),
		];
		expect(orderOnlyItems(rows)[0]).toMatchObject({ requested: 17, available: 15 });
	});

	it("mixed basket: only the short item is reported", () => {
		const rows = [
			row({ item_code: "A", item_name: "A", quantity: 1 }),
			row({ item_code: "B", item_name: "B", actual_qty: 0, quantity: 1 }),
		];
		expect(orderOnlyItems(rows).map((r) => r.item_code)).toEqual(["B"]);
	});

	it("non-stock, bundle, free item, batch and SPG rows never lock", () => {
		const base = { actual_qty: 0, quantity: 5 };
		expect(orderOnlyItems([row({ ...base, is_stock_item: 0 })])).toEqual([]);
		expect(orderOnlyItems([row({ ...base, is_bundle: true })])).toEqual([]);
		expect(orderOnlyItems([row({ ...base, is_free_item: 1 })])).toEqual([]);
		expect(orderOnlyItems([row({ ...base, has_batch_no: 1 })])).toEqual([]);
		expect(orderOnlyItems([row({ ...base, pos_order_row: 1 })])).toEqual([]);
		expect(orderOnlyItems([row({ ...base, allow_negative_stock: 1 })])).toEqual([]);
	});

	it("live stock wins over the row's snapshot (stock ran out after adding)", () => {
		const rows = [row({ actual_qty: 10, quantity: 2 })];
		expect(orderOnlyItems(rows, () => 1)).toHaveLength(1);
		expect(orderOnlyItems(rows, () => null)).toEqual([]);
	});

	it("an empty cart is never short", () => {
		expect(orderOnlyItems([])).toEqual([]);
		expect(orderOnlyItems(undefined)).toEqual([]);
	});
});

describe("shortageReason", () => {
	const one = { item_code: "A", item_name: "Cat A", requested: 5, available: 2, uom: "Kg" };

	it("names the item, both numbers and what to do next", () => {
		const text = shortageReason([one]);
		expect(text).toBe(
			"Stok Cat A hanya 2 Kg, diminta 5. Kurangi jumlahnya atau minta Kepala Toko membuat Sales Order."
		);
	});

	it("asks for the outside warehouse that would cover it", () => {
		const text = shortageReason([{ ...one, picks: [{ warehouse: "DKB - PT", qty: 8 }] }]);
		expect(text).toBe(
			"Stok Cat A di cabang ini 2 Kg, diminta 5. Pilih gudang DKB - PT (stok 8)."
		);
	});

	it("counts the other short items", () => {
		expect(shortageReason([one, one, one])).toContain("Ada 2 barang lain");
	});

	it("is empty when nothing is short", () => {
		expect(shortageReason([])).toBe("");
	});
});

describe("isStockEmpty", () => {
	const goods = { item_code: "A", is_stock_item: 1, actual_qty: 0, outside_qty: 0 };

	it("is true only for a stock item with nothing in the territory", () => {
		expect(isStockEmpty(goods, { qty: 0, outside: 0 })).toBe(true);
		expect(isStockEmpty(goods, { qty: 0, outside: 3 })).toBe(false);
		expect(isStockEmpty(goods, { qty: 2, outside: 0 })).toBe(false);
		expect(isStockEmpty(goods)).toBe(true);
	});

	it("trusts the stock store over a list figure the cart already reduced", () => {
		expect(isStockEmpty(goods, { qty: 4, outside: 0 })).toBe(false);
	});

	it("leaves services, templates and unknown stock open", () => {
		expect(isStockEmpty({ ...goods, is_stock_item: 0 })).toBe(false);
		expect(isStockEmpty({ ...goods, has_variants: 1 })).toBe(false);
		expect(isStockEmpty({ item_code: "A", is_stock_item: 1 })).toBe(false);
	});
});

describe("orderOnlyItems with stock entries", () => {
	const row = (over = {}) => ({
		item_code: "A",
		item_name: "Cat A",
		quantity: 4,
		stock_uom: "Kg",
		is_stock_item: 1,
		warehouse: "WH PT",
		...over,
	});
	const entry = () => ({
		qty: 2,
		byWarehouse: { "WH PT": 2 },
		outsideByWarehouse: { "DKB - PT": 9, "LAIN - PT": 1 },
	});

	it("counts an outside warehouse only when a line picked it", () => {
		const short = orderOnlyItems([row()], entry);
		expect(short[0]).toMatchObject({
			available: 2,
			requested: 4,
			picks: [{ warehouse: "DKB - PT", qty: 9 }],
		});
		expect(
			orderOnlyItems([row({ warehouse: "DKB - PT", warehouse_manual: 1 })], entry)
		).toEqual([]);
	});

	it("caps two lines of one item together", () => {
		const rows = [row({ quantity: 1, line_id: "a" }), row({ quantity: 2, line_id: "b" })];
		expect(orderOnlyItems(rows, entry)[0]).toMatchObject({ requested: 3, available: 2 });
	});

	it("takes a warehouse share the split marks short", () => {
		const split = new Map([["a|0", [{ warehouse: "WH PT", qty: 2, short: 0.5 }]]]);
		expect(orderOnlyItems([row({ quantity: 2, line_id: "a" })], entry, split)[0]).toMatchObject({
			requested: 2,
			available: 1.5,
		});
	});
});

describe("SPG short rows", () => {
	it("a plain pos_order_row is never validated, a pos_order_short row is", async () => {
		const { shouldValidateItemStock } = await import("../stockValidator");
		const base = { item_code: "A", is_stock_item: 1, actual_qty: 3, quantity: 10 };
		expect(shouldValidateItemStock({ ...base, pos_order_row: true })).toBe(false);
		expect(shouldValidateItemStock({ ...base, pos_order_row: true, pos_order_short: true })).toBe(true);
		const short = orderOnlyItems([{ ...base, pos_order_row: true, pos_order_short: true }]);
		expect(short).toHaveLength(1);
		expect(orderOnlyItems([{ ...base, pos_order_row: true }])).toEqual([]);
		expect(shortageReason(short)).toContain("minta Kepala Toko membuat Sales Order");
	});
});

describe("SPG short rows as loaded by the cashier (loadPosOrder)", () => {
	// loadPosOrder builds rows without is_stock_item / actual_qty / stock_qty
	const loaded = {
		item_code: "ITEM0830",
		item_name: "Semen",
		quantity: 1,
		conversion_factor: 1,
		stock_uom: "Sak",
		warehouse: "UTAMA - MJP",
		pos_order_row: true,
	};

	it("a short row counts even without stock fields, so the basket locks to a Sales Order", async () => {
		const { shouldValidateItemStock } = await import("../stockValidator");
		const row = { ...loaded, pos_order_short: true };
		expect(shouldValidateItemStock(row)).toBe(true);
		expect(orderOnlyItems([row], () => 0)).toEqual([
			{ item_code: "ITEM0830", item_name: "Semen", requested: 1, available: 0, uom: "Sak" },
		]);
		// stock store has no entry for the item: no stock known = 0
		expect(orderOnlyItems([row], () => null)).toHaveLength(1);
	});

	it("stock arrived before payment: the short row no longer locks", () => {
		expect(orderOnlyItems([{ ...loaded, pos_order_short: true }], () => 5)).toEqual([]);
	});

	it("a row holding its stock (not short) never counts", async () => {
		const { shouldValidateItemStock } = await import("../stockValidator");
		expect(shouldValidateItemStock(loaded)).toBe(false);
		expect(orderOnlyItems([loaded], () => 0)).toEqual([]);
	});
});
