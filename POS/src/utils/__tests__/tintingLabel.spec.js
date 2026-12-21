import { describe, expect, it } from "vitest";

globalThis.__ = (s, args = []) => String(s).replace(/\{(\d+)\}/g, (_, i) => args[i]);
import { returnBlockedReason, returnRowTintingLabel } from "../tintingLabel";

// Invoice of scenario 1: a cream (J1) and a dark grey (J2) can of one base, plus a plain can
const ROWS = [
	{ item_code: "BASE", custom_tinting_job: "J1" },
	{ item_code: "BASE", custom_tinting_job: "J2" },
	{ item_code: "BASE", custom_tanpa_tinta: 1 },
	{ item_code: "OTHER" },
];

describe("return dialog rows of one base", () => {
	it("shows which job every row is, so the cashier picks the right can", () => {
		expect(ROWS.map(returnRowTintingLabel)).toEqual([
			"Bertinta · job J1",
			"Bertinta · job J2",
			"Tanpa tinta",
			"",
		]);
	});

	it("tells why a tinted row cannot be returned, with its job; plain rows can", () => {
		expect(returnBlockedReason(ROWS[1])).toBe("Sudah ditinting (job J2) - belum bisa diretur");
		expect(returnBlockedReason(ROWS[2])).toBe("");
		expect(returnBlockedReason(ROWS[3])).toBe("");
	});

	it("copes with a missing row", () => {
		expect(returnRowTintingLabel(undefined)).toBe("");
		expect(returnBlockedReason(null)).toBe("");
	});
});
