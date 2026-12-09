import { describe, expect, it } from "vitest";
import { ringkasKembalian } from "@/utils/kembalianShift";

globalThis.__ = (s, args = []) => String(s).replace(/\{(\d+)\}/g, (_, i) => args[i]);

describe("ringkasKembalian: total kembalian di popup tutup shift", () => {
	it("tanpa kembalian atau data kosong, tidak ada ringkasan", () => {
		expect(ringkasKembalian(null)).toBeNull();
		expect(ringkasKembalian({})).toBeNull();
		expect(ringkasKembalian({ change_total: 0, change_count: 0 })).toBeNull();
	});

	it("satu company: total dan jumlah nota", () => {
		const r = ringkasKembalian({
			change_total: 15000,
			change_count: 3,
			companies: [{ company: "PT A", change_total: 15000, change_count: 3 }],
		});
		expect(r.total).toBe(15000);
		expect(r.count).toBe(3);
		expect(r.teks).toContain("15.000");
		expect(r.teks).toContain("3 nota");
		expect(r.perCompany).toHaveLength(1);
	});

	it("beberapa company: hanya company yang punya kembalian dirinci", () => {
		const r = ringkasKembalian({
			change_total: 12000,
			change_count: 2,
			companies: [
				{ company: "PT A", change_total: 12000, change_count: 2 },
				{ company: "CV B", change_total: 0, change_count: 0 },
			],
		});
		expect(r.perCompany.map((c) => c.company)).toEqual(["PT A"]);
	});

	it("angka berupa teks dari server tetap terbaca", () => {
		const r = ringkasKembalian({ change_total: "5000.0", change_count: "1" });
		expect(r.total).toBe(5000);
		expect(r.perCompany).toEqual([]);
	});
});
