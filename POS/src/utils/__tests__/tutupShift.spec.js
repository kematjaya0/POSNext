import { beforeEach, describe, expect, it } from "vitest";
import {
	alasanBelumBisaKirim,
	bacaRupiah,
	bagiTunai,
	barisTunai,
	hitungSelisih,
	lokasiSelisih,
	saldoPerMetode,
	tulisRupiah,
} from "../tutupShift";

const p = (mode, opening, expected) => ({
	mode_of_payment: mode,
	opening_amount: opening,
	expected_amount: expected,
});
const pt = {
	company: "PT",
	payment_reconciliation: [p("Cash", 500000, 6350000), p("Transfer BCA", 0, 7400000)],
};
const cv = {
	company: "CV",
	payment_reconciliation: [p("Cash", 200000, 2770000), p("Transfer BCA", 0, 1750000)],
};

beforeEach(() => {
	globalThis.__ = (text, args = []) => text.replace(/\{(\d+)\}/g, (_, i) => args[i]);
});

describe("bagiTunai", () => {
	it("memenuhi PT dulu, sisanya ke CV", () => {
		expect(bagiTunai(9120000, [pt, cv], "Cash")).toEqual({ PT: 6350000, CV: 2770000 });
	});
	it("kurang dari total seharusnya: kekurangan jatuh ke company terakhir", () => {
		expect(bagiTunai(9100000, [pt, cv], "Cash")).toEqual({ PT: 6350000, CV: 2750000 });
	});
	it("lebih dari seharusnya: kelebihan ditampung company terakhir", () => {
		expect(bagiTunai(9500000, [pt, cv], "Cash")).toEqual({ PT: 6350000, CV: 3150000 });
	});
	it("total lebih kecil dari seharusnya PT: semua ke PT, CV nol", () => {
		expect(bagiTunai(5000000, [pt, cv], "Cash")).toEqual({ PT: 5000000, CV: 0 });
	});
	it("satu company: semuanya ke company itu", () => {
		expect(bagiTunai(123, [pt], "Cash")).toEqual({ PT: 123 });
	});
	it("total kosong atau minus jadi nol", () => {
		expect(bagiTunai("", [pt, cv], "Cash")).toEqual({ PT: 0, CV: 0 });
		expect(bagiTunai(-5, [pt, cv], "Cash")).toEqual({ PT: 0, CV: 0 });
	});
	it("jumlah bagian selalu sama dengan total", () => {
		for (const total of [0, 1, 6349999, 6350000, 6350001, 9120000, 99999999]) {
			const b = bagiTunai(total, [pt, cv], "Cash");
			expect(b.PT + b.CV).toBe(total);
		}
	});
});

describe("hitungSelisih", () => {
	it("tunai kurang 20.000 di CV; transfer dianggap sesuai", () => {
		const h = hitungSelisih([pt, cv], "Cash", { PT: 6350000, CV: 2750000 });
		expect(h.perCompany[0].difference).toBe(0);
		expect(h.perCompany[1].difference).toBe(-20000);
		expect(h.difference).toBe(-20000);
		expect(h.adaSelisih).toBe(true);
		expect(h.perCompany[1].rows[1].difference).toBe(0);
	});
	it("pas: tidak ada selisih", () => {
		expect(hitungSelisih([pt, cv], "Cash", { PT: 6350000, CV: 2770000 }).adaSelisih).toBe(false);
	});
	it("selisih yang saling menutup antar company tetap ditandai", () => {
		const h = hitungSelisih([pt, cv], "Cash", { PT: 6400000, CV: 2720000 });
		expect(h.difference).toBe(0);
		expect(h.adaSelisih).toBe(true);
	});
});

describe("saldoPerMetode", () => {
	it("menggabungkan semua company per metode", () => {
		const h = hitungSelisih([pt, cv], "Cash", { PT: 6350000, CV: 2750000 });
		const s = saldoPerMetode(h);
		const tunai = s.find((r) => r.mode_of_payment === "Cash");
		expect(tunai).toMatchObject({ opening: 700000, expected: 9120000, counted: 9100000 });
		expect(s.find((r) => r.mode_of_payment === "Transfer BCA").expected).toBe(9150000);
	});
});

describe("bacaRupiah / tulisRupiah", () => {
	it("membaca ketikan dengan titik", () => {
		expect(bacaRupiah("9.100.000")).toBe(9100000);
		expect(bacaRupiah("Rp 9100000")).toBe(9100000);
		expect(bacaRupiah("")).toBeNull();
		expect(bacaRupiah("abc")).toBeNull();
	});
	it("menulis dengan titik ribuan", () => {
		expect(tulisRupiah(9100000)).toBe("9.100.000");
		expect(tulisRupiah(null)).toBe("");
	});
	it("barisTunai mencari metode tunai", () => {
		expect(barisTunai(pt, "Cash").expected_amount).toBe(6350000);
		expect(barisTunai(pt, "Nope")).toBeNull();
	});
});

describe("alasanBelumBisaKirim", () => {
	const ok = {
		menunggu: 0,
		totalDiisi: true,
		bagianCocok: true,
		adaSelisih: false,
		catatan: "",
		disetujui: true,
		adaCompany: true,
	};
	it("kosong bila semua syarat terpenuhi", () => {
		expect(alasanBelumBisaKirim(ok)).toBe("");
	});
	it("transfer menunggu treasury menahan, dengan jumlahnya", () => {
		expect(alasanBelumBisaKirim({ ...ok, menunggu: 2 })).toContain("2");
	});
	it("total belum diisi", () => {
		expect(alasanBelumBisaKirim({ ...ok, totalDiisi: false })).toContain("langkah 1");
	});
	it("bagian tidak cocok", () => {
		expect(alasanBelumBisaKirim({ ...ok, bagianCocok: false })).toContain("bagian tunai");
	});
	it("selisih tanpa catatan", () => {
		expect(alasanBelumBisaKirim({ ...ok, adaSelisih: true, catatan: "  " })).toContain("catatan");
		expect(alasanBelumBisaKirim({ ...ok, adaSelisih: true, catatan: "x" })).toBe("");
	});
	it("belum disetujui penyetuju", () => {
		expect(alasanBelumBisaKirim({ ...ok, disetujui: false })).toContain("persetujuan");
	});
	it("selisih tanpa catatan menyebut di mana, tanpa nominal", () => {
		const alasan = alasanBelumBisaKirim({
			...ok,
			adaSelisih: true,
			catatan: "",
			lokasiSelisih: ["Tunai PT"],
		});
		expect(alasan).toBe("Ada selisih di Tunai PT. Tulis catatan sebelum kirim");
		expect(alasan).not.toMatch(/\d/);
	});
	it("menunggu persetujuan dari HP menahan tombol kirim", () => {
		expect(alasanBelumBisaKirim({ ...ok, disetujui: false, menungguHp: true })).toContain("HP");
	});
});

describe("lokasiSelisih", () => {
	const label = (c) => c;
	it("kosong bila pas", () => {
		const hasil = hitungSelisih([pt, cv], "Cash", { PT: 6350000, CV: 2770000 });
		expect(lokasiSelisih(hasil, label)).toEqual([]);
	});
	it("menyebut tunai di company yang selisih", () => {
		const hasil = hitungSelisih([pt, cv], "Cash", { PT: 6350000, CV: 2750000 });
		expect(lokasiSelisih(hasil, label)).toEqual(["Tunai CV"]);
	});
	it("selisih di dua company disebut dua-duanya", () => {
		const hasil = hitungSelisih([pt, cv], "Cash", { PT: 6000000, CV: 2800000 });
		expect(lokasiSelisih(hasil, label)).toEqual(["Tunai PT", "Tunai CV"]);
	});
});
