import { beforeAll, describe, expect, it } from "vitest";

import {
	batalDiterimaText,
	uangDiterima,
	cetakan,
	doctypeOf,
	bayarLunas,
	eventMenyangkut,
	gantiAturan,
	gantiBlockReason,
	gantiTerkunci,
	invoiceNames,
	jenisOf,
	keadaanOf,
	lamaMenunggu,
	modeTersedia,
	offlineBlockReason,
	rekeningText,
	sejakPaling,
} from "@/utils/cekBayar";

beforeAll(() => {
	globalThis.__ = (s, args = []) => String(s).replace(/\{(\d+)\}/g, (_, i) => args[i]);
});

const SALE = {
	name: "SINV-PT-1",
	status: "menunggu_cek",
	keadaan: "menunggu",
	invoices: [{ name: "SINV-PT-1" }, { name: "SINV-CV-1" }],
	cek: [
		{ transfer: "TRF-2", sejak: "2026-12-08 10:05:00" },
		{ transfer: "TRF-1", sejak: "2026-12-08 10:00:00" },
	],
};

describe("cekBayar helpers", () => {
	it("reads the state, worst first, and terbit once issued", () => {
		expect(keadaanOf(SALE)).toBe("menunggu");
		expect(keadaanOf({ ...SALE, keadaan: "ditolak" })).toBe("ditolak");
		expect(keadaanOf({ ...SALE, status: "terbit", keadaan: null })).toBe("terbit");
		expect(keadaanOf(null)).toBe("menunggu");
	});

	it("formats how long the customer has waited", () => {
		const start = new Date("2026-12-08T10:00:00").getTime();
		expect(lamaMenunggu("2026-12-08 10:00:00", start + 30_000)).toBe("baru saja");
		expect(lamaMenunggu("2026-12-08 10:00:00", start + 12 * 60_000)).toBe("12 menit");
		expect(lamaMenunggu("2026-12-08 10:00:00", start + 125 * 60_000)).toBe("2 jam 5 menit");
		expect(lamaMenunggu("2026-12-08 10:00:00", start + 120 * 60_000)).toBe("2 jam");
		expect(lamaMenunggu("2026-12-08 10:00:00", start + 50 * 3600_000)).toBe("2 hari");
		expect(lamaMenunggu("", start)).toBe("");
		expect(lamaMenunggu("bukan tanggal", start)).toBe("");
	});

	it("takes the oldest check and every nota of a PT/CV sale", () => {
		expect(sejakPaling(SALE)).toBe("2026-12-08 10:00:00");
		expect(invoiceNames(SALE)).toEqual(["SINV-PT-1", "SINV-CV-1"]);
		expect(invoiceNames({ name: "SINV-9" })).toEqual(["SINV-9"]);
		expect(invoiceNames({})).toEqual([]);
	});

	it("matches treasury events by nota or by transfer", () => {
		expect(eventMenyangkut(SALE, { invoices: ["SINV-CV-1"] })).toBe(true);
		expect(eventMenyangkut(SALE, { transfer: "TRF-1" })).toBe(true);
		expect(eventMenyangkut(SALE, { transfer: "TRF-9", invoices: ["SINV-X"] })).toBe(false);
		expect(eventMenyangkut(null, { transfer: "TRF-1" })).toBe(false);
	});

	it("shows the account the customer transferred to", () => {
		expect(rekeningText({ bank: "BCA", nomor: "0011", atas_nama: "PT Maju" })).toBe("BCA · 0011 · a.n. PT Maju");
		expect(rekeningText(null)).toBe("");
	});

	it("refuses a replacement payment below what the customer paid, with the shortfall", () => {
		const fmt = (v) => `Rp ${v}`;
		expect(gantiBlockReason([], 100, fmt)).toBe("Pilih cara bayar dan isi nominalnya.");
		expect(gantiBlockReason([{ mode_of_payment: "", amount: 100 }], 100, fmt)).toMatch(/Pilih cara bayar/);
		expect(
			gantiBlockReason(
				[
					{ mode_of_payment: "Cash", amount: 50 },
					{ mode_of_payment: "", amount: 50 },
				],
				100,
				fmt
			)
		).toMatch(/nominal tanpa cara bayar/);
		expect(gantiBlockReason([{ mode_of_payment: "Cash", amount: 60 }], 100, fmt)).toBe(
			"Kurang Rp 40: pembayaran baru minimal Rp 100, sama dengan yang dibayar customer sebelumnya."
		);
		expect(gantiBlockReason([{ mode_of_payment: "Cash", amount: 100 }], 100, fmt)).toBeNull();
		expect(
			gantiBlockReason(
				[
					{ mode_of_payment: "Cash", amount: 40 },
					{ mode_of_payment: "QRIS", amount: 70 },
				],
				100,
				fmt
			)
		).toBeNull();
	});

	it("lets the payment be replaced only once every transfer of the sale is rejected", () => {
		const fmt = (v) => `Rp ${v}`;
		const ditolak = { keadaan: "ditolak", nominal: 100 };
		expect(gantiTerkunci({ cek: [ditolak, { ...ditolak, nominal: 50 }] }, fmt)).toBeNull();
		expect(gantiTerkunci({ cek: [ditolak, { keadaan: "menunggu", nominal: 50 }] }, fmt)).toMatch(
			/^Transfer Rp 50 lainnya di transaksi ini belum ditolak/
		);
		expect(gantiTerkunci({ cek: [{ keadaan: "menunggu", nominal: 50 }] }, fmt)).toBe("Tidak ada transfer yang ditolak.");
	});

	it("never replaces the payment of a delivery nota (cancel and deliver again)", () => {
		const fmt = (v) => `Rp ${v}`;
		const ditolak = { keadaan: "ditolak", nominal: 100 };
		expect(gantiTerkunci({ jenis: "pengiriman", cek: [ditolak] }, fmt)).toMatch(/Batalkan transaksi ini/);
	});

	it("hides modes treasury must check only while offline (D8)", () => {
		const methods = [{ mode_of_payment: "Cash" }, { mode_of_payment: "Transfer BCA" }];
		expect(modeTersedia(methods, ["Transfer BCA"], false)).toHaveLength(2);
		expect(modeTersedia(methods, ["Transfer BCA"], true)).toEqual([{ mode_of_payment: "Cash" }]);
		expect(modeTersedia(undefined, [], true)).toEqual([]);
	});

	it("blocks finishing offline with a transfer already entered, naming it", () => {
		const entries = [
			{ mode_of_payment: "Cash", amount: 10 },
			{ mode_of_payment: "Transfer BCA", amount: 90 },
		];
		expect(offlineBlockReason(entries, ["Transfer BCA"], false)).toBeNull();
		expect(offlineBlockReason(entries, ["Transfer BCA"], true)).toMatch(/^Transfer BCA tidak bisa dipakai saat offline/);
		expect(offlineBlockReason([{ mode_of_payment: "Transfer BCA", amount: 0 }], ["Transfer BCA"], true)).toBeNull();
	});

	// -- Fase 4: pesanan (Sales Order + DP) and pelunasan (Payment Entry) ------

	const ORDER = {
		doctype: "Sales Order",
		jenis: "pesanan",
		invoices: [{ name: "SO-PT-1" }, { name: "SO-CV-1" }],
		grand_total: 1400000,
		dibayar: 1400000,
		dp_minimal: 1400000,
	};
	const PELUNASAN = {
		doctype: "Payment Entry",
		jenis: "pelunasan",
		invoices: [{ name: "PE-1" }, { name: "PE-2" }],
		dibayar: 1500000,
		tagihan: [
			{ doctype: "Sales Invoice", name: "SINV-COD-1" },
			{ doctype: "Sales Order", name: "SO-PT-1" },
		],
	};

	it("tells nota, pesanan and pelunasan apart, and what to print for each", () => {
		expect([jenisOf(SALE), jenisOf(ORDER), jenisOf({ doctype: "Payment Entry" })]).toEqual([
			"nota",
			"pesanan",
			"pelunasan",
		]);
		expect([doctypeOf(SALE), doctypeOf(ORDER)]).toEqual(["Sales Invoice", "Sales Order"]);
		expect(cetakan(ORDER)).toEqual({ doctype: "Sales Order", names: ["SO-PT-1", "SO-CV-1"] });
		// A payment prints the notas it settled, not the order or the advance.
		expect(cetakan(PELUNASAN)).toEqual({ doctype: "Sales Invoice", names: ["SINV-COD-1"] });
		expect(cetakan({ ...PELUNASAN, tagihan: [] }).names).toEqual([]);
	});

	it("replaces an order's payment with one mode, paid in full", () => {
		const fmt = (v) => `Rp ${v}`;
		const rule = gantiAturan(ORDER);
		expect(rule).toMatchObject({ min: 1400000, max: 1400000, satuCara: true, awal: 1400000 });
		expect(gantiBlockReason([{ mode_of_payment: "Cash", amount: 1400000 }], rule, fmt)).toBeNull();
		expect(gantiBlockReason([{ mode_of_payment: "Cash", amount: 1300000 }], rule, fmt)).toBe(
			"Kurang Rp 100000: pesanan wajib dibayar lunas Rp 1400000."
		);
		expect(gantiBlockReason([{ mode_of_payment: "Cash", amount: 1500000 }], rule, fmt)).toBe(
			"Pembayaran Rp 1500000 melebihi total pesanan Rp 1400000."
		);
		expect(
			gantiBlockReason(
				[
					{ mode_of_payment: "Cash", amount: 1000000 },
					{ mode_of_payment: "QRIS", amount: 400000 },
				],
				rule,
				fmt
			)
		).toMatch(/satu cara bayar/);
	});

	it("replaces a payment of bills only with the same amount", () => {
		const fmt = (v) => `Rp ${v}`;
		const rule = gantiAturan(PELUNASAN);
		expect(gantiBlockReason([{ mode_of_payment: "Cash", amount: 1500000 }], rule, fmt)).toBeNull();
		expect(gantiBlockReason([{ mode_of_payment: "Cash", amount: 1000000 }], rule, fmt)).toMatch(
			/^Nominal harus sama dengan pembayaran sebelumnya, Rp 1500000/
		);
	});

	// -- Pesanan wajib lunas ----------------------------------------------------

	it("asks for the whole order total, with the numbers", () => {
		const fmt = (v) => `Rp ${v}`;
		expect(bayarLunas(1400000, 1400000, fmt)).toEqual({ minimal: 1400000, kurang: 0, reason: null });
		expect(bayarLunas(1400000, 1399999, fmt)).toEqual({
			minimal: 1400000,
			kurang: 1,
			reason: "Pesanan wajib dibayar lunas: total Rp 1400000, diterima Rp 1399999, kurang Rp 1.",
		});
		expect(bayarLunas(1400000, 0, fmt).kurang).toBe(1400000);
		expect(bayarLunas(1400000, 1500000, fmt).reason).toBeNull();
	});
});

describe("uang yang sudah diterima saat batal (Fase 7)", () => {
	const fmt = (v) => `Rp ${v}`;
	it("menjumlah hanya transfer yang Diterima", () => {
		const info = {
			cek: [
				{ status: "Diterima", nominal: 300000 },
				{ status: "Ditolak", nominal: 200000 },
			],
		};
		expect(uangDiterima(info)).toBe(300000);
		expect(batalDiterimaText(info, fmt)).toContain("Rp 300000");
	});
	it("tanpa uang diterima tidak ada kalimat tambahan", () => {
		expect(batalDiterimaText({ cek: [{ status: "Belum dicek", nominal: 1 }] })).toBeNull();
		expect(batalDiterimaText(null)).toBeNull();
	});
});
