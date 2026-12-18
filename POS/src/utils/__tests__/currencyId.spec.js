import { describe, expect, it } from "vitest";
import { formatCurrencyId, formatTypedAmountId } from "@/utils/currency";

describe("formatCurrencyId", () => {
	it("writes whole rupiah with dot thousands and no decimals", () => {
		expect(formatCurrencyId(2000000, "IDR")).toBe("Rp 2.000.000");
		expect(formatCurrencyId(0, "IDR")).toBe("Rp 0");
	});
	it("keeps sen only when there are any, and the sign in front", () => {
		expect(formatCurrencyId(1500.5, "IDR")).toBe("Rp 1.500,5");
		expect(formatCurrencyId(-15000, "IDR")).toBe("-Rp 15.000");
	});
	it("returns an empty string for non-numbers", () => {
		expect(formatCurrencyId(undefined, "IDR")).toBe("");
		expect(formatCurrencyId(Number.NaN, "IDR")).toBe("");
	});
});

describe("formatTypedAmountId", () => {
	it("groups what the cashier typed on the keypad", () => {
		expect(formatTypedAmountId("2015000")).toBe("2.015.000");
		expect(formatTypedAmountId("")).toBe("");
		expect(formatTypedAmountId("850")).toBe("850");
	});
	it("shows the typed decimal point as a comma", () => {
		expect(formatTypedAmountId("1500.5")).toBe("1.500,5");
		expect(formatTypedAmountId(".")).toBe("0,");
	});
});
