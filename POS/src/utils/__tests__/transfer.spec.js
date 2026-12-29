import { describe, expect, it } from "vitest";
import { deliveryTransferRows, modeCompanies } from "../transfer";

const BILLS = [{ company: "PT" }, { company: "CV" }, { company: "PT" }];
const SETUP = {
	rute_modes: ["QRIS"],
	rute_company: { QRIS: ["CV"] },
	rekening_mode: { BCA: { PT: { name: "a" }, CV: { name: "b" } }, Debit: { PT: null, CV: { name: "c" } } },
};

describe("delivery transfer rows", () => {
	it("goes whole to the first bill's company when the mode has accounts in both", () => {
		expect(deliveryTransferRows(BILLS, { BCA: 1000000 }, SETUP)).toEqual([{ company: "PT", mode: "BCA", amount: 1000000 }]);
	});

	it("goes to the only company a mode has an account in", () => {
		expect(deliveryTransferRows(BILLS, { QRIS: 500000 }, SETUP)).toEqual([{ company: "CV", mode: "QRIS", amount: 500000 }]);
		expect(deliveryTransferRows(BILLS, { Debit: 500000 }, SETUP)).toEqual([{ company: "CV", mode: "Debit", amount: 500000 }]);
	});

	it("skips empty amounts and falls back to the first bill without setup", () => {
		expect(deliveryTransferRows(BILLS, { X: 0, Y: 100 }, null)).toEqual([{ company: "PT", mode: "Y", amount: 100 }]);
	});

	it("reads the companies of a mode", () => {
		expect(modeCompanies(SETUP, "BCA")).toEqual(["PT", "CV"]);
		expect(modeCompanies(SETUP, "QRIS")).toEqual(["CV"]);
		expect(modeCompanies(null, "QRIS")).toEqual([]);
	});
});

describe("deliveryTransferRows never picks a company outside the bills", () => {
	it("keeps the bill's company when only another company has an account", () => {
		const rows = deliveryTransferRows([{ company: "PT" }], { QRIS: 100 }, { rute_company: { QRIS: ["CV"] } });
		expect(rows).toEqual([{ company: "PT", mode: "QRIS", amount: 100 }]);
	});
});
