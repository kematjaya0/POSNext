import { describe, expect, it, vi } from "vitest";

vi.mock("frappe-ui", () => ({ call: vi.fn() }));

import { ktNotes, ktRouteOf, saveRoute } from "@/utils/ktPesanan";
import { classifyCart, shortageLine } from "@/utils/stockValidator";

globalThis.__ = (s) => s;

const row = (item_code, quantity, extra = {}) => ({
	item_code,
	item_name: `Cat ${item_code}`,
	quantity,
	uom: "Pcs",
	stock_uom: "Pcs",
	conversion_factor: 1,
	is_stock_item: 1,
	...extra,
});
const stockOf = (map) => (code) => map[code] || null;
const stock = (byWarehouse, outsideByWarehouse = {}) => ({
	qty: Object.values(byWarehouse).reduce((a, b) => a + b, 0),
	byWarehouse,
	outsideByWarehouse,
});
const codes = (list) => list.map((entry) => entry.item_code);
const dus = (quantity) => row("A", quantity, { uom: "Dus", conversion_factor: 12 });

describe("classifyCart", () => {
	it("splits ready from short over the whole territory", () => {
		const result = classifyCart(
			[row("A", 5), row("B", 5)],
			stockOf({ A: stock({ PT: 1, CV: 1 }, { LUAR: 3 }), B: stock({ PT: 2 }) })
		);
		expect(codes(result.ready)).toEqual(["A"]);
		expect(codes(result.kurang)).toEqual(["B"]);
		expect(ktRouteOf(result)).toBe("campuran");
	});

	it("a negative warehouse does not eat the stock of another, as on the server", () => {
		const result = classifyCart([row("A", 5)], stockOf({ A: stock({ PT: -4, CV: 5 }) }));
		expect(codes(result.ready)).toEqual(["A"]);
	});

	it("whole units count per warehouse, fractions do not add up", () => {
		const two = stockOf({ A: stock({ PT: 18, CV: 18 }) });
		expect(codes(classifyCart([dus(3)], two, new Set(["Dus"])).kurang)).toEqual(["A"]);
		expect(codes(classifyCart([dus(2)], two, new Set(["Dus"])).ready)).toEqual(["A"]);
		expect(codes(classifyCart([dus(3)], two).ready)).toEqual(["A"]);
	});

	it("non-stock, bundle and free rows belong to neither group", () => {
		const neutral = [
			row("J", 1, { is_stock_item: 0 }),
			row("K", 1, { is_bundle: true }),
			row("F", 1, { is_free_item: 1 }),
		];
		const result = classifyCart(neutral, stockOf({}));
		expect(result).toEqual({ ready: [], kurang: [] });
		expect(ktRouteOf(result)).toBe("pesanan");
		expect(ktNotes(result)).toEqual([]);
	});

	it("a reopened order row is judged by the server's stock flag", () => {
		const reopened = row("A", 5, { is_stock_item: undefined, order_stock_item: 1 });
		expect(codes(classifyCart([reopened], stockOf({ A: stock({ PT: 1 }) })).kurang)).toEqual(["A"]);
	});
});

describe("texts", () => {
	it("all short: one reason with the numbers and what follows", () => {
		const result = classifyCart([row("A", 5)], stockOf({ A: stock({ PT: 2 }) }));
		expect(ktRouteOf(result)).toBe("so");
		expect(ktNotes(result)).toHaveLength(1);
		expect(ktNotes(result)[0]).toContain("Cat A (stok 2 Pcs, diminta 5)");
		expect(ktNotes(result)[0]).toContain("Sales Order");
	});

	it("mixed: names both groups and says to save them separately", () => {
		const result = classifyCart(
			[row("A", 1), row("B", 5)],
			stockOf({ A: stock({ PT: 2 }), B: stock({ PT: 2 }) })
		);
		const text = ktNotes(result).join(" ");
		expect(text).toContain("belum bisa disimpan");
		expect(text).toContain("sebagai pesanan: Cat A.");
		expect(text).toContain("sebagai Sales Order: Cat B (stok 2 Pcs, diminta 5).");
	});

	it("a short line read by the Kepala Toko never says to ask the Kepala Toko", () => {
		const short = { item_name: "Cat A", available: 2, requested: 5, uom: "Pcs" };
		expect(shortageLine(short)).toContain("minta Kepala Toko");
		expect(shortageLine({ ...short, kt: true })).toBe(
			"Stok Cat A hanya 2 Pcs, diminta 5. Kurangi jumlahnya."
		);
	});
});

describe("saveRoute", () => {
	const pesanan = { customer: null, dikirim: 0 };
	const so = { customer: "Andi", delivery_date: "2027-01-02" };

	it.each([
		["SPG", false, "pesanan", pesanan, "pesanan"],
		["KT pesanan", true, "pesanan", pesanan, "pesanan"],
		["KT Sales Order", true, "so", so, "so"],
		["KT campuran", true, "campuran", pesanan, "campuran"],
		["stok habis setelah diisi sebagai pesanan", true, "so", pesanan, "berubah"],
		["stok datang setelah diisi sebagai SO", true, "pesanan", so, "berubah"],
	])("%s", (name, kepalaToko, route, delivery, expected) => {
		expect(saveRoute({ kepalaToko, route, delivery })).toBe(expected);
	});
});
