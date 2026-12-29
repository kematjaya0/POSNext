import { describe, expect, it } from "vitest";

globalThis.__ = (s, args = []) => String(s).replace(/\{(\d+)\}/g, (_, i) => args[i]);
const { parseError } = await import("../errorHandler");

describe("server refusal for stock above the warehouse", () => {
	it("tells the cashier to turn the sale into a Pesanan", () => {
		const parsed = parseError({
			exc_type: "NegativeStockError",
			message: "10.0 units of Item Cat Avian 5 kg needed in Warehouse Utama - PT to complete",
		});
		expect(parsed.title).toBe("Stok tidak cukup");
		expect(parsed.message).toContain("Cat Avian 5 kg");
		expect(parsed.message).toContain("minta Kepala Toko membuat Sales Order");
	});

	it("also hints when the message cannot be parsed", () => {
		const parsed = parseError({ exc_type: "NegativeStockError" });
		expect(parsed.message).toContain("Sales Order");
	});
});
