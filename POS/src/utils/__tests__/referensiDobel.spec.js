import { describe, expect, it, vi } from "vitest";
import { normalisasiReferensi, payloadDobel, periksaReferensi } from "@/utils/referensiDobel";

describe("referensiDobel", () => {
	it("normalises spaces, punctuation and case like the server", () => {
		expect(normalisasiReferensi(" ab-12 /cd. ")).toBe("AB12CD");
		expect(normalisasiReferensi(null)).toBe("");
	});

	it("skips the check for an empty reference, no mode, or an already confirmed one", async () => {
		const call = vi.fn();
		expect(await periksaReferensi(call, { mode: "Transfer", referensi: "  " })).toBeNull();
		expect(await periksaReferensi(call, { mode: "", referensi: "A1" })).toBeNull();
		expect(await periksaReferensi(call, { mode: "Transfer", referensi: "a-1", terkonfirmasi: { ref: "A1" } })).toBeNull();
		expect(call).not.toHaveBeenCalled();
	});

	it("returns the warning only when the server finds a duplicate", async () => {
		const call = vi.fn().mockResolvedValueOnce({ dobel: true, pesan: "dobel" }).mockResolvedValueOnce({ dobel: false });
		expect((await periksaReferensi(call, { mode: "Transfer", referensi: "A1" })).pesan).toBe("dobel");
		expect(await periksaReferensi(call, { mode: "Transfer", referensi: "A2" })).toBeNull();
		expect(call).toHaveBeenCalledWith("nextend.referensi_dobel.cek_referensi", {
			mode_of_payment: "Transfer",
			referensi: "A1",
			kunci: null,
		});
	});

	it("does not block the cashier when the server cannot be reached", async () => {
		const call = vi.fn().mockRejectedValue(new Error("offline"));
		expect(await periksaReferensi(call, { mode: "Transfer", referensi: "A1" })).toBeNull();
	});

	it("sends the confirmation only for the confirmed reference", () => {
		const ok = { ref: "A1", catatan: "bukti baru" };
		expect(payloadDobel(ok, "a-1")).toEqual({ nextend_transfer_dobel_ok: 1, nextend_transfer_dobel_catatan: "bukti baru" });
		expect(payloadDobel(ok, "A2")).toEqual({});
		expect(payloadDobel(null, "A1")).toEqual({});
	});
});
