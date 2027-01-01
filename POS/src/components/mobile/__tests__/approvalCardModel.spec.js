import { describe, expect, it, vi } from "vitest"
vi.mock("@/utils/apiWrapper", () => ({ call: vi.fn() }))

globalThis.__ = (s, args = []) => String(s).replace(/\{(\d+)\}/g, (_, i) => args[i])

import { buildCard, JENIS_KEYS, rincianLines, sisaWaktu, waktuLalu } from "@/components/mobile/approvals/approvalCardModel"

const NOW = new Date("2026-12-14T12:00:00")

const ROWS = {
	tuang_tinta: {
		name: "TUA-1", brand: "PROPAN", cabang: "Utama", status: "Baru", posting_date: "2026-12-14", posting_time: "11:30:00",
		diajukan_oleh: "Siti", warehouse: "W1", gudang: "Gudang Tinta",
		tinta: [{ item_code: "A", item_name: "TINTA PROPAN BLUE", qty_kemasan: 2, uom: "Botol" }],
		foto: ["/files/a.jpg"], bisa_setujui: true, bisa_batal: true, perlu_alasan: false,
	},
	opname_kanister: {
		name: "OPK-1", brand: "PROPAN", cabang: "Utama", posting_date: "2026-12-14", posting_time: "10:00:00", diajukan_oleh: "Siti",
		tinta: [{ item_code: "A", item_name: "TINTA PROPAN BLUE", sisa_ml: 1250.5 }], foto: [], bisa_setujui: true,
	},
	batal_nota: {
		name: "BTN-1", creation: "2026-12-14 11:00:00", cabang: "Utama", kasir: "Dewi", alasan: "Salah input", keterangan: "Detail keterangan",
		nota: [{ name: "N1", company: "PT", customer_name: "CV Abadi", grand_total: 4875000 }, { name: "N2", company: "CV", customer_name: "CV Abadi", grand_total: 125000 }],
		barang: [{ item_name: "Cat", qty: 12, uom: "Pail", stok_komputer: 4, stock_uom: "Pail" }],
		total_tunai: 2000000, total_non_tunai: 3000000, perlu_pilihan_dana: true, foto: [],
	},
	dana_batal: {
		name: "T1", asal: "T1", creation: "2026-12-14 09:00:00", cabang: "Utama", kasir: "Dewi", customer_name: "Toko Sinar", total: 15250000, keterangan: "Barang kosong",
		uang: [{ payment_entry: "P1", company: "PT", mode_of_payment: "Transfer BCA", amount: 15250000 }],
	},
	tutup_so: {
		name: "G-1", kode_grup: "G-1", customer: "C1", customer_name: "Toko Sinar", cabang: "Utama", alasan: "Barang tidak ada lagi",
		diajukan_oleh: "Dewi", diajukan_pada: "2026-12-14 10:00:00", sisa_uang_muka: 400000, perlu_pilihan_dana: true,
		orders: [{ name: "SO-1", company: "PT", grand_total: 1000000 }, { name: "SO-2", company: "CV", grand_total: 250000 }],
		barang: [{ item_name: "Cat", uom: "Pail", qty: 5, terkirim: 3, sisa: 2 }],
	},
	tutup_shift: {
		name: "SHIFT-1", opening_shift: "SHIFT-1", kasir: "rina@x.id", kasir_nama: "Rina", pos_profile: "Toko Pusat",
		diajukan_pada: "2026-12-19 16:05:00", total_tunai: 9620000,
		omset: 18270000, saldo_awal: 500000,
		metode: [
			{ mode: "Cash", is_cash: true, seharusnya: 9620000, company: [{ company: "MAJU JAYA PT", nominal: 6350000 }, { company: "BUANA, CV", nominal: 2770000 }] },
			{ mode: "Transfer BCA", is_cash: false, seharusnya: 9150000, company: [{ company: "MAJU JAYA PT", nominal: 7400000 }, { company: "BUANA, CV", nominal: 1750000 }] },
		],
		per_company: [{ company: "MAJU JAYA PT", tunai_seharusnya: 6850000, omset: 13750000 }, { company: "BUANA, CV", tunai_seharusnya: 2770000, omset: 4520000 }],
		cadangan: false,
	},
	shift_otomatis: {
		name: "CLO-1", opening_shift: "SHIFT-1", kasir_nama: "Rina", pos_profile: "Toko Pusat",
		dibuka: "2026-12-31 08:00:00", ditutup: "2027-01-01 00:00:05", omset: 1000000, tunai: 900000,
		tunai_belum_selesai: 0, belum_selesai: [],
	},
	referensi_dobel: {
		name: "TRF-1", creation: "2026-12-14 11:50:00", cabang: "Utama", kasir: "Dewi", customer_name: "Sumber", total: 3250000, no_referensi: "BCA123",
		dokumen: ["SO-1", "N-2"], pesan: "No. referensi sudah dipakai", catatan_kasir: "bukti ada", transfer_lama: "TRF-0", status_lama: "Diterima",
	},
	approval_penjualan: {
		name: "SAR-1", sales_docname: "N-30", customer: "CV Abadi", cabang: "Utama", creation: "2026-12-14 11:55:00",
		requested_by_name: "Dewi", requested_by_role: "Kasir", max_discount_percent: 12.5, grand_total: 18750000, seconds_left: 540, item_count: 5,
		item_preview: [{ item_code: "A", item_name: "Cat", qty: 12, uom: "Pail" }],
	},
}

describe("approvalCardModel", () => {
	it("covers every jenis the server sends", () => {
		expect(JENIS_KEYS.sort()).toEqual(Object.keys(ROWS).sort())
	})

	it("tuang_tinta: title, subject, count, meta, tinta lines, foto, both actions", () => {
		const c = buildCard("tuang_tinta", ROWS.tuang_tinta)
		expect(c.title).toBe("Tuang tinta")
		expect(c.subject).toBe("PROPAN")
		expect(c.amountText).toBe("1 tinta")
		expect(c.meta).toBe("Siti · Utama")
		expect(c.snippet).toBe("BLUE 2 Botol")
		expect(c.sections[0].lines[0]).toEqual({ title: "BLUE", right: "2 Botol" })
		expect(c.fotos).toEqual(["/files/a.jpg"])
		expect(c.videos).toEqual([])
		const baru = buildCard("tuang_tinta", { ...ROWS.tuang_tinta, foto: [], video: ["/private/files/a.mp4"] })
		expect(baru.videos).toEqual(["/private/files/a.mp4"])
		expect(c.facts.map((f) => f.label)).toEqual(["Cabang", "Diajukan oleh", "Waktu", "No. dokumen", "Dari gudang"])
		expect(c.approve.label).toBe("Setujui")
		expect(c.reject).toMatchObject({ label: "Batalkan", required: false, confirmLabel: "Batalkan permohonan" })
	})

	it("tuang_tinta already approved: only Batalkan, reason required, stock wording", () => {
		const c = buildCard("tuang_tinta", { ...ROWS.tuang_tinta, status: "Disetujui", diputuskan_oleh: "Agus", bisa_setujui: false, perlu_alasan: true, alasan_batal: "salah" })
		expect(c.approve).toBeNull()
		expect(c.reject).toMatchObject({ required: true, confirmLabel: "Batalkan & kembalikan stok" })
		expect(c.chips).toEqual([{ text: "Disetujui", tone: "ok" }])
		expect(c.facts.find((f) => f.label === "Keputusan").value).toBe("Disetujui Agus")
		expect(c.paragraphs[0].text).toBe("Alasan: salah")
	})

	it("opname_kanister: ml lines, Periksa flow flag, notice when the server forbids deciding", () => {
		const c = buildCard("opname_kanister", ROWS.opname_kanister)
		expect(c.subject).toBe("PROPAN")
		expect(c.sections[0].lines[0].right).toBe("1.250,5 ml")
		expect(c.opname).toBe(true)
		expect(c.reject.required).toBe(true)
		const x = buildCard("opname_kanister", { ...ROWS.opname_kanister, bisa_setujui: false, alasan_tidak_bisa: "Diajukan sendiri" })
		expect(x.approve).toBeNull()
		expect(x.reject).toBeNull()
		expect(x.notice).toEqual({ text: "Diajukan sendiri", tone: "danger" })
	})

	it("batal_nota: amount is the sum of the invoices, choice needed, nota and barang sections", () => {
		const c = buildCard("batal_nota", ROWS.batal_nota)
		expect(c.title).toBe("Batal nota")
		expect(c.subject).toBe("CV Abadi (+1 nota)")
		expect(c.amount).toBe(5000000)
		expect(c.snippet).toBe("Salah input")
		expect(c.choice).toBe(true)
		expect(c.choiceAmount).toBe("Rp 3.000.000")
		expect(c.sections.map((s) => s.title)).toEqual(["Nota", "Barang"])
		expect(c.sections[1].lines[0]).toMatchObject({ sub: "Terjual 12 Pail", right: "Stok komputer 4 Pail" })
		expect(c.paragraphs[0].text).toBe("Detail keterangan")
		expect(c.confirmApprove.title).toBe("Batalkan nota N1, N2?")
		expect(c.reject.required).toBe(true)
		expect(c.facts.find((f) => f.label === "Tunai").value).toBe("Rp 2.000.000")
	})

	it("batal_nota without transfer money needs no choice", () => {
		const c = buildCard("batal_nota", { ...ROWS.batal_nota, total_non_tunai: 0, perlu_pilihan_dana: false })
		expect(c.choice).toBe(false)
		expect(c.chips).toEqual([])
	})

	it("dana_batal: single decision with a mandatory choice, no reject", () => {
		const c = buildCard("dana_batal", ROWS.dana_batal)
		expect(c.subject).toBe("Toko Sinar")
		expect(c.amount).toBe(15250000)
		expect(c.choice).toBe(true)
		expect(c.reject).toBeNull()
		expect(c.approve.label).toBe("Simpan keputusan")
		expect(c.sections[0].lines[0]).toEqual({ title: "Transfer BCA", sub: "PT", right: "Rp 15.250.000" })
	})

	it("tutup_so: grup PT+CV jadi satu kartu, sisa barang, pilihan dana, alasan tolak wajib", () => {
		const c = buildCard("tutup_so", ROWS.tutup_so)
		expect(c.id).toBe("G-1")
		expect(c.title).toBe("Tutup SO")
		expect(c.subject).toBe("Toko Sinar")
		expect(c.amount).toBe(1250000)
		expect(c.snippet).toBe("Barang tidak ada lagi")
		expect(c.choice).toBe(true)
		expect(c.choiceAmount).toBe("Rp 400.000")
		expect(c.sections.map((s) => s.title)).toEqual(["Sales Order", "Barang"])
		expect(c.sections[1].lines[0]).toMatchObject({ sub: "Pesan 5 · terkirim 3 Pail", right: "Sisa 2 Pail" })
		expect(c.confirmApprove.title).toBe("Tutup pesanan G-1?")
		expect(c.reject.required).toBe(true)
	})

	it("tutup_shift: omset, total cash akhir, non tunai, rincian per metode; tanpa selisih", () => {
		const c = buildCard("tutup_shift", ROWS.tutup_shift)
		expect(c.id).toBe("SHIFT-1")
		expect(c.subject).toContain("Rina")
		expect(c.amount).toBe(18270000)
		expect(c.snippet).toContain("9.620.000")
		expect(c.chips).toEqual([])
		expect(JSON.stringify(c)).not.toMatch(/hitung ulang|Dihitung/i)
		expect(c.kartu.map((k) => k.key)).toEqual(["omset", "cash", "nontunai"])
		const [omset, cash, nontunai] = c.kartu
		expect(omset).toMatchObject({ tone: "emphasis" })
		expect(omset.value).toContain("18.270.000")
		expect(omset.sub).toContain("PT")
		expect(omset.sub).toContain("CV")
		expect(cash.value).toContain("9.620.000")
		expect(cash.sub).toContain("500.000")
		expect(nontunai.value).toContain("9.150.000")
		expect(nontunai.sub).toContain("7.400.000")
		const rincian = c.sections[0]
		expect(rincian.collapsible).toBe(true)
		expect(rincian.lines.map((l) => l.title)).toEqual(["Cash", "Transfer BCA"])
		expect(rincian.lines[0].sub).toContain("PT")
		expect(rincian.lines[0].sub).toContain("CV")
		expect(rincian.lines[0].right).toContain("9.120.000")
		expect(c.approve.label).toBe("Setujui")
		expect(c.reject).toMatchObject({ label: "Tolak", required: true })
	})

	it("tutup_shift server lama tanpa omset/company: omset dihitung dari metode, tanpa error", () => {
		const { omset, saldo_awal, per_company, ...lama } = ROWS.tutup_shift
		const c = buildCard("tutup_shift", { ...lama, metode: lama.metode.map(({ company, ...m }) => m) })
		expect(c.kartu).toHaveLength(3)
		expect(c.amount).toBe(0)
	})

	it("tutup_shift penyetuju cadangan ditandai", () => {
		const c = buildCard("tutup_shift", { ...ROWS.tutup_shift, cadangan: true })
		expect(c.chips).toEqual([{ text: "Penyetuju cadangan", tone: "warn" }])
	})

	it("tutup_so tanpa sisa uang muka tidak meminta pilihan dana", () => {
		const c = buildCard("tutup_so", { ...ROWS.tutup_so, sisa_uang_muka: 0, perlu_pilihan_dana: false })
		expect(c.choice).toBe(false)
		expect(c.chips).toEqual([])
	})

	it("referensi_dobel: message, kasir note, previous transfer, reason required", () => {
		const c = buildCard("referensi_dobel", ROWS.referensi_dobel)
		expect(c.amount).toBe(3250000)
		expect(c.paragraphs.map((p) => p.text)).toEqual(["No. referensi sudah dipakai", "Catatan kasir: bukti ada"])
		expect(c.facts.find((f) => f.label === "Transfer sebelumnya").value).toBe("TRF-0 · Diterima")
		expect(c.facts.find((f) => f.label === "Dokumen").value).toBe("SO-1, N-2")
		expect(c.reject).toMatchObject({ required: true, confirmLabel: "Tolak transfer" })
	})

	it("approval_penjualan: amount, discount, urgency chip, price lines come later", () => {
		const c = buildCard("approval_penjualan", ROWS.approval_penjualan)
		expect(c.subject).toBe("CV Abadi")
		expect(c.amount).toBe(18750000)
		expect(c.meta).toBe("Dewi (Kasir) · Utama")
		expect(c.snippet).toBe("Diskon tertinggi 12,5% · 5 barang")
		expect(c.chips).toEqual([{ text: "Sisa 9 menit", tone: "warn" }])
		expect(c.rincian).toBe(true)
		expect(c.sections[0].lines.at(-1).title).toBe("+4 barang lain")
		expect(sisaWaktu({ seconds_left: -5 })).toEqual({ text: "Waktu habis", expired: true })
		expect(sisaWaktu({ seconds_left: null })).toEqual({ text: "", expired: false })
	})

	it("approval_penjualan: goods from another branch say so, with where and why", () => {
		const asal = { ambil_cabang_lain: 1, gudang_asal: "SUDIRMAN - MJP", alasan_cabang_lain: "Dekat customer" }
		const row = {
			...ROWS.approval_penjualan,
			jumlah_cabang_lain: 1,
			max_discount_percent: 0,
			item_preview: [{ item_code: "A", item_name: "Cat", qty: 2, uom: "Pail", ...asal }],
		}
		const c = buildCard("approval_penjualan", row)
		expect(c.title).toBe("Ambil dari cabang lain, stok sendiri cukup")
		expect(c.snippet).toBe("5 barang")
		expect(c.sections[0].lines[0].note).toBe("Dari SUDIRMAN - MJP: Dekat customer")
		expect(buildCard("approval_penjualan", { ...row, max_discount_percent: 5 }).title).toBe("Diskon dan ambil dari cabang lain")
		expect(buildCard("approval_penjualan", ROWS.approval_penjualan).title).toBe("Diskon perlu persetujuan")
		expect(rincianLines([{ item_name: "Cat", qty: 2, uom: "Pail", reason: "other_branch", ...asal }])[0].note).toBe("Dari SUDIRMAN - MJP: Dekat customer")
	})

	it("rincianLines compares normal and sold price", () => {
		const [l] = rincianLines([{ item_name: "Cat", qty: 2, uom: "Pail", sell_price: 100000, rate: 90000, discount_percent: 10, reason: "proyek" }])
		expect(l).toMatchObject({ title: "Cat", sub: "2 Pail · normal Rp 100.000, jual Rp 90.000", right: "10%", tone: "danger", note: "proyek" })
	})

	it("sparse rows never throw and keep sane defaults", () => {
		for (const key of JENIS_KEYS) {
			const c = buildCard(key, { name: "X" })
			expect(c.id).toBe("X")
			expect(Array.isArray(c.chips)).toBe(true)
			expect(Array.isArray(c.sections)).toBe(true)
			expect(c.meta).toBe("")
		}
		expect(buildCard("batal_nota", { name: "X" }).amount).toBe(0)
		expect(buildCard("nope", { name: "X" }).title).toBe("nope")
		expect(buildCard("tuang_tinta", null).id).toBeUndefined()
	})

	it("waktuLalu", () => {
		expect(waktuLalu("2026-12-14 11:59:30", NOW)).toBe("Baru saja")
		expect(waktuLalu("2026-12-14 11:55:00", NOW)).toBe("5 mnt lalu")
		expect(waktuLalu("2026-12-14 09:00:00", NOW)).toBe("3 jam lalu")
		expect(waktuLalu("2026-12-13 08:00:00", NOW)).toBe("Kemarin")
		expect(waktuLalu("2026-12-10 08:00:00", NOW)).toBe("4 hari lalu")
		expect(waktuLalu("2026-11-01 08:00:00", NOW)).toBe("1 Nov")
		expect(waktuLalu("", NOW)).toBe("")
	})
})

describe("nota serupa di kartu persetujuan HP", () => {
	const serupa = [{ name: "TX-1", jam: "11:16", status: "Sudah terbit" }];
	const teks =
		"Kemungkinan nota ganda: TX-1 pukul 11:16, Sudah terbit. Pastikan ke kasir sebelum menyetujui.";

	it("memberi peringatan, tanda di kartu, dan konfirmasi sebelum menyetujui", () => {
		const card = buildCard("approval_penjualan", { ...ROWS.approval_penjualan, nota_serupa: serupa });
		expect(card.notice).toEqual({ text: teks, tone: "warn" });
		expect(card.chips.map((chip) => chip.text)).toContain("Mungkin nota ganda");
		expect(card.confirmApprove).toMatchObject({
			message: teks,
			label: "Tetap setujui",
			cancelLabel: "Kembali",
		});
	});

	it("tanpa nota serupa alurnya tetap seperti biasa", () => {
		const card = buildCard("approval_penjualan", { ...ROWS.approval_penjualan, nota_serupa: [] });
		expect(card.notice).toBeNull();
		expect(card.confirmApprove).toBeNull();
		expect(card.chips.map((chip) => chip.text)).not.toContain("Mungkin nota ganda");
	});
});
