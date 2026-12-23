import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

import { createItemSearchIndex } from "@/utils/itemSearchIndex";
import { normalizeText, parseQuery } from "@/utils/itemSearchRules";

// Shared with pos_next/test_item_search.py: server and device must agree
const data = JSON.parse(
	readFileSync(resolve(process.cwd(), "../pos_next/services/item_search_cases.json"), "utf8")
);

const indexOf = (items) => createItemSearchIndex(async (visit) => items.forEach(visit));

describe("item search rules", () => {
	it("normalizes case, decimal commas and spaces", () => {
		expect(normalizeText("  Cat   2,5 L, merah ")).toBe("cat 2.5 l, merah");
	});

	it("splits sizes from words", () => {
		expect(parseQuery("pentalite 5kg")).toMatchObject({
			words: ["pentalite"],
			sizes: [{ num: "5", unit: "kg" }],
		});
		expect(parseQuery("1/2 ltr").sizes).toEqual([{ num: "1/2", unit: "l" }]);
		expect(parseQuery("5 l/s").sizes).toEqual([{ num: "5", unit: "l" }]);
		expect(parseQuery("2.5").words).toEqual(["2.5"]);
	});

	it.each(data.cases)("$query ($mode) limit $limit", async ({ query, expected, mode, limit }) => {
		const codes = await indexOf(data.items).search(query, {
			variantsMode: mode !== "templates",
			limit: limit || 100,
		});
		expect(codes).toEqual(expected);
	});
});

describe("item search index", () => {
	const many = Array.from({ length: 3500 }, (_, i) => ({
		item_code: `C${String(i).padStart(5, "0")}`,
		item_name: `CAT ${String(i).padStart(5, "0")}`,
	}));

	it("finds items beyond the first 3,000", async () => {
		expect(await indexOf(many).search("cat 03400", { limit: 5 })).toEqual(["C03400"]);
	});

	it("pages with offset", async () => {
		expect(await indexOf(many).search("cat", { limit: 2, offset: 2 })).toEqual([
			"C00002",
			"C00003",
		]);
	});

	it("is refreshed by written items and rebuilt after a drop", async () => {
		const stored = [{ item_code: "A", item_name: "LAMA" }];
		let loads = 0;
		const index = createItemSearchIndex(async (visit) => {
			loads++;
			stored.forEach(visit);
		});
		expect(await index.search("baru")).toEqual([]);

		stored.push({ item_code: "B", item_name: "BARU" });
		index.upsert([stored[1]]);
		expect(await index.search("baru")).toEqual(["B"]);
		expect(loads).toBe(1);

		stored.splice(0, 2, { item_code: "C", item_name: "BARU LAGI" });
		index.drop();
		expect(await index.search("baru")).toEqual(["C"]);
		expect(loads).toBe(2);
	});

	it("lookup also returns a hidden item by its exact code", async () => {
		const index = indexOf(data.items);
		expect(await index.search("ZZQ-TPL-MER5", { variantsMode: false })).toEqual([]);
		expect(
			await index.search("ZZQ-TPL-MER5", { variantsMode: false, lookup: true, limit: 1 })
		).toEqual(["ZZQ-TPL-MER5"]);
		expect(await index.search("ZZQ-TPL", { lookup: true, limit: 1 })).toEqual(["ZZQ-TPL"]);
	});

	it("matches each barcode of a comma-joined server value", async () => {
		const index = indexOf([{ item_code: "A", item_name: "X", barcodes: ["111,222"] }]);
		expect(await index.search("222")).toEqual(["A"]);
	});

	it("ignores markup in the description", async () => {
		const index = indexOf([
			{ item_code: "A", item_name: "X", description: '<div class="ql-editor">kuas</div>' },
		]);
		expect(await index.search("editor")).toEqual([]);
		expect(await index.search("kuas")).toEqual(["A"]);
	});
});

describe("findByBarcode (offline scan)", () => {
	const items = [
		{ item_code: "PLAIN", item_name: "Kuas", barcodes: ["111", "aB2"] },
		{ item_code: "TPL-5", item_name: "T-5", variant_of: "TPL", barcodes: ["555"], template_barcodes: ["900"] },
		{ item_code: "TPL-25", item_name: "T-25", variant_of: "TPL", template_barcodes: ["900"] },
		{ item_code: "OFF", item_name: "Lama", disabled: 1, barcodes: ["999"] },
	];
	const index = createItemSearchIndex(async (visit) => items.forEach(visit));

	it.each([
		["111", { code: "PLAIN" }],
		["Ab2", { code: "PLAIN" }],
		["plain", { code: "PLAIN" }],
		["555", { code: "TPL-5" }],
		["900", { template: "TPL" }],
		["tpl", { template: "TPL" }],
		["999", null],
		["11", null],
		["", null],
	])("%s", async (scanned, expected) => {
		expect(await index.findByBarcode(scanned)).toEqual(expected);
	});

	it("finds the template itself when it is cached (variant rows off)", async () => {
		const withTemplate = createItemSearchIndex(async (visit) =>
			[{ item_code: "TPL", item_name: "T", has_variants: 1, barcodes: ["900"] }, ...items].forEach(visit)
		);
		expect(await withTemplate.findByBarcode("900")).toEqual({ code: "TPL" });
	});
});
