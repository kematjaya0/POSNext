import { describe, expect, it } from "vitest";
import { formatAngkaId, formatRupiah, parseAngkaId } from "@/utils/angkaId";

globalThis.__ = (s, args = []) => String(s).replace(/\{(\d+)\}/g, (_, i) => args[i]);

describe("parseAngkaId: angka ketikan format Indonesia (titik ribuan, koma desimal)", () => {
	it.each([
		["120", 120],
		[" 120 ", 120],
		["0", 0],
		["12,5", 12.5],
		["1.250", 1250],
		["1.250,75", 1250.75],
		["12.345.678", 12345678],
		["450,5", 450.5],
	])("%s -> %s", (text, nilai) => {
		expect(parseAngkaId(text)).toEqual({ nilai, error: "" });
	});

	it("kosong berarti belum diisi, bukan nol", () => {
		expect(parseAngkaId("")).toEqual({ nilai: null, error: "" });
		expect(parseAngkaId("   ")).toEqual({ nilai: null, error: "" });
		expect(parseAngkaId(null)).toEqual({ nilai: null, error: "" });
	});

	it("titik yang bukan pemisah ribuan ditolak dengan saran pakai koma", () => {
		const { nilai, error } = parseAngkaId("12.5");
		expect(nilai).toBeNull();
		expect(error).toContain("koma");
	});

	it.each(["abc", "1,2,3", "12,", ",5", "1.25.0", "1..250", "12 5"])("%s tidak bisa dibaca", (text) => {
		const { nilai, error } = parseAngkaId(text);
		expect(nilai).toBeNull();
		expect(error).toBeTruthy();
	});

	it("angka minus ditolak", () => {
		const { nilai, error } = parseAngkaId("-5");
		expect(nilai).toBeNull();
		expect(error).toContain("minus");
	});

	it("angka dari server (number) diterima apa adanya", () => {
		expect(parseAngkaId(466.6666667)).toEqual({ nilai: 466.6666667, error: "" });
	});
});

describe("formatAngkaId: angka untuk isian awal", () => {
	it.each([
		[466.6666667, "466,6666667"],
		[1250.5, "1.250,5"],
		[300, "300"],
		[0, "0"],
	])("%s -> %s", (nilai, teks) => {
		expect(formatAngkaId(nilai)).toBe(teks);
	});

	it("kosong tetap kosong", () => {
		expect(formatAngkaId(null)).toBe("");
		expect(formatAngkaId(undefined)).toBe("");
	});

	it("hasil format bisa dibaca kembali", () => {
		expect(parseAngkaId(formatAngkaId(1250.5)).nilai).toBe(1250.5);
	});
});

describe("formatRupiah: nominal untuk kasir", () => {
	it.each([
		[1250000, "Rp 1.250.000"],
		[700000.4, "Rp 700.000"],
		["1500000", "Rp 1.500.000"],
		[0, "Rp 0"],
		[null, "Rp 0"],
		[-50000, "-Rp 50.000"],
	])("%s -> %s", (nilai, teks) => {
		expect(formatRupiah(nilai)).toBe(teks);
	});
});
