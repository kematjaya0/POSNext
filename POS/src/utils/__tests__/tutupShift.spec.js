import { beforeEach, describe, expect, it } from "vitest";
import {
	alasanBelumBisaKirim,
	bacaRupiah,
	bagiTunai,
	barisTunai,
	buatLabelCompany,
	companyPenampung,
	hitungKartu,
	hitungSelisih,
	lokasiSelisih,
	saldoPerMetode,
	singkatanCompany,
	tabelMetode,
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

const tanpaTransfer = (c) => ({
	...c,
	payment_reconciliation: c.payment_reconciliation.map((r) => (r.mode_of_payment === "Cash" ? r : { ...r, expected_amount: 0 })),
});
const transferKe = (c, jumlah) => ({
	...c,
	payment_reconciliation: c.payment_reconciliation.map((r) => (r.mode_of_payment === "Cash" ? r : { ...r, expected_amount: jumlah })),
});

describe("bagiTunai: seluruh selisih laci di CV (company selain POS Profile)", () => {
	it("pas: tiap company sama dengan seharusnya", () => {
		expect(bagiTunai(9120000, [pt, cv], "Cash", "PT")).toEqual({ PT: 6350000, CV: 2770000 });
	});
	it("lebih 1.000 tanpa transfer: selisih di CV", () => {
		const co = [tanpaTransfer(pt), tanpaTransfer(cv)];
		expect(bagiTunai(9121000, co, "Cash", "PT")).toEqual({ PT: 6350000, CV: 2771000 });
	});
	it("transfer ke PT lebih besar: selisih tetap di CV", () => {
		const co = [transferKe(pt, 5000000), transferKe(cv, 1000000)];
		expect(bagiTunai(9121000, co, "Cash", "PT")).toEqual({ PT: 6350000, CV: 2771000 });
	});
	it("transfer hanya ke CV: selisih di CV", () => {
		const co = [tanpaTransfer(pt), transferKe(cv, 5000000)];
		expect(bagiTunai(9119000, co, "Cash", "PT")).toEqual({ PT: 6350000, CV: 2769000 });
	});
	it("kurang lebih besar dari tunai CV: bagian CV minus, PT tetap pas", () => {
		expect(bagiTunai(6000000, [pt, cv], "Cash", "PT")).toEqual({ PT: 6350000, CV: -350000 });
	});
	it("transfer ke CV, CV memberi kembalian dari laci (seharusnya CV minus): selisih 0", () => {
		const ptM4 = { company: "PT", payment_reconciliation: [p("Cash", 500000, 700000)] };
		const cvM4 = { company: "CV", payment_reconciliation: [p("Cash", 0, -350000), p("Transfer BCA", 0, 400000)] };
		expect(bagiTunai(350000, [ptM4, cvM4], "Cash", "PT")).toEqual({ PT: 700000, CV: -350000 });
		expect(bagiTunai(345000, [ptM4, cvM4], "Cash", "PT")).toEqual({ PT: 700000, CV: -355000 });
	});
	it("urutan daftar tidak berpengaruh: CV tetap penampung", () => {
		expect(bagiTunai(9121000, [cv, pt], "Cash", "PT")).toEqual({ PT: 6350000, CV: 2771000 });
	});
	it("satu company: semuanya ke company itu", () => {
		expect(bagiTunai(123, [pt], "Cash", "PT")).toEqual({ PT: 123 });
	});
	it("total kosong: CV menampung kekurangan", () => {
		expect(bagiTunai("", [pt, cv], "Cash", "PT")).toEqual({ PT: 6350000, CV: -6350000 });
	});
	it("jumlah bagian selalu sama dengan total", () => {
		for (const total of [0, 1, 2770000, 6349999, 6350000, 6350001, 9120000, 99999999]) {
			const b = bagiTunai(total, [pt, cv], "Cash", "PT");
			expect(b.PT + b.CV).toBe(total);
		}
	});
});

describe("companyPenampung", () => {
	it("company selain POS Profile", () => {
		expect(companyPenampung([pt, cv], "PT")).toBe("CV");
		expect(companyPenampung([cv, pt], "PT")).toBe("CV");
	});
	it("profil tidak dikirim / tidak dikenal: company terakhir (CV)", () => {
		expect(companyPenampung([pt, cv])).toBe("CV");
		expect(companyPenampung([pt, cv], "XX")).toBe("CV");
		expect(bagiTunai(9121000, [pt, cv], "Cash")).toEqual({ PT: 6350000, CV: 2771000 });
	});
	it("hanya satu company: company itu", () => {
		expect(companyPenampung([pt], "PT")).toBe("PT");
		expect(companyPenampung([], "PT")).toBe(null);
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

// Redesign 20 Des: kartu Ringkasan dan tabel per metode. Saldo awal PT 500.000 ikut di seharusnya.
const ptKartu = {
	company: "MAJU JAYA PT",
	payment_reconciliation: [p("Cash", 500000, 6850000), p("Transfer BCA", 0, 7400000)],
};
const cvKartu = {
	company: "BUANA, CV",
	payment_reconciliation: [p("Cash", 0, 2770000), p("Transfer BCA", 0, 1750000)],
};

describe("hitungKartu", () => {
	it("omset = uang masuk bersih tanpa saldo awal; total cash akhir = seharusnya sistem", () => {
		const k = hitungKartu([ptKartu, cvKartu], "Cash", 9620000);
		expect(k.omset).toBe(18270000);
		expect(k.perCompany.map((c) => c.omset)).toEqual([13750000, 4520000]);
		expect(k.tunaiSistem).toBe(9620000);
		expect(k.saldoAwal).toBe(500000);
		expect(k.nonTunai).toBe(9150000);
		expect(k.perCompany.map((c) => c.nonTunai)).toEqual([7400000, 1750000]);
		expect(k.selisih).toBe(0);
		expect(k.adaSelisih).toBe(false);
	});
	it("selisih = dihitung - sistem; kurang bernilai negatif", () => {
		const k = hitungKartu([ptKartu, cvKartu], "Cash", 9600000);
		expect(k.selisih).toBe(-20000);
		expect(k.adaSelisih).toBe(true);
		expect(k.tunaiDihitung).toBe(9600000);
	});
	it("lebih dari sistem bernilai positif", () => {
		expect(hitungKartu([ptKartu, cvKartu], "Cash", 9650000).selisih).toBe(30000);
	});
	it("saldo awal > 0 dan tanpa transaksi tunai: seharusnya = saldo awal, omset 0", () => {
		const kosong = { company: "PT", payment_reconciliation: [p("Cash", 500000, 500000)] };
		const k = hitungKartu([kosong], "Cash", 500000);
		expect(k.omset).toBe(0);
		expect(k.tunaiSistem).toBe(500000);
		expect(k.adaSelisih).toBe(false);
	});
	it("CV tanpa transaksi: kolom CV nol, tidak merusak total", () => {
		const cvKosong = { company: "BUANA, CV", payment_reconciliation: [p("Cash", 0, 0), p("Transfer BCA", 0, 0)] };
		const k = hitungKartu([ptKartu, cvKosong], "Cash", 6850000);
		expect(k.perCompany[1]).toMatchObject({ omset: 0, nonTunai: 0, tunaiSistem: 0 });
		expect(k.omset).toBe(13750000);
		expect(k.selisih).toBe(0);
	});
	it("retur yang mengurangi tunai sudah ada di seharusnya: omset ikut turun", () => {
		// 6.850.000 seharusnya sudah dikurangi retur tunai 350.000 oleh server
		const retur = { company: "PT", payment_reconciliation: [p("Cash", 0, 6500000)] };
		expect(hitungKartu([retur], "Cash", 6500000).omset).toBe(6500000);
	});
	it("kembalian dipakai bayar nota lain: tunai negatif di satu company, positif di lainnya, omset total tetap", () => {
		const a = { company: "PT", payment_reconciliation: [p("Cash", 0, -200000), p("Transfer BCA", 0, 1000000)] };
		const b = { company: "CV", payment_reconciliation: [p("Cash", 0, 50000)] };
		const k = hitungKartu([a, b], "Cash", 0);
		expect(k.perCompany.map((c) => c.omset)).toEqual([800000, 50000]);
		expect(k.omset).toBe(850000);
	});
	it("total tunai kosong/negatif dihitung nol", () => {
		expect(hitungKartu([ptKartu], "Cash", "").tunaiDihitung).toBe(0);
		expect(hitungKartu([ptKartu], "Cash", -5).tunaiDihitung).toBe(0);
	});
});

describe("tabelMetode", () => {
	it("satu baris per metode, kolom per company, total = omset", () => {
		const t = tabelMetode([ptKartu, cvKartu], "Cash");
		expect(t.kolom).toEqual(["MAJU JAYA PT", "BUANA, CV"]);
		expect(t.baris.map((r) => r.mode_of_payment)).toEqual(["Cash", "Transfer BCA"]);
		expect(t.baris[0]).toMatchObject({ nilai: [6350000, 2770000], total: 9120000 });
		expect(t.baris[1]).toMatchObject({ nilai: [7400000, 1750000], total: 9150000 });
		expect(t.total).toEqual({ nilai: [13750000, 4520000], total: 18270000 });
		expect(t.total.total).toBe(hitungKartu([ptKartu, cvKartu], "Cash", 0).omset);
	});
	it("tunai selalu di atas walau urutan data lain", () => {
		const terbalik = { company: "PT", payment_reconciliation: [p("QRIS", 0, 100), p("Cash", 0, 50)] };
		expect(tabelMetode([terbalik], "Cash").baris.map((r) => r.mode_of_payment)).toEqual(["Cash", "QRIS"]);
	});
	it("metode hanya ada di satu company: company lain 0", () => {
		const qrisCv = { company: "CV", payment_reconciliation: [p("Cash", 0, 10), p("QRIS", 0, 99)] };
		const t = tabelMetode([ptKartu, qrisCv], "Cash");
		expect(t.baris.find((r) => r.mode_of_payment === "QRIS").nilai).toEqual([0, 99]);
	});
	it("tanpa company: tabel kosong", () => {
		expect(tabelMetode([], "Cash")).toEqual({ kolom: [], baris: [], total: { nilai: [], total: 0 } });
	});
});

describe("label company", () => {
	it("menyingkat PT/CV, nama lain utuh", () => {
		expect(singkatanCompany("MAJU JAYA PT")).toBe("PT");
		expect(singkatanCompany("BUANA INDAH SENTOSA, CV")).toBe("CV");
		expect(singkatanCompany("Toko Lama")).toBe("Toko Lama");
	});
	it("dua PT memakai nama utuh", () => {
		const label = buatLabelCompany([{ company: "A PT" }, { company: "B PT" }, { company: "C, CV" }]);
		expect(label("A PT")).toBe("A PT");
		expect(label("C, CV")).toBe("CV");
	});
});

describe("bagi otomatis dan syarat kirim (redesign)", () => {
	it("bagian default true: tidak menahan tombol", () => {
		expect(
			alasanBelumBisaKirim({ menunggu: 0, totalDiisi: true, adaSelisih: false, catatan: "", disetujui: true, adaCompany: true })
		).toBe("");
	});
	it("kurang 20.000 dari seharusnya: seluruhnya di CV, PT pas", () => {
		expect(bagiTunai(9600000, [ptKartu, cvKartu], "Cash", "MAJU JAYA PT")).toEqual({
			"MAJU JAYA PT": 6850000,
			"BUANA, CV": 2750000,
		});
	});
});
