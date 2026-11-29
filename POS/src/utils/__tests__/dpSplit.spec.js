import { describe, expect, it } from "vitest";

import { defaultDpSplit, dpSplitProblems } from "../dpSplit";

globalThis.__ = (text, args = []) => text.replace(/\{(\d+)\}/g, (_, i) => String(args[i]));
const fmt = (n) => `Rp ${n}`;

const PT = { company: "PT", abbr: "MJP", is_pkp: 1, sisa: 5_000_000 };
const CV = { company: "CV", abbr: "BISC", is_pkp: 0, sisa: 5_000_000 };

describe("defaultDpSplit (nextend alokasi.bagi_dp_default)", () => {
	it("gives one order the whole down payment", () => {
		expect(defaultDpSplit(500_000, [PT])).toEqual({ PT: 500_000 });
	});

	it("halves it, the CV rounded down to a thousand, the PT the rest", () => {
		expect(defaultDpSplit(1_555_000, [PT, CV])).toEqual({ PT: 778_000, CV: 777_000 });
		expect(defaultDpSplit(1_555_000, [CV, PT])).toEqual({ PT: 778_000, CV: 777_000 });
		expect(defaultDpSplit(1_000, [PT, CV])).toEqual({ PT: 1_000, CV: 0 });
	});

	it("moves what an order cannot take to the other one", () => {
		expect(defaultDpSplit(1_000_000, [{ ...PT, sisa: 2_000_000 }, { ...CV, sisa: 300_000 }])).toEqual(
			{ PT: 700_000, CV: 300_000 }
		);
		expect(defaultDpSplit(1_000_000, [{ ...PT, sisa: 200_000 }, { ...CV, sisa: 2_000_000 }])).toEqual(
			{ PT: 200_000, CV: 800_000 }
		);
	});

	it("is zero for no down payment", () => {
		expect(defaultDpSplit(0, [PT, CV])).toEqual({ PT: 0, CV: 0 });
	});
});

describe("dpSplitProblems (nextend alokasi.validasi_dp)", () => {
	const groups = [
		{ ...PT, sisa: 1_000_000 },
		{ ...CV, sisa: 500_000 },
	];

	it("accepts a split that adds up, zero included", () => {
		expect(dpSplitProblems(1_000_000, { PT: 1_000_000, CV: 0 }, groups, fmt)).toEqual({
			rows: {},
			total: null,
		});
	});

	it("names the order a share does not fit", () => {
		const problems = dpSplitProblems(1_000_000, { PT: 300_000, CV: 700_000 }, groups, fmt);
		expect(problems.rows.CV).toContain("melebihi sisa tagihan SO BISC");
		expect(problems.rows.CV).toContain("Rp 500000");
	});

	it("refuses a negative share", () => {
		expect(dpSplitProblems(400_000, { PT: -100_000, CV: 500_000 }, groups, fmt).rows.PT).toContain(
			"tidak boleh minus"
		);
	});

	it("says how much is not split yet, or split too much", () => {
		expect(dpSplitProblems(1_000_000, { PT: 500_000, CV: 450_000 }, groups, fmt).total).toBe(
			"DP belum terbagi Rp 50000. Jumlah DP SO MJP dan SO BISC harus sama dengan total DP Rp 1000000."
		);
		expect(dpSplitProblems(900_000, { PT: 500_000, CV: 450_000 }, groups, fmt).total).toContain(
			"DP terbagi lebih Rp 50000"
		);
	});
});
