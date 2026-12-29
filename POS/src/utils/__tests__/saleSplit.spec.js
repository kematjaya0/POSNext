import { describe, expect, it } from "vitest";

import {
	allocateQty,
	expectedAllocation,
	mixedTransferCashPriority,
	needsOrderAllocation,
	previewSaleSplit,
	previewWarehousePick,
	saleRowKey,
	splitSubmissionItems,
	takenByWarehouse,
	transferByCompany,
} from "../saleSplit";

const scope = {
	native: "UTAMA - MJP",
	company: "MJP PT",
	companyByWarehouse: {
		"UTAMA - MJP": { company: "MJP PT", abbr: "MJP" },
		"UTAMA - BISC": { company: "BISC CV", abbr: "BISC" },
	},
};

const stock = {
	A: { "UTAMA - MJP": 20, "UTAMA - BISC": 10 },
	B: { "UTAMA - MJP": 0, "UTAMA - BISC": 5 },
};
const stockOf = (code) => stock[code] || {};

const row = (overrides) => ({
	item_code: "A",
	uom: "PCS",
	quantity: 1,
	conversion_factor: 1,
	warehouse: "UTAMA - MJP",
	amount: 100,
	...overrides,
});

describe("allocateQty", () => {
	it("fills the first warehouse before spilling", () => {
		const remaining = { W1: 3, W2: 10 };
		expect(allocateQty(5, 1, ["W1", "W2"], remaining)).toEqual([
			{ warehouse: "W1", qty: 3 },
			{ warehouse: "W2", qty: 2 },
		]);
		expect(remaining).toEqual({ W1: 0, W2: 8 });
	});

	it("books a shortfall on the warehouse it is given", () => {
		expect(allocateQty(5, 1, ["W1", "W2"], { W1: 1, W2: 1 }, "W2")).toEqual([
			{ warehouse: "W1", qty: 1 },
			{ warehouse: "W2", qty: 4 },
		]);
		expect(allocateQty(5, 1, ["W1", "W2"], { W1: 1, W2: 1 }, "W3")).toEqual([
			{ warehouse: "W1", qty: 1 },
			{ warehouse: "W2", qty: 1 },
			{ warehouse: "W3", qty: 3 },
		]);
	});

	it("leaves a shortfall on the first warehouse", () => {
		expect(allocateQty(5, 1, ["W1", "W2"], { W1: 1, W2: 1 })).toEqual([
			{ warehouse: "W1", qty: 4 },
			{ warehouse: "W2", qty: 1 },
		]);
	});

	it("draws stock in stock UOM", () => {
		expect(allocateQty(2, 12, ["W1", "W2"], { W1: 12, W2: 24 })).toEqual([
			{ warehouse: "W1", qty: 1 },
			{ warehouse: "W2", qty: 1 },
		]);
	});
});

describe("previewSaleSplit", () => {
	it("keeps a basket the session warehouse covers on one invoice", () => {
		const split = previewSaleSplit([row({ quantity: 5 })], scope, stockOf);
		expect(split.groups.map((g) => g.company)).toEqual(["MJP PT"]);
	});

	it("spills a row over the branch and splits the sale per company", () => {
		const cart = [row({ quantity: 25, amount: 2500 })];
		const split = previewSaleSplit(cart, scope, stockOf);
		expect(split.rows.get(saleRowKey(cart[0])).map((c) => [c.abbr, c.qty])).toEqual([
			["MJP", 20],
			["BISC", 5],
		]);
		expect(split.groups).toEqual([
			{ company: "MJP PT", abbr: "MJP", amount: 2000 },
			{ company: "BISC CV", abbr: "BISC", amount: 500 },
		]);
	});

	it("draws a hand-picked branch warehouse first and spills the rest", () => {
		// One cart row per item: 2 added from the store, 15 picked from BISC
		const cart = [row({ quantity: 17, warehouse: "UTAMA - BISC", warehouse_manual: true })];
		const split = previewSaleSplit(cart, scope, stockOf);
		expect(split.rows.get(saleRowKey(cart[0])).map((c) => [c.abbr, c.qty])).toEqual([
			["BISC", 10],
			["MJP", 7],
		]);
	});

	it("spills a hand-picked warehouse that has run out", () => {
		const cart = [row({ item_code: "B", quantity: 2, warehouse_manual: true })];
		const split = previewSaleSplit(cart, scope, stockOf);
		expect(split.groups.map((g) => g.abbr)).toEqual(["BISC"]);
	});

	it("draws the store first when store_stock_first is on", () => {
		const cart = [row({ quantity: 17, warehouse: "UTAMA - BISC", warehouse_manual: true })];
		const split = previewSaleSplit(cart, scope, stockOf, { storeStockFirst: true });
		expect(split.rows.get(saleRowKey(cart[0])).map((c) => [c.abbr, c.qty])).toEqual([
			["MJP", 17],
		]);
	});

	it("never moves a row from an SPG order", () => {
		const cart = [row({ item_code: "B", quantity: 2, pos_order_row: "R1" })];
		const split = previewSaleSplit(cart, scope, stockOf);
		expect(split.groups.map((g) => g.abbr)).toEqual(["MJP"]);
	});

	it("bills a tinted row at its own price - HPP tinta is a cost", () => {
		const cart = [row({ item_code: "B", quantity: 2, tinting: { job: "J1", hpp_tinta: 30 } })];
		const split = previewSaleSplit(cart, scope, stockOf);
		expect(split.groups).toEqual([{ company: "BISC CV", abbr: "BISC", amount: 100 }]);
		expect(split.company).toBe("MJP PT");
	});

	it("rows of the same item share one stock balance", () => {
		const cart = [row({ quantity: 15 }), row({ quantity: 10, uom: "PCS2" })];
		const split = previewSaleSplit(cart, scope, stockOf);
		expect(split.rows.get(saleRowKey(cart[1])).map((c) => [c.abbr, c.qty])).toEqual([
			["MJP", 5],
			["BISC", 5],
		]);
	});

	it("is empty when the branch has a single warehouse", () => {
		const single = {
			...scope,
			companyByWarehouse: { "UTAMA - MJP": scope.companyByWarehouse["UTAMA - MJP"] },
		};
		expect(previewSaleSplit([row()], single, stockOf).groups).toEqual([]);
	});
});

describe("previewSaleSplit for a Sales Order (orderMode)", () => {
	// B: MJP 0, BISC 5. A shortfall goes to the item's order company, not the session warehouse.
	const orderOf = (companies) => (code) => companies[code] || null;

	it("books a shortfall on the order company", () => {
		const cart = [row({ item_code: "B", quantity: 8, amount: 800 })];
		const split = previewSaleSplit(cart, scope, stockOf, {
			orderMode: true,
			orderCompanyOf: orderOf({ B: "BISC CV" }),
		});
		expect(split.rows.get(saleRowKey(cart[0])).map((c) => [c.abbr, c.qty])).toEqual([["BISC", 8]]);
		expect(split.groups.map((g) => [g.abbr, g.amount])).toEqual([["BISC", 800]]);
	});

	it("splits an order whose shortfall belongs to another company", () => {
		const cart = [row({ quantity: 40, amount: 4000 })];
		const split = previewSaleSplit(cart, scope, stockOf, {
			orderMode: true,
			orderCompanyOf: orderOf({ A: "BISC CV" }),
		});
		expect(split.rows.get(saleRowKey(cart[0])).map((c) => [c.abbr, c.qty])).toEqual([
			["MJP", 20],
			["BISC", 20],
		]);
	});

	it("falls back to the session company without an order company", () => {
		const cart = [row({ item_code: "B", quantity: 8, amount: 800 })];
		const split = previewSaleSplit(cart, scope, stockOf, { orderMode: true });
		expect(split.rows.get(saleRowKey(cart[0])).map((c) => [c.abbr, c.qty])).toEqual([
			["MJP", 3],
			["BISC", 5],
		]);
	});

	it("a sale keeps the shortfall on the session warehouse", () => {
		const cart = [row({ item_code: "B", quantity: 8, amount: 800 })];
		const split = previewSaleSplit(cart, scope, stockOf, {
			orderCompanyOf: orderOf({ B: "BISC CV" }),
		});
		expect(split.rows.get(saleRowKey(cart[0])).map((c) => [c.abbr, c.qty])).toEqual([
			["MJP", 3],
			["BISC", 5],
		]);
	});

	it("previews an order of a one-warehouse branch whose item belongs to another company", () => {
		const single = {
			native: "UTAMA - MJP",
			company: "MJP PT",
			companyByWarehouse: { "UTAMA - MJP": { company: "MJP PT", abbr: "MJP" } },
		};
		const cart = [row({ item_code: "B", quantity: 2, amount: 200 })];
		const options = { orderMode: true, orderCompanyOf: orderOf({ B: "BISC CV" }) };
		expect(needsOrderAllocation(cart, single, options.orderCompanyOf)).toBe(true);
		expect(needsOrderAllocation(cart, single, orderOf({ B: "MJP PT" }))).toBe(false);
		const split = previewSaleSplit(cart, single, stockOf, options);
		expect(split.groups.map((g) => g.company)).toEqual(["BISC CV"]);
		// No warehouse of that company in the branch: nothing to check on submit
		expect(expectedAllocation(cart, split)).toBeNull();
	});

	it("sends the order split for the server to check", () => {
		const cart = [row({ quantity: 40, amount: 4000 })];
		const split = previewSaleSplit(cart, scope, stockOf, {
			orderMode: true,
			orderCompanyOf: orderOf({ A: "BISC CV" }),
		});
		expect(expectedAllocation(cart, split)).toEqual([
			["A", "UTAMA - MJP", 20],
			["A", "UTAMA - BISC", 20],
		]);
	});
});

describe("splitSubmissionItems", () => {
	it("splits submission rows per company with add ons on the base's company", () => {
		const cart = [row({ quantity: 25, amount: 2500 })];
		const split = previewSaleSplit(cart, scope, stockOf);
		const items = [
			{
				item_code: "A",
				uom: "PCS",
				qty: 25,
				rate: 100,
				discount_amount: 50,
				custom_addon_key: "k1",
			},
			{ item_code: "INK", qty: 1, rate: 30, custom_addon_parent_key: "k1" },
		];
		const groups = splitSubmissionItems(items, split);
		expect(
			groups.map((g) => [
				g.abbr,
				g.items.map((i) => [i.item_code, i.qty, i.discount_amount]),
			])
		).toEqual([
			[
				"MJP",
				[
					["A", 20, 40],
					["INK", 1, undefined],
				],
			],
			["BISC", [["A", 5, 10]]],
		]);
	});
});

describe("lines of one item with their own warehouse", () => {
	const lines = () => [
		row({ quantity: 8 }),
		row({ quantity: 5, warehouse: "UTAMA - BISC", warehouse_manual: true }),
	];
	const stockA = () => ({ "UTAMA - MJP": 6, "UTAMA - BISC": 6 });
	const chunks = (rows, storeStockFirst) => {
		const split = previewSaleSplit(rows, scope, stockA, { storeStockFirst });
		return rows.map((r) =>
			split.rows.get(saleRowKey({ ...r, line_id: r.line_id })).map((c) => [c.warehouse, c.qty])
		);
	};
	const withIds = () => lines().map((r, i) => ({ ...r, line_id: `L${i}` }));

	it("draws an honoured pick before the lines above it", () => {
		expect(chunks(withIds(), false)).toEqual([
			[
				["UTAMA - MJP", 7],
				["UTAMA - BISC", 1],
			],
			[["UTAMA - BISC", 5]],
		]);
	});

	it("keeps cart order when the store must run out first", () => {
		expect(chunks(withIds(), true)).toEqual([
			[
				["UTAMA - MJP", 6],
				["UTAMA - BISC", 2],
			],
			[
				["UTAMA - MJP", 1],
				["UTAMA - BISC", 4],
			],
		]);
	});

	it("draws an outside pick first even with store_stock_first on, results in cart order", () => {
		const rows = [
			row({ line_id: "L0", item_code: "B", quantity: 2 }),
			row({
				line_id: "L1",
				item_code: "B",
				quantity: 9,
				warehouse: "LUAR - MJP",
				warehouse_manual: true,
			}),
		];
		const split = previewSaleSplit(rows, scope, () => ({ "LUAR - MJP": 3, "UTAMA - BISC": 5 }), {
			storeStockFirst: true,
		});
		expect([...split.rows.keys()]).toEqual(["L0|0", "L1|0"]);
		expect(split.rows.get("L1|0").map((c) => [c.warehouse, c.qty])).toEqual([
			["LUAR - MJP", 3],
			["UTAMA - BISC", 5],
			["UTAMA - MJP", 1],
		]);
		expect(split.rows.get("L0|0").map((c) => [c.warehouse, c.qty])).toEqual([["UTAMA - MJP", 2]]);
	});
});

describe("takenByWarehouse", () => {
	const rows = [
		row({ line_id: "L0", quantity: 2, conversion_factor: 10, uom: "Dus" }),
		row({ line_id: "L1", quantity: 5, warehouse: "UTAMA - BISC" }),
		row({ line_id: "L2", item_code: "B", quantity: 9 }),
	];
	const split = new Map([
		["L0|0", [{ warehouse: "UTAMA - MJP", qty: 1 }, { warehouse: "UTAMA - BISC", qty: 1 }]],
	]);

	it("adds up what the item's lines draw, in the dialog UOM", () => {
		expect(takenByWarehouse(rows, split, "A", 5)).toEqual({
			"UTAMA - MJP": 2,
			"UTAMA - BISC": 3,
		});
	});

	it("leaves out the line being edited", () => {
		expect(takenByWarehouse(rows, split, "A", 1, "L0")).toEqual({ "UTAMA - BISC": 5 });
	});
});

describe("server allocation and SPG order lines", () => {
	it("shows the server's allocation instead of the local one", () => {
		const cart = [row({ quantity: 3 })];
		const allocation = [
			[
				{ warehouse: "UTAMA - BISC", qty: 1 },
				{ warehouse: "UTAMA - MJP", qty: 2 },
			],
		];
		const split = previewSaleSplit(cart, scope, stockOf, { allocation });
		expect(split.rows.get(saleRowKey(cart[0])).map((c) => [c.abbr, c.qty])).toEqual([
			["BISC", 1],
			["MJP", 2],
		]);
		expect(expectedAllocation(cart, split)).toEqual([
			["A", "UTAMA - BISC", 1],
			["A", "UTAMA - MJP", 2],
		]);
	});

	it("keeps an SPG order line's locked split and bills each part on its own", () => {
		const chunks = [
			{ warehouse: "UTAMA - MJP", qty: 2 },
			{ warehouse: "UTAMA - BISC", qty: 1 },
		];
		const cart = [row({ quantity: 3, pos_order_row: true, pos_order_chunks: chunks })];
		const split = previewSaleSplit(cart, scope, stockOf);
		expect(split.rows.get(saleRowKey(cart[0])).map((c) => [c.abbr, c.qty])).toEqual([
			["MJP", 2],
			["BISC", 1],
		]);
		const items = [
			{ item_code: "A", uom: "PCS", qty: 2, warehouse: "UTAMA - MJP" },
			{ item_code: "A", uom: "PCS", qty: 1, warehouse: "UTAMA - BISC" },
		];
		expect(
			splitSubmissionItems(items, split).map((g) => [g.abbr, g.items.map((i) => i.qty)])
		).toEqual([
			["MJP", [2]],
			["BISC", [1]],
		]);
	});

	it("takes a warehouse picked outside the branch first, whatever store_stock_first says", () => {
		const cart = [
			row({ item_code: "B", quantity: 7, warehouse: "LUAR - MJP", warehouse_manual: true }),
		];
		const split = previewSaleSplit(cart, scope, stockOf, { storeStockFirst: true });
		expect(split.rows.get(saleRowKey(cart[0])).map((c) => [c.warehouse, c.qty])).toEqual([
			["LUAR - MJP", 7],
		]);
	});

	it("covers what the outside pick lacks from the branch, a shortage stays on the branch", () => {
		const cart = (quantity) => [
			row({ item_code: "B", quantity, warehouse: "LUAR - MJP", warehouse_manual: true }),
		];
		const withOutside = (code) => ({ ...stockOf(code), "LUAR - MJP": 3 });
		const chunks = (quantity) => {
			const rows = cart(quantity);
			return previewSaleSplit(rows, scope, withOutside)
				.rows.get(saleRowKey(rows[0]))
				.map((c) => [c.warehouse, c.qty]);
		};
		expect(chunks(7)).toEqual([
			["LUAR - MJP", 3],
			["UTAMA - BISC", 4],
		]);
		expect(chunks(10)).toEqual([
			["LUAR - MJP", 3],
			["UTAMA - BISC", 5],
			["UTAMA - MJP", 2],
		]);
	});

	it("splits a one-warehouse branch when the cashier picked a warehouse outside it", () => {
		const single = {
			...scope,
			companyByWarehouse: { "UTAMA - MJP": scope.companyByWarehouse["UTAMA - MJP"] },
		};
		const cart = [row({ quantity: 25, warehouse: "LUAR - MJP", warehouse_manual: true })];
		const split = previewSaleSplit(cart, single, stockOf, { storeStockFirst: true });
		expect(split.rows.get(saleRowKey(cart[0])).map((c) => [c.warehouse, c.qty])).toEqual([
			["LUAR - MJP", 25],
		]);
	});

	it("sends no allocation when the session sells from one warehouse", () => {
		const single = {
			...scope,
			companyByWarehouse: { "UTAMA - MJP": scope.companyByWarehouse["UTAMA - MJP"] },
		};
		expect(expectedAllocation([row()], previewSaleSplit([row()], single, stockOf))).toBeNull();
	});
});

describe("previewWarehousePick", () => {
	const warehouses = [
		{ warehouse: "TOKO", tier: "native", stock_qty: 2 },
		{ warehouse: "GUDANG", tier: "branch", stock_qty: 10 },
		{ warehouse: "LUAR", tier: "outside", stock_qty: 5 },
	];

	it("takes the store stock first and the rest from the picked warehouse", () => {
		const pick = previewWarehousePick(warehouses, 3, {
			selected: "GUDANG",
			manual: true,
			storeStockFirst: true,
		});
		expect(pick).toEqual({
			chunks: [
				{ warehouse: "TOKO", qty: 2 },
				{ warehouse: "GUDANG", qty: 1 },
			],
			shortfall: 0,
		});
	});

	it("draws the hand-picked warehouse first when store_stock_first is off", () => {
		const pick = previewWarehousePick(warehouses, 3, { selected: "GUDANG", manual: true });
		expect(pick.chunks).toEqual([{ warehouse: "GUDANG", qty: 3 }]);
	});

	it("reaches a warehouse outside the branch only when picked", () => {
		expect(previewWarehousePick(warehouses, 14).shortfall).toBe(2);
		const pick = previewWarehousePick(warehouses, 14, {
			selected: "LUAR",
			manual: true,
			storeStockFirst: true,
		});
		expect(pick.chunks).toEqual([
			{ warehouse: "LUAR", qty: 5 },
			{ warehouse: "TOKO", qty: 2 },
			{ warehouse: "GUDANG", qty: 7 },
		]);
		expect(pick.shortfall).toBe(0);
	});

	it("takes whole units per warehouse for a UOM that cannot be split", () => {
		const boxes = [
			{ warehouse: "TOKO", tier: "native", stock_qty: 1.5, whole_uom: 1 },
			{ warehouse: "GUDANG", tier: "branch", stock_qty: 2.5, whole_uom: 1 },
		];
		expect(previewWarehousePick(boxes, 4)).toEqual({
			chunks: [
				{ warehouse: "TOKO", qty: 1 },
				{ warehouse: "GUDANG", qty: 2 },
			],
			shortfall: 1,
		});
		const kilos = boxes.map((row) => ({ ...row, whole_uom: 0 }));
		expect(previewWarehousePick(kilos, 4).shortfall).toBe(0);
	});
});

describe("transferByCompany", () => {
	const groups = [
		{ company: "MJP PT", amount: 800000 },
		{ company: "BISC CV", amount: 450000 },
	];

	it("sends each company its own invoice total to its own account", () => {
		expect(transferByCompany(groups, { "Transfer BCA": 1250000 }, 1250000)).toEqual([
			{ company: "MJP PT", mode: "Transfer BCA", amount: 800000 },
			{ company: "BISC CV", mode: "Transfer BCA", amount: 450000 },
		]);
	});

	it("splits a basket over two banks in the basket's proportions, rest to the session company", () => {
		const rows = transferByCompany(groups, { A: 750000, B: 500000 }, 1250000);
		expect(rows.filter((r) => r.company === "BISC CV")).toEqual([
			{ company: "BISC CV", mode: "A", amount: 270000 },
			{ company: "BISC CV", mode: "B", amount: 180000 },
		]);
		expect(rows.filter((r) => r.company === "MJP PT").map((r) => r.amount)).toEqual([480000, 320000]);
	});

	it("shares cash and transfer proportionally across both invoices", () => {
		const rows = transferByCompany(
			[{ company: "PT", amount: 30000 }, { company: "CV", amount: 20000 }],
			{ Tunai: 25000, "Transfer BCA": 25000 },
			50000
		);
		expect(rows.filter(({ mode }) => mode === "Transfer BCA")).toEqual([
			{ company: "PT", mode: "Transfer BCA", amount: 15000 },
			{ company: "CV", mode: "Transfer BCA", amount: 10000 },
		]);
	});

	it.each([
		[25000, 25000, 0, { PT: 25000 }],
		[15000, 35000, 0, { PT: 30000, CV: 5000 }],
		[30000, 35000, 15000, { PT: 30000, CV: 5000 }],
	])("uses net cash for CV first for cash %s, transfer %s, change %s", (cash, transfer, change, expected) => {
		const groupTotals = [{ company: "PT", amount: 30000 }, { company: "CV", amount: 20000 }];
		const amounts = { "Tunai Kasir": cash, BCA: transfer };
		const policy = { cash_modes: ["Tunai Kasir"], transfer_modes: ["BCA"], first_companies: ["CV"] };
		for (const groups of [groupTotals, [...groupTotals].reverse()]) {
			const cashPriority = mixedTransferCashPriority(groups, amounts, policy);
			const transfers = transferByCompany(groups, amounts, 50000, { cashPriority, change })
				.filter(({ mode }) => mode === "BCA");
			expect(Object.fromEntries(transfers.map(({ company, amount }) => [company, amount]))).toEqual(expected);
		}
	});

	it("applies the invoice discount and keeps a single company on one account", () => {
		expect(transferByCompany(groups, { A: 1000000 }, 1000000)[1].amount).toBe(360000);
		expect(transferByCompany([groups[0]], { A: 800000 }, 800000)).toEqual([
			{ company: "MJP PT", mode: "A", amount: 800000 },
		]);
	});
});

describe("two cart lines of one item (a tinted mix and plain cans)", () => {
	const lines = () => [
		row({ line_id: "L1", quantity: 15, amount: 1500, tinting: { job: "J1", hpp_tinta: 1 } }),
		row({ line_id: "L2", quantity: 10, amount: 1000 }),
	];

	it("keys each line by its own id, so neither overwrites the other", () => {
		expect(saleRowKey(lines()[0])).not.toBe(saleRowKey(lines()[1]));
		expect(saleRowKey({ item_code: "A", uom: "PCS" })).toBe("A|PCS|0");
	});

	it("draws the item's stock once across lines: total allocated = cart qty", () => {
		// stock A: MJP 20, BISC 10 - the lines take 15 + 10 = 25
		const split = previewSaleSplit(lines(), scope, stockOf);
		const [one, two] = lines().map((line) => split.rows.get(saleRowKey(line)));
		expect(one.map((c) => [c.warehouse, c.qty])).toEqual([["UTAMA - MJP", 15]]);
		expect(two.map((c) => [c.warehouse, c.qty])).toEqual([
			["UTAMA - MJP", 5],
			["UTAMA - BISC", 5],
		]);
		const perWarehouse = {};
		for (const chunks of split.rows.values())
			for (const c of chunks) perWarehouse[c.warehouse] = (perWarehouse[c.warehouse] || 0) + c.qty;
		expect(perWarehouse).toEqual({ "UTAMA - MJP": 20, "UTAMA - BISC": 5 });
		expect(split.groups.map((g) => [g.company, g.amount])).toEqual([
			["MJP PT", 1500 + 500],
			["BISC CV", 500],
		]);
	});

	it("tells the server the summed qty per item and warehouse", () => {
		const split = previewSaleSplit(lines(), scope, stockOf);
		const expected = expectedAllocation(lines(), split);
		expect(expected).toEqual([
			["A", "UTAMA - MJP", 15],
			["A", "UTAMA - MJP", 5],
			["A", "UTAMA - BISC", 5],
		]);
	});

	it("keeps each tinted line's job on its first submission row when the lines split over companies", () => {
		const cartLines = [
			row({ line_id: "L1", quantity: 15, amount: 1500 }),
			row({ line_id: "L2", quantity: 10, amount: 1000 }),
		];
		const split = previewSaleSplit(cartLines, scope, stockOf);
		const submitted = [
			{ line_id: "L1", item_code: "A", uom: "PCS", qty: 15, warehouse: "UTAMA - MJP", custom_tinting_job: "J1" },
			{ line_id: "L2", item_code: "A", uom: "PCS", qty: 10, warehouse: "UTAMA - MJP", custom_tinting_job: "J2" },
		];
		const groups = splitSubmissionItems(submitted, split);
		const pt = groups.find((g) => g.company === "MJP PT").items;
		const cv = groups.find((g) => g.company === "BISC CV").items;
		expect(pt.map((r) => [r.line_id, r.qty, r.custom_tinting_job])).toEqual([
			["L1", 15, "J1"],
			["L2", 5, "J2"],
		]);
		expect(cv.map((r) => [r.line_id, r.qty])).toEqual([["L2", 5]]);
	});
});

describe("stock no warehouse has (short)", () => {
	const PT = "UTAMA - MJP";
	const CV = "UTAMA - BISC";
	const chunksOf = (rows, options) => {
		const split = previewSaleSplit(rows, scope, stockOf, options);
		return rows.map((r) => split.rows.get(saleRowKey(r)).map((c) => [c.warehouse, c.qty, c.short || 0]));
	};

	it("marks the part booked on the empty store, keeping the allocation itself", () => {
		const rows = [row({ item_code: "B", quantity: 7 })];
		expect(chunksOf(rows)).toEqual([[[PT, 2, 2], [CV, 5, 0]]]);
		expect(expectedAllocation(rows, previewSaleSplit(rows, scope, stockOf))).toEqual([
			["B", PT, 2],
			["B", CV, 5],
		]);
	});

	it("marks only what exceeds the store's own stock", () => {
		expect(chunksOf([row({ quantity: 32 })])).toEqual([[[PT, 22, 2], [CV, 10, 0]]]);
	});

	it("marks nothing when the stock is enough", () => {
		expect(chunksOf([row({ quantity: 30 })])).toEqual([[[PT, 20, 0], [CV, 10, 0]]]);
	});

	it("counts two lines of one item against the same stock", () => {
		const rows = [
			row({ item_code: "B", quantity: 4, line_id: "x" }),
			row({ item_code: "B", quantity: 3, line_id: "y" }),
		];
		expect(chunksOf(rows)).toEqual([[[CV, 4, 0]], [[PT, 2, 2], [CV, 1, 0]]]);
	});

	it("marks the server's allocation the same way", () => {
		const allocation = [[{ warehouse: PT, qty: 2 }, { warehouse: CV, qty: 5 }]];
		expect(chunksOf([row({ item_code: "B", quantity: 7 })], { allocation })).toEqual([
			[[PT, 2, 2], [CV, 5, 0]],
		]);
		expect(allocation[0][0]).toEqual({ warehouse: PT, qty: 2 });
	});

	it("counts whole units of a UOM that cannot be split", () => {
		const short = (whole_uom) =>
			chunksOf([row({ quantity: 3, uom: "Dus", conversion_factor: 15 })], {
				allocation: [[{ warehouse: PT, qty: 3, whole_uom }]],
			})[0][0][2];
		expect(short(true)).toBe(2);
		expect(short(false)).toBeCloseTo(3 - 20 / 15);
	});

	it("leaves unknown stock, non-stock items and locked order rows alone", () => {
		expect(chunksOf([row({ item_code: "TAK-ADA", quantity: 3 })])).toEqual([[[PT, 3, 0]]]);
		expect(chunksOf([row({ item_code: "B", quantity: 9, is_stock_item: 0 })])[0][0][2]).toBe(0);
		const locked = row({ item_code: "B", quantity: 9, pos_order_row: "r1" });
		expect(chunksOf([locked])).toEqual([[[PT, 9, 0]]]);
	});

	it("marks a Sales Order shortfall too", () => {
		const rows = [row({ item_code: "B", quantity: 7 })];
		expect(chunksOf(rows, { orderMode: true, orderCompanyOf: () => "BISC CV" })).toEqual([[[CV, 7, 2]]]);
	});
});

describe("previewSaleSplit: gudang di luar cabang", () => {
	const branch = {
		...scope,
		companyByWarehouse: {
			"UTAMA - MJP": { company: "MJP PT", abbr: "MJP", is_pkp: 1 },
			"UTAMA - BISC": { company: "BISC CV", abbr: "BISC", is_pkp: 0 },
		},
	};
	const locked = (chunks) =>
		row({
			uom: "Sak",
			warehouse: chunks[0].warehouse,
			pos_order_row: "r1",
			pos_order_chunks: chunks,
		});
	const groupsOf = (chunk, allocation = null) =>
		previewSaleSplit(
			[allocation ? row({ warehouse: "JAUH", warehouse_manual: true }) : locked([chunk])],
			branch,
			stockOf,
			{ allocation }
		).groups;

	it("melengkapi abbr dan is_pkp dari company chunk", () => {
		expect(groupsOf({ warehouse: "JAUH", qty: 1, company: "BISC CV" })).toEqual([
			{ company: "BISC CV", abbr: "BISC", is_pkp: 0, amount: 100 },
		]);
	});

	it("memberi is_pkp pada alokasi server untuk gudang luar cabang", () => {
		const chunk = { warehouse: "JAUH", qty: 1, company: "BISC CV", abbr: "BISC" };
		expect(groupsOf(chunk, [[chunk]])).toEqual([
			{ company: "BISC CV", abbr: "BISC", is_pkp: 0, amount: 100 },
		]);
	});

	it("tetap memakai company chunk yang tidak ada di cabang", () => {
		expect(groupsOf({ warehouse: "JAUH", qty: 1, company: "LAIN CV" })).toEqual([
			{ company: "LAIN CV", abbr: "", amount: 100 },
		]);
	});

	it("pesanan lama tanpa company tetap masuk company sesi", () => {
		expect(groupsOf({ warehouse: "JAUH", qty: 1 })).toEqual([
			{ company: "MJP PT", abbr: "MJP", amount: 100 },
		]);
	});
});
