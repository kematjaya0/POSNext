import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("frappe-ui", () => ({ call: vi.fn() }));

import { call } from "frappe-ui";
import { cartStockQty, getItemStock, hasWarehouseChoice, pickSessionWarehouse } from "../stockValidator";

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

import { orderOnlyItems, orderOnlyReason, territoryQty } from "../stockValidator";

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

describe("orderOnlyReason", () => {
	it("reads out the numbers for the customer", () => {
		const text = orderOnlyReason([
			{ item_name: "Cat Avian 5 kg", available: 3, requested: 10, uom: "Nos" },
		]);
		expect(text).toContain("Cat Avian 5 kg");
		expect(text).toContain("3 Nos");
		expect(text).toContain("10 Nos");
		expect(text).toContain("hanya bisa jadi Pesanan");
	});

	it("mentions how many more items are short", () => {
		const one = { item_name: "A", available: 0, requested: 1, uom: "" };
		expect(orderOnlyReason([one, one, one])).toContain("2 barang lain");
	});

	it("is empty when nothing is short", () => {
		expect(orderOnlyReason([])).toBe("");
	});
});

describe("SPG short rows", () => {
	it("a plain pos_order_row is never validated, a pos_order_short row is", async () => {
		const { shouldValidateItemStock, spgShortReason } = await import("../stockValidator");
		const base = { item_code: "A", is_stock_item: 1, actual_qty: 3, quantity: 10 };
		expect(shouldValidateItemStock({ ...base, pos_order_row: true })).toBe(false);
		expect(shouldValidateItemStock({ ...base, pos_order_row: true, pos_order_short: true })).toBe(true);
		const short = orderOnlyItems([{ ...base, pos_order_row: true, pos_order_short: true }]);
		expect(short).toHaveLength(1);
		expect(orderOnlyItems([{ ...base, pos_order_row: true }])).toEqual([]);
		expect(spgShortReason(short)).toContain("akan diproses sebagai Sales Order di kasir");
		expect(spgShortReason([])).toBe("");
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

describe("getItemStock", () => {
	const options = { uom: "Dus", posProfile: "Kasir Lontar" };
	beforeEach(() => {
		call.mockReset();
	});

	it("reads another branch's stock from the session warehouse list", async () => {
		call.mockResolvedValue([
			{ warehouse: "LONTAR - PBJ", stock_qty: 0, tier: "native" },
			{ warehouse: "UTAMA - PBJ", stock_qty: 47, tier: "outside" },
		]);
		expect(await getItemStock("A", "UTAMA - PBJ", options)).toBe(47);
		expect(call).toHaveBeenCalledWith("pos_next.api.items.get_item_warehouse_stock", {
			item_code: "A",
			uom: "Dus",
			pos_profile: "Kasir Lontar",
		});
	});

	it("is 0 for an empty warehouse or one outside the session", async () => {
		call.mockResolvedValue([{ warehouse: "UTAMA - PBJ", stock_qty: 0 }]);
		expect(await getItemStock("A", "UTAMA - PBJ", options)).toBe(0);
		expect(await getItemStock("A", "JEMBER - PBJ", options)).toBe(0);
	});

	it("throws instead of reporting zero stock when the check fails", async () => {
		call.mockRejectedValue(new Error("offline"));
		await expect(getItemStock("A", "UTAMA - PBJ", options)).rejects.toThrow("offline");
	});
});
