import { beforeEach, describe, expect, it, vi } from "vitest";
import { createPinia, setActivePinia } from "pinia";

vi.mock("frappe-ui", () => ({ createResource: () => ({ fetch: vi.fn(), submit: vi.fn() }) }));
vi.mock("@/utils/offline", () => ({ isOffline: () => false, getCachedItem: vi.fn() }));
vi.mock("@/utils/offline/uuid", () => ({ generateUUID: () => "uuid" }));
vi.mock("@/utils/offline/db", () => ({ db: {} }));
globalThis.__ = (s, args = []) => String(s).replace(/\{(\d+)\}/g, (_, i) => args[i]);

import { useInvoice } from "@/composables/useInvoice";
import { checkPosOrderLines, groupPosOrderRows } from "@/utils/posOrderLines";

const row = (line_id, qty, warehouse, rate, extra = {}) => ({
	...(line_id ? { line_id } : {}),
	item_code: "BASE",
	item_name: "Base A",
	qty,
	uom: "Nos",
	warehouse,
	price_list_rate: 150000,
	rate,
	is_rate_manually_edited: rate === 150000 ? 0 : 1,
	...extra,
});
const job = (tinting_job, hpp_tinta) => ({ tinting_job, hpp_tinta });

// Two jobs both split over PT and CV, in the order get_order sends them: PT rows, then CV rows
const SPLIT = {
	name: "SPO-1",
	kode: "SPG-1",
	items: [
		row("a", 3, "PT", 300000, job("1001", 12000)),
		row("b", 1, "PT", 330000, job("1002", 31000)),
		row("a", 5, "CV", 300000),
		row("b", 1, "CV", 330000),
	],
};

let invoice;
beforeEach(() => {
	setActivePinia(createPinia());
	invoice = useInvoice();
});
const lines = () =>
	invoice.invoiceItems.value.map((l) => [l.quantity, l.tinting?.job ?? null, l.tinting?.hpp_tinta ?? null, l.rate]);
const load = (order, options) => expect(invoice.loadPosOrder(order, options)).toBe("");

describe("SPG order rows keep their line (line_id)", () => {
	it.each([false, true])("two split jobs load as two lines (editable %s)", (editable) => {
		load(SPLIT, { editable });
		expect(lines()).toEqual([
			[8, "1001", 12000, 300000],
			[2, "1002", 31000, 330000],
		]);
		expect(invoice.subtotal.value).toBe(3060000);
		expect(invoice.grandTotal.value).toBe(3060000);
	});

	it("warehouses interleaved PT, CV, PT", () => {
		load({
			name: "SPO-2",
			items: [
				row("a", 1, "PT", 300000, job("1001", 12000)),
				row("b", 2, "CV", 330000, job("1002", 31000)),
				row("a", 1, "PT", 300000),
			],
		});
		expect(lines()).toEqual([
			[2, "1001", 12000, 300000],
			[2, "1002", 31000, 330000],
		]);
	});

	it("two lines with the same job (pengait brand) stay two lines with their own price and HPP", () => {
		load({
			name: "SPO-3",
			items: [
				row("a", 1, "PT", 300000, job("CREAM", 12000)),
				row("b", 2, "PT", 330000, job("CREAM", 31000)),
				row("b", 1, "CV", 330000),
			],
		});
		expect(lines()).toEqual([
			[1, "CREAM", 12000, 300000],
			[3, "CREAM", 31000, 330000],
		]);
	});

	it("an old order without line_id still loads", () => {
		load({
			name: "SPO-4",
			items: [
				row(null, 1, "PT", 300000, job("1001", 12000)),
				row(null, 1, "CV", 300000),
				row(null, 2, "PT", 150000, { tanpa_tinta: 1 }),
			],
		});
		expect(lines()).toEqual([
			[2, "1001", 12000, 300000],
			[2, null, null, 150000],
		]);
	});
});

describe("check before loading", () => {
	it("refuses an old order whose chunks cannot be told apart, and loads nothing", () => {
		const legacy = { ...SPLIT, items: SPLIT.items.map(({ line_id, ...r }) => r) };
		const reason = invoice.loadPosOrder(legacy);
		expect(reason).toContain("SPG-1");
		expect(reason).toContain("Base A");
		expect(reason).toContain("Minta SPG membuat pesanan baru");
		expect(invoice.invoiceItems.value).toHaveLength(0);
		expect(invoice.posOrder.value).toBe(null);
		expect(invoice.checkPosOrder(legacy, { editable: true })).toContain("Pesanan tidak dibatalkan");
	});

	const built = () => {
		load(SPLIT);
		return invoice.invoiceItems.value;
	};
	const check = (change, discount = 0, order = SPLIT) =>
		checkPosOrderLines(order, change(built().map((l) => ({ ...l }))), { discount });

	it.each([
		["qty", (l) => [{ ...l[0], quantity: 7 }, l[1]], "8 buah"],
		["price", (l) => [{ ...l[0], rate: 290000 }, l[1]], "Rp 2.400.000"],
		["a missing line", (l) => [l[0]], "tidak ada"],
		["job", (l) => [{ ...l[0], tinting: { job: "9999", hpp_tinta: 12000 } }, l[1]], "1001"],
		["HPP", (l) => [{ ...l[0], tinting: { job: "1001", hpp_tinta: 1 } }, l[1]], "HPP tinta"],
		[
			"a line split in two",
			(l) => [{ ...l[0], quantity: 4 }, { ...l[0], quantity: 4, tinting: { job: "1001", hpp_tinta: 0 } }, l[1]],
			"Jumlah baris",
		],
	])("refuses a changed %s", (_label, change, text) => {
		expect(check(change)).toContain(text);
	});

	it("accepts the untouched lines, refuses another nota discount", () => {
		expect(check((l) => l)).toBe("");
		expect(check((l) => l, 5000)).toContain("Diskon nota");
	});

	it("edit mode: promo rows are compared on qty only, free rows are left to the offer engine", () => {
		const order = {
			name: "SPO-5",
			items: [
				row("a", 2, "PT", 135000, {
					is_rate_manually_edited: 0,
					discount_percentage: 10,
					discount_amount: 30000,
					pricing_rules: "PRLE-1",
				}),
				row("f", 1, "PT", 0, { item_code: "FREE", is_free_item: 1, pricing_rules: "PRLE-2" }),
			],
		};
		load(order, { editable: true });
		expect(lines()).toEqual([[2, null, null, 150000]]);
		load(order);
		expect(invoice.invoiceItems.value).toHaveLength(2);
		expect(invoice.subtotal.value - invoice.totalDiscount.value).toBe(270000 + 0);
	});

	it("add on rows are counted", () => {
		const order = {
			name: "SPO-6",
			items: [
				row("a", 1, "PT", 150000, { addon_key: "k" }),
				{ item_code: "ADDON", qty: 1, rate: 5000, addon_parent_key: "k", addon_group: "Jasa" },
			],
		};
		load(order);
		expect(invoice.invoiceItems.value[0].addons).toHaveLength(1);
		const orphan = { ...order, items: [order.items[0], { ...order.items[1], addon_parent_key: "x" }] };
		expect(invoice.loadPosOrder(orphan)).toContain("Biaya add on");
	});

	it("the grouping itself keeps a free row apart from its paid row of the same line_id", () => {
		const groups = groupPosOrderRows([row("a", 2, "PT", 150000), row("a", 1, "PT", 0, { is_free_item: 1 })]);
		expect(groups.map((g) => g.qty)).toEqual([2, 1]);
	});
});

describe("chunk membawa company baris pesanan", () => {
	it("menyertakan company hanya bila baris memilikinya", () => {
		const [line] = groupPosOrderRows([
			row("a", 1, "Jauh - CVU", 150000, { company: "CV Uji", uom: "Sak" }),
			row("a", 2, "Toko - PTU", 150000, { uom: "Sak" }),
		]);
		expect(line.chunks).toStrictEqual([
			{ warehouse: "Jauh - CVU", company: "CV Uji", qty: 1 },
			{ warehouse: "Toko - PTU", qty: 2 },
		]);
	});
});
