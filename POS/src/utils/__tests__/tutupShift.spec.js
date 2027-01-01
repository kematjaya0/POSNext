import { beforeEach, describe, expect, it } from "vitest";
import {
	alasanBelumBisaKirim,
	buatLabelCompany,
	hitungKartu,
	singkatanCompany,
	tabelMetode,
	tulisRupiah,
} from "../tutupShift";

const p = (mode, opening, expected) => ({
	mode_of_payment: mode,
	opening_amount: opening,
	expected_amount: expected,
});
beforeEach(() => {
	globalThis.__ = (text, args = []) => text.replace(/\{(\d+)\}/g, (_, i) => args[i]);
});

describe("tulisRupiah", () => {
	it("menulis dengan titik ribuan", () => {
		expect(tulisRupiah(9100000)).toBe("9.100.000");
		expect(tulisRupiah(null)).toBe("");
	});
});

describe("alasanBelumBisaKirim", () => {
	const ok = { menunggu: 0, disetujui: true, adaCompany: true };
	it("kosong bila semua syarat terpenuhi", () => {
		expect(alasanBelumBisaKirim(ok)).toBe("");
	});
	it("data belum termuat", () => {
		expect(alasanBelumBisaKirim({ ...ok, adaCompany: false })).toContain("belum termuat");
	});
	it("transfer menunggu treasury menahan, dengan jumlahnya", () => {
		expect(alasanBelumBisaKirim({ ...ok, menunggu: 2 })).toContain("2");
	});
	it("belum disetujui penyetuju", () => {
		expect(alasanBelumBisaKirim({ ...ok, disetujui: false })).toContain("persetujuan");
	});
	const baris = (...keadaan) => keadaan.map((k) => ({ keadaan: k }));
	it("alasan mengikuti status: ditolak, gagal terbit, menunggu, campuran", () => {
		const alasan = (...keadaan) =>
			alasanBelumBisaKirim({ ...ok, menunggu: keadaan.length, rows: baris(...keadaan) });
		expect(alasan("ditolak", "ditolak")).toBe("2 transaksi ditolak treasury: ganti cara bayar atau batalkan");
		expect(alasan("gagal_terbit")).toBe("1 transaksi gagal terbit: terbitkan ulang atau batalkan");
		expect(alasan("menunggu")).toBe("Tunggu 1 transfer selesai dicek treasury");
		expect(alasan("menunggu", "ditolak")).toBe("Selesaikan dulu 2 transaksi di daftar belum selesai");
	});
	it("menunggu persetujuan dari HP menahan tombol kirim", () => {
		expect(alasanBelumBisaKirim({ ...ok, disetujui: false, menungguHp: true })).toContain("HP");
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
		const k = hitungKartu([ptKartu, cvKartu], "Cash");
		expect(k.omset).toBe(18270000);
		expect(k.perCompany.map((c) => c.omset)).toEqual([13750000, 4520000]);
		expect(k.tunaiSistem).toBe(9620000);
		expect(k.saldoAwal).toBe(500000);
		expect(k.nonTunai).toBe(9150000);
		expect(k.perCompany.map((c) => c.nonTunai)).toEqual([7400000, 1750000]);
	});
	it("saldo awal > 0 dan tanpa transaksi tunai: seharusnya = saldo awal, omset 0", () => {
		const kosong = { company: "PT", payment_reconciliation: [p("Cash", 500000, 500000)] };
		const k = hitungKartu([kosong], "Cash");
		expect(k.omset).toBe(0);
		expect(k.tunaiSistem).toBe(500000);
	});
	it("CV tanpa transaksi: kolom CV nol, tidak merusak total", () => {
		const cvKosong = { company: "BUANA, CV", payment_reconciliation: [p("Cash", 0, 0), p("Transfer BCA", 0, 0)] };
		const k = hitungKartu([ptKartu, cvKosong], "Cash");
		expect(k.perCompany[1]).toMatchObject({ omset: 0, nonTunai: 0, tunaiSistem: 0 });
		expect(k.omset).toBe(13750000);
	});
	it("retur yang mengurangi tunai sudah ada di seharusnya: omset ikut turun", () => {
		// 6.850.000 seharusnya sudah dikurangi retur tunai 350.000 oleh server
		const retur = { company: "PT", payment_reconciliation: [p("Cash", 0, 6500000)] };
		expect(hitungKartu([retur], "Cash").omset).toBe(6500000);
	});
	it("kembalian dipakai bayar nota lain: tunai negatif di satu company, positif di lainnya, omset total tetap", () => {
		const a = { company: "PT", payment_reconciliation: [p("Cash", 0, -200000), p("Transfer BCA", 0, 1000000)] };
		const b = { company: "CV", payment_reconciliation: [p("Cash", 0, 50000)] };
		const k = hitungKartu([a, b], "Cash");
		expect(k.perCompany.map((c) => c.omset)).toEqual([800000, 50000]);
		expect(k.omset).toBe(850000);
	});
	it("CV minus karena memberi kembalian dari laci: tunai sistem tetap jumlah keduanya", () => {
		const a = { company: "PT", payment_reconciliation: [p("Cash", 500000, 700000)] };
		const b = { company: "CV", payment_reconciliation: [p("Cash", 0, -350000), p("Transfer BCA", 0, 400000)] };
		expect(hitungKartu([a, b], "Cash").tunaiSistem).toBe(350000);
	});
	it("tanpa company: semua nol", () => {
		expect(hitungKartu([], "Cash")).toMatchObject({ omset: 0, nonTunai: 0, tunaiSistem: 0, saldoAwal: 0 });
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
		expect(t.total.total).toBe(hitungKartu([ptKartu, cvKartu], "Cash").omset);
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

describe("alasanBelumBisaKirim: persetujuan harga", () => {
	const ok = { disetujui: true, adaCompany: true };
	const baris = (...keadaan) => keadaan.map((k) => ({ keadaan: k }));

	it("menyebut harga ditolak, menunggu persetujuan, atau campuran", () => {
		const alasan = (...keadaan) =>
			alasanBelumBisaKirim({ ...ok, menunggu: keadaan.length, rows: baris(...keadaan) });
		expect(alasan("harga_ditolak")).toContain("harganya ditolak");
		expect(alasan("persetujuan_harga")).toContain("menunggu persetujuan harga");
		expect(alasan("persetujuan_harga", "menunggu")).toContain("daftar belum selesai");
	});
});
