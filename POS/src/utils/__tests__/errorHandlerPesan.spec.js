import { describe, expect, it } from "vitest";

globalThis.__ = (s, args = []) => String(s).replace(/\{(\d+)\}/g, (_, i) => args[i]);
const { parseError } = await import("../errorHandler");

const teknis = /Error|Exception|Traceback|frappe\.|\/api\/|nextend_/;

describe("payment errors in plain Indonesian", () => {
	it("keeps the server's own title and whole sentence", () => {
		const parsed = parseError({
			exc_type: "ValidationError",
			status: 417,
			_server_messages: JSON.stringify([
				JSON.stringify({ title: "Transfer tidak cocok", message: "Nominal transfer kurang Rp 5.000." }),
			]),
		});
		expect(parsed.title).toBe("Transfer tidak cocok");
		expect(parsed.message).toBe("Nominal transfer kurang Rp 5.000.");
		expect(parsed.retryable).toBe(true);
	});

	it("does not guess a tax or account category from English words", () => {
		const parsed = parseError(
			{ exc_type: "ValidationError", messages: ["Pilih rekening lain. Account tax."] },
			{ title: "Pembayaran belum bisa disimpan" }
		);
		expect(parsed.title).toBe("Pembayaran belum bisa disimpan");
		expect(parsed.message).toBe("Pilih rekening lain. Account tax.");
	});

	it.each([
		[{ message: "/api/method/x frappe.exceptions.ValidationError" }],
		[{ messages: ["Internal Server Error"], status: 500 }],
		[{ messages: ["Traceback (most recent call last): KeyError: 'nextend_x'"] }],
		[{ exc_type: "TypeError", message: "TypeError: cannot read" }],
		[{}],
	])("never shows technical text (%o)", (error) => {
		const parsed = parseError(error, { title: "Pembayaran belum bisa disimpan" });
		expect(parsed.title).toBe("Pembayaran belum bisa disimpan");
		expect(parsed.message).not.toMatch(teknis);
		expect(parsed.message.length).toBeGreaterThan(20);
	});

	it("says what to do when there is no connection or no permission", () => {
		expect(parseError(new TypeError("Failed to fetch")).message).toContain("internet");
		expect(parseError({ exc_type: "PermissionError", status: 403 }).message).toContain("izin");
	});

	it("the stock sentence is Indonesian", () => {
		const parsed = parseError({
			exc_type: "NegativeStockError",
			message: "10.0 units of Item Cat Avian 5 kg needed in Warehouse Utama - PT to complete",
		});
		expect(parsed.message).toContain("Cat Avian 5 kg");
		expect(parsed.message).toContain("Utama - PT");
		expect(parsed.message).not.toMatch(/stock|warehouse|needed/i);
	});
});
