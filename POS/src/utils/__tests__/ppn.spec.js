import { describe, expect, it } from "vitest";
import {
	chunkPpnLabel,
	companyPpnLabel,
	itemPpnLabel,
	ppnBadgeClass,
	ppnBadgeTitle,
	rowPpnLabel,
} from "@/utils/ppn";

globalThis.__ = (s) => s;

const PT = "MAJU JAYA PT";
const PT2 = "MAJU LAGI PT";
const CV = "BUANA INDAH SENTOSA, CV";
const scope = {
	native: "Toko - MJP",
	company: PT,
	companyByWarehouse: {
		"Toko - MJP": { company: PT, abbr: "MJP", is_pkp: 1 },
		"Gudang - MLP": { company: PT2, abbr: "MLP", is_pkp: 1 },
		"Gudang - BISC": { company: CV, abbr: "BISC", is_pkp: 0 },
	},
};
const item = (stock_by_company) => ({ stock_by_company });
const noPkp = {
	...scope,
	companyByWarehouse: {
		"Toko - MJP": { company: PT, abbr: "MJP" },
		"Gudang - BISC": { company: CV, abbr: "BISC", is_pkp: 0 },
	},
};

describe("label of the item list (branch stock)", () => {
	it.each([
		["PT only", { MJP: 5, BISC: 0 }, "PPN"],
		["two PKP companies", { MJP: 5, MLP: 2 }, "PPN"],
		["CV only", { MJP: 0, BISC: 7 }, "NON PPN"],
		["both", { MJP: 2, BISC: 7 }, "MIX"],
		["empty", {}, null],
		["zero", { MJP: 0, BISC: 0 }, null],
		["negative", { MJP: -1, BISC: -2 }, null],
		["negative PT beside CV stock", { MJP: -1, BISC: 3 }, "NON PPN"],
		["unknown abbr", { XYZ: 9 }, null],
		["unknown abbr beside a known one", { MJP: 1, XYZ: 9 }, null],
	])("%s", (name, stock, label) => {
		expect(itemPpnLabel(item(stock), scope)).toBe(label);
	});

	it("has no label without stock data, whatever company owns the native warehouse", () => {
		expect(itemPpnLabel({}, scope)).toBe(null);
		expect(itemPpnLabel({}, { ...scope, native: "Gudang - BISC" })).toBe(null);
	});

	it("does not count stock of other branches", () => {
		expect(itemPpnLabel({ stock_by_company: {}, outside_qty: 10 }, scope)).toBe(null);
	});

	it("has no label before the scope has loaded", () => {
		const empty = { native: null, company: PT, companyByWarehouse: {} };
		expect(itemPpnLabel(item({ MJP: 3 }), empty)).toBe(null);
		expect(itemPpnLabel(item({ MJP: 3 }), undefined)).toBe(null);
	});

	it("never guesses a company without is_pkp", () => {
		expect(itemPpnLabel(item({ MJP: 3 }), noPkp)).toBe(null);
		expect(itemPpnLabel(item({ MJP: 3, BISC: 1 }), noPkp)).toBe(null);
		expect(itemPpnLabel(item({ BISC: 1 }), noPkp)).toBe("NON PPN");
	});
});

describe("label of a company and of a cart row", () => {
	it("follows is_pkp", () => {
		expect(companyPpnLabel(PT, scope)).toBe("PPN");
		expect(companyPpnLabel(CV, scope)).toBe("NON PPN");
		expect(companyPpnLabel("Lain", scope)).toBe(null);
		expect(companyPpnLabel(PT, noPkp)).toBe(null);
	});

	it("labels a chunk of a branch warehouse or of an order shortfall", () => {
		expect(chunkPpnLabel({ warehouse: "Toko - MJP", company: PT }, scope)).toBe("PPN");
		expect(chunkPpnLabel({ warehouse: null, company: CV }, scope)).toBe("NON PPN");
		expect(chunkPpnLabel({ warehouse: null, company: "Lain" }, scope)).toBe(null);
	});

	it("labels an outside warehouse only when its company came with the split", () => {
		const chunk = { warehouse: "Jauh - MJP", company: PT };
		expect(chunkPpnLabel(chunk, scope)).toBe(null);
		expect(chunkPpnLabel(chunk, scope, [{ warehouse: "Jauh - MJP", qty: 1 }])).toBe(null);
		expect(chunkPpnLabel(chunk, scope, [{ warehouse: "Jauh - MJP", company: PT }])).toBe("PPN");
	});

	it("uses the split, else the row warehouse, else the native warehouse", () => {
		const chunks = [{ warehouse: "Gudang - BISC", company: CV }];
		expect(rowPpnLabel({ warehouse: "Toko - MJP" }, chunks, scope)).toBe("NON PPN");
		expect(rowPpnLabel({ warehouse: "Gudang - BISC" }, undefined, scope)).toBe("NON PPN");
		expect(rowPpnLabel({}, undefined, scope)).toBe("PPN");
		expect(rowPpnLabel({}, undefined, { ...scope, native: "Gudang - BISC" })).toBe("NON PPN");
		expect(rowPpnLabel({ warehouse: "Jauh - MJP" }, undefined, scope)).toBe(null);
	});

	it("never says MIX for a row", () => {
		const chunks = [
			{ warehouse: "Toko - MJP", company: PT },
			{ warehouse: "Gudang - BISC", company: CV },
		];
		expect(rowPpnLabel({}, chunks, scope)).toBe(null);
	});

	it("gives each label its own colour, web class and title", () => {
		const labels = ["PPN", "NON PPN", "MIX"];
		expect(new Set(labels.map(ppnBadgeClass)).size).toBe(3);
		expect(labels.map(ppnBadgeTitle)).toEqual([
			"Masuk Nota PPN",
			"Masuk Nota Non PPN",
			"Stok ada di gudang PPN dan Non PPN",
		]);
	});
});
