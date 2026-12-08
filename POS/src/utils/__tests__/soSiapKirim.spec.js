import { beforeAll, describe, expect, it } from "vitest";

import { SIAP, badgeStatus, barangText, kabarBaru, kirimTerkunci, lamaText } from "@/utils/soSiapKirim";

beforeAll(() => {
	globalThis.__ = (s, args = []) => String(s).replace(/\{(\d+)\}/g, (_, i) => args[i]);
});

describe("SO Siap Kirim", () => {
	it("shows the waiting time in days", () => {
		expect(lamaText(0)).toBe("sejak hari ini");
		expect(lamaText(undefined)).toBe("sejak hari ini");
		expect(lamaText(4)).toBe("4 hari");
	});

	it("shows ready qty, and the remaining when only part is ready", () => {
		expect(barangText({ item_name: "Cat A", uom: "Pail", qty_siap: 5, qty_sisa: 5 })).toBe("Cat A: 5 Pail");
		expect(barangText({ item_code: "CAT-B", uom: "Pail", qty_siap: 2, qty_sisa: 5 })).toBe("CAT-B: 2 Pail dari 5");
	});

	it("colours full and partial differently", () => {
		expect(badgeStatus(SIAP)).toMatch(/green/);
		expect(badgeStatus("Bisa kirim sebagian")).toMatch(/amber/);
	});

	it("explains why Kirim is disabled", () => {
		expect(kirimTerkunci()).toBeNull();
		expect(kirimTerkunci({ spgMode: true })).toMatch(/dibuat kasir/);
		expect(kirimTerkunci({ offline: true })).toMatch(/offline/);
	});

	it("toasts only when the count rises after the first load", () => {
		expect(kabarBaru(undefined, 3)).toBeNull();
		expect(kabarBaru(2, 2)).toBeNull();
		expect(kabarBaru(3, 1)).toBeNull();
		expect(kabarBaru(1, 3)).toMatch(/sekarang 3/);
	});
});
