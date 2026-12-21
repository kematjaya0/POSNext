import { beforeEach, describe, expect, it, vi } from "vitest";
import { createPinia, setActivePinia } from "pinia";

vi.mock("frappe-ui", () => ({ createResource: () => ({ fetch: vi.fn(), submit: vi.fn() }) }));
vi.mock("@/utils/offline", () => ({ isOffline: () => false, getCachedItem: vi.fn() }));
vi.mock("@/utils/offline/uuid", () => ({ generateUUID: () => "key-1" }));
vi.mock("@/utils/offline/db", () => ({ db: {} }));
vi.mock("@/utils/itemAddons", () => ({ getAddonCarrierItem: () => "ADDON-TINTING" }));
globalThis.__ = (s, args = []) => String(s).replace(/\{(\d+)\}/g, (_, i) => args[i]);

import { invalidTintingReason, useInvoice } from "@/composables/useInvoice";

const BASE = {
	item_code: "BASE",
	item_name: "Base",
	uom: "Nos",
	quantity: 2,
	rate: 100000,
	price_list_rate: 100000,
	warehouse: "W1",
	conversion_factor: 1,
};

describe("tinting", () => {
	let invoice;
	beforeEach(() => {
		setActivePinia(createPinia());
		invoice = useInvoice();
		invoice.invoiceItems.value = [{ ...BASE }];
		invoice.recalculateItem(invoice.invoiceItems.value[0]);
	});

	it("goes on the base row only and leaves the price alone", () => {
		invoice.setItemTinting("BASE", "Nos", { job: " J-77 ", hpp_tinta: "15000" });
		const rows = invoice.formatItemsForSubmission(invoice.invoiceItems.value);
		expect(rows).toHaveLength(1);
		expect(rows[0]).toMatchObject({
			item_code: "BASE",
			rate: 100000,
			custom_hpp_tinta: 15000,
			custom_tinting_job: "J-77",
		});
		expect(rows[0].custom_addon_key).toBeUndefined();
	});

	it("is cleared by null, an empty job or an HPP of 0", () => {
		for (const value of [null, { job: "", hpp_tinta: 5 }, { job: "J1", hpp_tinta: 0 }]) {
			invoice.setItemTinting("BASE", "Nos", { job: "J1", hpp_tinta: 5 });
			invoice.setItemTinting("BASE", "Nos", value);
			expect(invoice.invoiceItems.value[0].tinting).toBeNull();
			const [row] = invoice.formatItemsForSubmission(invoice.invoiceItems.value);
			expect(row.custom_tinting_job).toBeUndefined();
		}
	});

	it("follows the first warehouse chunk of an SPG order line", () => {
		const line = invoice.invoiceItems.value[0];
		line.pos_order_chunks = [
			{ warehouse: "W1", qty: 1 },
			{ warehouse: "W2", qty: 1 },
		];
		invoice.setItemTinting("BASE", "Nos", { job: "J1", hpp_tinta: 8000 });
		const rows = invoice.formatItemsForSubmission(invoice.invoiceItems.value);
		expect(rows.map((r) => [r.warehouse, r.custom_tinting_job, r.custom_hpp_tinta])).toEqual([
			["W1", "J1", 8000],
			["W2", undefined, undefined],
		]);
	});

	it("ignores an unknown line", () => {
		invoice.setItemTinting("OTHER", "Nos", { job: "J1", hpp_tinta: 5 });
		expect(invoice.invoiceItems.value[0].tinting).toBeUndefined();
	});
});

describe("open price", () => {
	it("submits the typed rate, not the list price", () => {
		setActivePinia(createPinia());
		const invoice = useInvoice();
		const line = { ...BASE, rate: 125000, is_rate_manually_edited: 1, original_rate: 100000 };
		invoice.invoiceItems.value = [line];
		invoice.recalculateItem(line);
		const [row] = invoice.formatItemsForSubmission(invoice.invoiceItems.value);
		expect(row).toMatchObject({
			rate: 125000,
			price_list_rate: 100000,
			is_rate_manually_edited: 1,
		});
	});
});

describe("per-item price list payload", () => {
	it("keeps different price lists on different rows, including warehouse chunks", () => {
		setActivePinia(createPinia());
		const invoice = useInvoice();
		const rows = invoice.formatItemsForSubmission([
			{ ...BASE, custom_selling_price_list: "Regional Normal" },
			{
				...BASE,
				item_code: "OTHER",
				custom_selling_price_list: "Special Any Name",
				pos_order_chunks: [
					{ warehouse: "W1", qty: 1 },
					{ warehouse: "W2", qty: 1 },
				],
			},
		]);
		expect(rows.map((r) => r.custom_selling_price_list)).toEqual([
			"Regional Normal",
			"Special Any Name",
			"Special Any Name",
		]);
	});
});

describe("several lines of one base", () => {
	let invoice;
	beforeEach(() => {
		setActivePinia(createPinia());
		invoice = useInvoice();
	});

	const cart = (...lines) => {
		for (const line of lines) {
			const added = invoice.addItem({ ...BASE, ...line.item }, line.qty ?? 1, { into: "new" });
			if (line.tinting) invoice.setItemTinting(added.line_id, "Nos", line.tinting);
		}
		return invoice.invoiceItems.value;
	};

	it("gives every line its own id and keeps two colours as two rows with their own job, HPP and rate", () => {
		cart(
			{ item: { rate: 185000, price_list_rate: 185000 }, tinting: { job: "J1", hpp_tinta: 12000 } },
			{ item: { rate: 210000, price_list_rate: 210000 }, tinting: { job: "J2", hpp_tinta: 31000 } }
		);
		const lines = invoice.invoiceItems.value;
		expect(new Set(lines.map((l) => l.line_id)).size).toBe(2);
		const rows = invoice.formatItemsForSubmission(lines);
		expect(rows.map((r) => [r.qty, r.custom_tinting_job, r.custom_hpp_tinta, r.rate])).toEqual([
			[1, "J1", 12000, 185000],
			[1, "J2", 31000, 210000],
		]);
	});

	it("a plain can next to tinted ones is marked, and is not when the item is never tinted", () => {
		cart(
			{ tinting: { job: "J3", hpp_tinta: 15000 } },
			{ qty: 2 },
			{ item: { item_code: "OTHER" } }
		);
		const rows = invoice.formatItemsForSubmission(invoice.invoiceItems.value);
		expect(rows.map((r) => r.custom_tanpa_tinta)).toEqual([undefined, 1, undefined]);
		expect(rows.map((r) => r.custom_tinting_job)).toEqual(["J3", undefined, undefined]);
	});

	it("an SPG line split over warehouses puts its job on its first row only, line by line", () => {
		const lines = cart(
			{ qty: 2, tinting: { job: "J1", hpp_tinta: 24000 } },
			{ qty: 2, tinting: { job: "J2", hpp_tinta: 26000 } }
		);
		lines[0].pos_order_chunks = [
			{ warehouse: "W1", qty: 1 },
			{ warehouse: "W2", qty: 1 },
		];
		const rows = invoice.formatItemsForSubmission(lines);
		expect(rows.map((r) => [r.warehouse, r.qty, r.custom_tinting_job])).toEqual([
			["W1", 1, "J1"],
			["W2", 1, undefined],
			["W1", 2, "J2"],
		]);
	});

	it("removes by line id, one line only", () => {
		const lines = cart({ tinting: { job: "J1", hpp_tinta: 1 } }, { tinting: { job: "J2", hpp_tinta: 1 } });
		const [first, second] = [...lines];
		invoice.removeItem(second.line_id, "Nos");
		expect(invoice.invoiceItems.value.map((l) => l.line_id)).toEqual([first.line_id]);
	});

	it("reports the first tinted line that has no job or no HPP, in Indonesian", () => {
		const lines = cart({ tinting: { job: "J1", hpp_tinta: 1 } });
		lines[0].tinting = { job: "J1", hpp_tinta: 0 };
		expect(invalidTintingReason(lines)).toMatch(/^Base: No\. job mesin dan HPP tinta/);
		lines[0].tinting = { job: "J1", hpp_tinta: 5 };
		expect(invalidTintingReason(lines)).toBe("");
	});

	it("refuses to save a draft or submit with such a line", async () => {
		const lines = cart({ tinting: { job: "J1", hpp_tinta: 1 } });
		lines[0].tinting = { job: "", hpp_tinta: 5 };
		await expect(invoice.saveDraft()).rejects.toThrow(/No\. job mesin dan HPP tinta/);
		await expect(invoice.submitInvoice()).rejects.toThrow(/No\. job mesin dan HPP tinta/);
	});
});
