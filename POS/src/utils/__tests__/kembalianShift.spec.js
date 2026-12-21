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

	it("kembalian yang dipakai bayar nota lain dipisah dari kembalian ke pelanggan", () => {
		const r = ringkasKembalian({
			change_total: 350000,
			change_count: 2,
			change_dipakai: 200000,
			change_pelanggan: 150000,
			change_pelanggan_count: 1,
			companies: [
				{ company: "PT A", change_total: 200000, change_dipakai: 200000, change_pelanggan: 0, change_pelanggan_count: 0 },
				{ company: "CV B", change_total: 150000, change_dipakai: 0, change_pelanggan: 150000, change_pelanggan_count: 1 },
			],
		});
		expect(r.total).toBe(150000);
		expect(r.dipakai).toBe(200000);
		expect(r.dipakaiTeks).toContain("200.000");
		expect(r.perCompany.map((c) => [c.company, c.total, c.dipakai])).toEqual([
			["PT A", 0, 200000],
			["CV B", 150000, 0],
		]);
	});

	it("semua kembalian dipakai bayar nota lain: kartu tetap tampil dengan total 0", () => {
		const r = ringkasKembalian({
			change_total: 50000,
			change_dipakai: 50000,
			change_pelanggan: 0,
			companies: [{ company: "PT A", change_total: 50000, change_dipakai: 50000, change_pelanggan: 0 }],
		});
		expect(r.total).toBe(0);
		expect(r.dipakai).toBe(50000);
	});
});
