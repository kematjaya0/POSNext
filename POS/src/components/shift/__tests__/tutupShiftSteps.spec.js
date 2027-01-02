// @vitest-environment jsdom
import { config, flushPromises, mount } from "@vue/test-utils";
import { beforeEach, describe, expect, it, vi } from "vitest";

const call = vi.fn();
vi.mock("@/utils/apiWrapper", () => ({ call: (...a) => call(...a) }));
vi.mock("frappe-ui", () => ({ FeatherIcon: { template: "<i />" } }));
globalThis.__ = (s, args = []) => String(s).replace(/\{(\d+)\}/g, (_, i) => args[i]);
config.global.mocks = { __: globalThis.__ };

import { buatLabelCompany, hitungKartu } from "@/utils/tutupShift";
import KartuRingkasan from "../KartuRingkasan.vue";
import ShiftSteps from "../ShiftSteps.vue";
import TutupKirim from "../TutupKirim.vue";
import TutupRekap from "../TutupRekap.vue";
import TutupRingkasan from "../TutupRingkasan.vue";

const p = (mode, opening, expected) => ({ mode_of_payment: mode, opening_amount: opening, expected_amount: expected });
const baris = (nota, nominal, extra = {}) => ({
	jam: "08.12", nota, pelanggan: "Budi", jenis: "Penjualan", is_return: 0,
	diterima: nominal, kembalian: 0, nominal, dipakai: 0, keterangan: "", no_referensi: "", status_treasury: "", ...extra,
});
const PT = {
	company: "MAJU JAYA PT",
	payment_reconciliation: [p("Cash", 500000, 6850000), p("Transfer BCA", 0, 7400000)],
	pos_transactions: [{ sales_invoice: "SI-1" }, { sales_invoice: "SI-2" }],
	taxes: [],
	rincian: [
		{
			mode_of_payment: "Cash", is_cash: true, jumlah: 2, total: 6350000, diterima: 6450000, kembalian: 100000, dipakai: 40000,
			baris: [
				baris("SI-1", 6450000, { kembalian: 100000, nominal: 6350000, dipakai: 40000, keterangan: "dipakai bayar nota CV-9 40.000" }),
				baris("SI-R", 0, { jenis: "Retur", is_return: 1, nominal: 0 }),
			],
		},
		{
			mode_of_payment: "Transfer BCA", is_cash: false, jumlah: 1, total: 7400000,
			baris: [baris("SI-2", 7400000, { no_referensi: "TRX-1", status_treasury: "Diterima" })],
		},
	],
};
const CV = {
	company: "BUANA INDAH SENTOSA, CV",
	payment_reconciliation: [p("Cash", 0, 2770000), p("Transfer BCA", 0, 1750000)],
	pos_transactions: [], taxes: [], rincian: [],
};
const DATA = { companies: [PT, CV] };
const label = buatLabelCompany(DATA.companies);
const kartuDari = (data = DATA) => hitungKartu(data.companies, "Cash");
const teks = (w, sel) => w.find(`[data-test="${sel}"]`).text().replace(/\u00a0/g, " ");

beforeEach(() => call.mockReset());

describe("KartuRingkasan", () => {
	const pasang = (props) => mount(KartuRingkasan, { props: { kartu: kartuDari(), labelCompany: label, ...props } });

	it("tiga kartu dengan angka utama dan sub teks", () => {
		const w = pasang();
		expect(teks(w, "kartu-omset-angka")).toContain("18.270.000");
		expect(teks(w, "kartu-omset-sub")).toBe("PT Rp 13.750.000 · CV Rp 4.520.000".replace(/Rp /g, (m) => m));
		expect(teks(w, "kartu-cash-angka")).toContain("9.620.000");
		expect(teks(w, "kartu-cash-sub")).toContain("Saldo awal shift");
		expect(teks(w, "kartu-cash-sub")).toContain("500.000");
		expect(teks(w, "kartu-nontunai-angka")).toContain("9.150.000");
		expect(teks(w, "kartu-nontunai-sub")).toContain("PT");
		expect(w.find('[data-test="kartu-selisih"]').exists()).toBe(false);
		expect(w.text()).not.toMatch(/Selisih|Dihitung/);
	});
	it("kartu omset memakai warna aksen", () => {
		const w = pasang();
		expect(w.find('[data-test="kartu-omset"]').classes()).toContain("bg-[#B83A23]");
	});
	it("hideExpectedAmount: total cash Disembunyikan", () => {
		const w = pasang({ sembunyi: true });
		expect(teks(w, "kartu-cash-angka")).toBe("Disembunyikan");
		expect(w.find('[data-test="kartu-cash-sub"]').exists()).toBe(false);
		expect(w.find('[data-test="kartu-cash"]').text()).not.toMatch(/9\.620|500\.000/);
	});
	it("CV tanpa transaksi tetap tampil Rp 0", () => {
		const kosong = { companies: [PT, { company: "BUANA, CV", payment_reconciliation: [p("Cash", 0, 0)], rincian: [] }] };
		const w = pasang({ kartu: kartuDari(kosong), labelCompany: buatLabelCompany(kosong.companies) });
		expect(teks(w, "kartu-omset-sub")).toContain("CV Rp 0");
	});
});

describe("TutupRingkasan", () => {
	const pasang = (props = {}) =>
		mount(TutupRingkasan, {
			props: { data: DATA, kartu: kartuDari(), cashMode: "Cash", labelCompany: label, ...props },
		});

	it("kartu di atas tabel metode; total tabel = omset", () => {
		const w = pasang();
		expect(w.find('[data-test="kartu-ringkasan"]').exists()).toBe(true);
		const kepala = w.findAll("thead th").map((t) => t.text());
		expect(kepala).toEqual(["Metode pembayaran", "Total PT", "Total CV", "Total keseluruhan"]);
		const total = w.find('[data-test="metode-total"]').text();
		expect(total).toContain("13.750.000");
		expect(total).toContain("4.520.000");
		expect(total).toContain("18.270.000");
		expect(w.find('[data-test="metode-Cash"]').text()).toContain("9.120.000");
	});
	it("tidak ada kotak pembagian PT/CV maupun kartu kembalian", () => {
		const w = pasang();
		expect(w.find("input").exists()).toBe(false);
		expect(w.find('[data-test="kartu-kembalian"]').exists()).toBe(false);
		expect(w.text()).not.toContain("Kembalian ke pelanggan");
	});
	it("blokir transfer tampil di atas dan tabel tertahan di bawah", () => {
		const menunggu = { jumlah: 1, rows: [{ name: "SI-9", customer_name: "Ani", grand_total: 100000 }] };
		const held = { count: 1, rows: [{ invoice: "SI-8", customer: "Dedi", grand_total: 50000, pending_role: "Kepala Toko" }] };
		const w = pasang({ menunggu, held });
		const html = w.html();
		expect(w.find('[data-test="closing-cek-menunggu"]').exists()).toBe(true);
		expect(html.indexOf("closing-cek-menunggu")).toBeLessThan(html.indexOf("kartu-ringkasan"));
		expect(html.indexOf("kartu-ringkasan")).toBeLessThan(html.indexOf('data-test="belum-masuk"'));
		expect(w.find('[data-test="belum-masuk"]').text()).toContain("SI-9");
		expect(w.find('[data-test="belum-masuk"]').text()).toContain("SI-8");
	});
	const baris = (name, keadaan, extra = {}) => ({
		name,
		customer_name: "Ani",
		grand_total: 116000,
		keadaan,
		jenis: "nota",
		invoices: [{ name }],
		cek: [{ transfer: `TRF-${name}`, keadaan, alasan: keadaan === "ditolak" ? "Tidak ada ini" : null }],
		...extra,
	});
	it("blokir menyebut status, nomor TRF, alasan tolak, dan tindakan tiap transaksi", () => {
		const rows = [
			baris("SI-1", "ditolak"),
			baris("SI-2", "menunggu"),
			baris("SI-3", "gagal_terbit", { gagal_terbit: "Stok habis" }),
		];
		const w = pasang({ menunggu: { jumlah: 3, rows } });
		const [ditolak, menunggu, gagal] = w.findAll('[data-test="blokir-baris"]').map((b) => b.text());
		expect(ditolak).toContain("TRF-SI-1: Ditolak (Tidak ada ini)");
		expect(ditolak).toContain("Ganti pembayaran atau batalkan");
		expect(menunggu).toContain("TRF-SI-2: Menunggu");
		expect(menunggu).toContain("Tunggu treasury mengecek");
		expect(gagal).toContain("(Stok habis)");
		expect(gagal).toContain("Terbitkan ulang");
		const blokir = w.find('[data-test="closing-cek-menunggu"]').text();
		expect(blokir).toContain("3 transaksi belum selesai");
		expect(blokir).not.toContain("menerima atau menolak");
		const tabel = w.find('[data-test="belum-masuk"]').text();
		expect(tabel).toContain("Ditolak treasury · menghalangi tutup shift");
		expect(tabel).toContain("Gagal terbit · menghalangi tutup shift");
	});
	it("nota pengiriman yang ditolak: batalkan lalu kirim ulang, bukan ganti cara bayar", () => {
		const w = pasang({ menunggu: { jumlah: 1, rows: [baris("SI-4", "ditolak", { jenis: "pengiriman" })] } });
		const teks = w.find('[data-test="blokir-baris"]').text();
		expect(teks).toContain("kirim ulang");
		expect(teks).not.toContain("Ganti cara bayar");
	});
	const REKENING = [
		{ company: PT.company, amount: 100000, nota_lain: [{ company: CV.company, amount: 50000 }], kembalian: 50000 },
	];
	it("cash di rekening: jumlah yang perlu ditarik, rinciannya, dan total dengan laci", () => {
		const w = pasang({ data: { ...DATA, cash_di_rekening: REKENING } });
		expect(teks(w, "cash-rekening-0")).toContain("Masih di rekening PT, perlu ditarik");
		expect(teks(w, "cash-rekening-0")).toContain("Rp 100.000");
		expect(teks(w, "cash-rekening-0")).toContain("untuk nota CV Rp 50.000 · mengganti kembalian pelanggan Rp 50.000");
		expect(teks(w, "cash-laci")).toContain("9.620.000");
		expect(teks(w, "cash-total")).toContain("9.720.000");
	});
	it("cash di rekening dua company: satu baris per rekening, bagian nol tidak ditulis", () => {
		const data = {
			...DATA,
			cash_di_rekening: [
				{ company: PT.company, amount: 30000, nota_lain: [], kembalian: 30000 },
				{ company: CV.company, amount: 20000, nota_lain: [{ company: PT.company, amount: 20000 }], kembalian: 0 },
			],
		};
		const w = pasang({ data });
		expect(teks(w, "cash-rekening-0")).not.toContain("untuk nota");
		expect(teks(w, "cash-rekening-1")).toContain("rekening CV");
		expect(teks(w, "cash-rekening-1")).not.toContain("kembalian");
		expect(teks(w, "cash-total")).toContain("9.670.000");
	});
	it("cash di rekening tidak muncul bila kosong atau server lama", () => {
		expect(pasang().find('[data-test="cash-di-rekening"]').exists()).toBe(false);
		const w = pasang({ data: { ...DATA, cash_di_rekening: [] } });
		expect(w.find('[data-test="cash-di-rekening"]').exists()).toBe(false);
	});
	it("mode sembunyi: jumlah tarik tampil, isi laci dan total tidak", () => {
		const w = pasang({ sembunyi: true, data: { ...DATA, cash_di_rekening: REKENING } });
		expect(teks(w, "cash-rekening-0")).toContain("100.000");
		expect(w.find('[data-test="cash-laci"]').exists()).toBe(false);
		expect(w.find('[data-test="cash-total"]').exists()).toBe(false);
	});
	it("tanpa transaksi tertahan: tabel tertahan tidak muncul", () => {
		expect(pasang().find('[data-test="belum-masuk"]').exists()).toBe(false);
	});
	const COD_PENDING = {
		jumlah: 1,
		total: 250000,
		rows: [
			{
				name: "PB-1",
				sales_invoice: "SI-COD-1",
				customer_name: "Toko Ani",
				company: PT.company,
				courier: "Agus",
				uang_diterima: 250000,
			},
		],
	};
	it("indikator kiriman COD belum disetor tampil di atas kartu ringkasan", () => {
		const w = pasang({ codPending: COD_PENDING });
		const indikator = w.find('[data-test="closing-cod-pending"]');
		expect(indikator.exists()).toBe(true);
		expect(indikator.text()).toContain("1 kiriman COD belum menyetor uang");
		expect(indikator.text()).toContain("belum masuk laci shift ini");
		expect(teks(w, "cod-total")).toContain("250.000");
		expect(teks(w, "cod-row")).toContain("SI-COD-1");
		expect(teks(w, "cod-row")).toContain("Toko Ani");
		expect(teks(w, "cod-row")).toContain("Petugas: Agus");
		expect(teks(w, "cod-row")).toContain("PT");
		expect(w.html().indexOf("closing-cod-pending")).toBeLessThan(w.html().indexOf("kartu-ringkasan"));
	});
	it("indikator kiriman COD tidak muncul bila tidak ada yang tertunda", () => {
		expect(pasang().find('[data-test="closing-cod-pending"]').exists()).toBe(false);
		expect(pasang({ codPending: { jumlah: 0, total: 0, rows: [] } }).find('[data-test="closing-cod-pending"]').exists()).toBe(false);
	});
	it("mode sembunyi: tidak membocorkan total cash di kartu", () => {
		const w = pasang({ sembunyi: true });
		expect(w.find('[data-test="kartu-cash"]').text()).not.toMatch(/\d/);
	});
});

describe("TutupRekap", () => {
	const pasang = () => mount(TutupRekap, { props: { data: DATA, kartu: kartuDari(), labelCompany: label } });

	it("dua sub-tab dengan total company di label", () => {
		const w = pasang();
		expect(w.find('[data-test="rekap-tab-0"]').text()).toContain("PT");
		expect(w.find('[data-test="rekap-tab-0"]').text()).toContain("13.750.000");
		expect(w.find('[data-test="rekap-tab-1"]').text()).toContain("4.520.000");
		expect(w.find('[data-test="rekap-tab-0"]').attributes("aria-selected")).toBe("true");
	});
	it("grup per metode: tunai terbuka, transfer tertutup, kembalian dan catatan pindahan tetap tampil", () => {
		const w = pasang();
		const tunai = w.find('[data-test="rincian-0-Cash"]');
		const transfer = w.find('[data-test="rincian-0-Transfer BCA"]');
		expect(tunai.attributes("open")).toBeDefined();
		expect(transfer.attributes("open")).toBeUndefined();
		expect(tunai.text()).toContain("2 transaksi");
		expect(tunai.text()).toContain("dipakai bayar nota lain");
		expect(tunai.find('[data-test="keterangan-pindah"]').text()).toContain("CV-9");
		expect(tunai.text()).toContain("Retur");
		expect(transfer.text()).toContain("semua diterima treasury");
		expect(transfer.text()).toContain("TRX-1");
	});
	it("bar total per company; pindah ke tab CV", async () => {
		const w = pasang();
		expect(w.find('[data-test="rekap-panel-0"] [data-test="rekap-total"]').text()).toContain("13.750.000");
		await w.find('[data-test="rekap-tab-1"]').trigger("click");
		expect(w.find('[data-test="rekap-tab-1"]').attributes("aria-selected")).toBe("true");
		expect(w.find('[data-test="rekap-panel-1"]').isVisible()).toBe(true);
		expect(w.find('[data-test="rekap-panel-0"]').isVisible()).toBe(false);
	});
	it("company tanpa transaksi: pesan kosong dengan nama company, bar total tetap", async () => {
		const w = pasang();
		await w.find('[data-test="rekap-tab-1"]').trigger("click");
		expect(w.find('[data-test="rekap-kosong"]').text()).toContain("CV");
		expect(w.find('[data-test="rekap-panel-1"] [data-test="rekap-total"]').exists()).toBe(true);
	});
});

describe("ShiftSteps (3 langkah)", () => {
	const steps = [
		{ key: "ringkasan", label: "Ringkasan", sub: "2 nota" },
		{ key: "rekap", label: "Rekap", sub: "PT · CV" },
		{ key: "kirim", label: "Setujui & kirim", sub: "PIN Kepala Toko" },
	];
	it("tiga tombol; langkah di depan maxStep nonaktif dengan alasan", () => {
		const w = mount(ShiftSteps, { props: { steps, current: 0, maxStep: 0 } });
		expect(w.findAll("button")).toHaveLength(3);
		expect(w.find('[data-test="step-1"]').attributes("disabled")).toBeDefined();
		expect(w.find('[data-test="step-1"]').attributes("title")).toContain("Lanjut");
		expect(w.text()).not.toMatch(/Selisih/);
	});
	it("mengirim pilihan langkah yang boleh", async () => {
		const w = mount(ShiftSteps, { props: { steps, current: 0, maxStep: 2 } });
		await w.find('[data-test="step-2"]').trigger("click");
		expect(w.emitted("pilih")[0]).toEqual([2]);
	});
});

describe("TutupKirim", () => {
	const pasang = (props = {}) => {
		call.mockImplementation(async (url = "") => {
			if (url.endsWith("penyetuju")) return { penyetuju: [{ user: "kt@x", full_name: "Kepala" }], pin_length: 4 };
			if (url.endsWith("status_permohonan")) return { status: "" };
			return {};
		});
		return mount(TutupKirim, {
			props: {
				openingShift: "S-1", totalTunai: 9620000,
				kartu: kartuDari(), labelCompany: label, ...props,
			},
		});
	};

	it("kartu yang sama dan persetujuan Kepala Toko; tanpa catatan selisih dan tombol hitung ulang", async () => {
		const w = pasang({
			codPending: {
				jumlah: 1,
				total: 250000,
				rows: [{ name: "PB-1", sales_invoice: "SI-COD-1", customer_name: "Toko Ani", company: PT.company, courier: "Agus", uang_diterima: 250000 }],
			},
		});
		await flushPromises();
		expect(w.find('[data-test="closing-cod-pending"]').exists()).toBe(true);
		expect(w.find('[data-test="kartu-ringkasan"]').exists()).toBe(true);
		expect(teks(w, "kartu-omset-angka")).toContain("18.270.000");
		expect(w.find("textarea").exists()).toBe(false);
		expect(w.find('[data-test="hitung-ulang"]').exists()).toBe(false);
		expect(w.text()).not.toMatch(/selisih|hitung ulang/i);
		expect(w.text()).toContain("Persetujuan Kepala Toko");
		expect(w.find('[data-test="pin"]').exists()).toBe(true);
		expect(w.find('[data-test="blok-hp"]').exists()).toBe(true);
	});
	it("tombol PIN dan Kirim ke HP nonaktif disertai alasan", async () => {
		const w = pasang({ alasanHp: "Tunggu 1 transfer selesai dicek treasury" });
		await flushPromises();
		expect(w.find('[data-test="tombol-pin"]').attributes("disabled")).toBeDefined();
		expect(w.text()).toContain("Ketik 4 angka PIN");
		expect(w.find('[data-test="kirim-hp"]').attributes("disabled")).toBeDefined();
		expect(teks(w, "alasan-hp")).toBe("Tunggu 1 transfer selesai dicek treasury");
	});
	it("mode sembunyi: kartu tidak menampilkan nominal seharusnya", async () => {
		const w = pasang({ sembunyi: true });
		await flushPromises();
		expect(teks(w, "kartu-cash-angka")).toBe("Disembunyikan");
	});
	// Layar dengan satu permohonan Menunggu; `ubah` mengganti jawaban server lalu menunggu polling.
	const pasangMenunggu = async () => {
		let status = { status: "Menunggu", total_tunai: 9620000 };
		call.mockImplementation(async (url = "") => {
			if (url.endsWith("penyetuju")) return { penyetuju: [{ user: "kt@x", full_name: "Kepala" }], pin_length: 4 };
			if (url.endsWith("status_permohonan")) return status;
			if (url.endsWith("batalkan_permohonan")) return (status = { status: "Dibatalkan", alasan: "Dibatalkan kasir." });
			return {};
		});
		const w = mount(TutupKirim, {
			props: { openingShift: "S-1", totalTunai: 9620000, kartu: kartuDari(), labelCompany: label },
		});
		await flushPromises();
		const ubah = async (baru) => {
			status = baru;
			vi.advanceTimersByTime(4000);
			await flushPromises();
		};
		return { w, ubah };
	};
	it("ditolak dari HP saat menunggu: alasan tampil di sini dan bisa kirim lagi", async () => {
		vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"] });
		const { w, ubah } = await pasangMenunggu();
		await ubah({ status: "Ditolak", alasan: "Setor dulu ke brankas", diputuskan_oleh_nama: "Kepala" });
		expect(teks(w, "hp-ditolak")).toBe("Ditolak Kepala: Setor dulu ke brankas");
		expect(w.find('[data-test="kirim-hp"]').attributes("disabled")).toBeUndefined();
		expect(w.emitted("data-berubah")).toBeUndefined();
		vi.useRealTimers();
	});
	it("dibatalkan server karena transaksi baru: minta angka terbaru sekali", async () => {
		vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"] });
		const { w, ubah } = await pasangMenunggu();
		await ubah({ status: "Dibatalkan", alasan: "Ada transaksi baru di shift ini." });
		await ubah({ status: "Dibatalkan", alasan: "Ada transaksi baru di shift ini." });
		expect(w.emitted("data-berubah")).toHaveLength(1);
		expect(teks(w, "hp-dibatalkan")).toContain("transaksi baru");
		vi.useRealTimers();
	});
	it("total berubah saat permohonan jalan: permohonan dibatalkan; total sama: tidak", async () => {
		const { w } = await pasangMenunggu();
		await w.setProps({ totalTunai: 9620000.001 });
		await flushPromises();
		expect(call.mock.calls.some(([u]) => u.endsWith("batalkan_permohonan"))).toBe(false);
		await w.setProps({ totalTunai: 9700000 });
		await flushPromises();
		expect(call.mock.calls.some(([u]) => u.endsWith("batalkan_permohonan"))).toBe(true);
		expect(teks(w, "hp-dibatalkan")).toContain("Angka berubah");
	});
	it("kirim ke HP hanya membawa shift dan total; gagal = alasan tampil dan angka dimuat ulang", async () => {
		const w = pasang();
		await flushPromises();
		await w.find('[data-test="kirim-hp"]').trigger("click");
		await flushPromises();
		const ajukan = call.mock.calls.find(([u]) => u.endsWith("ajukan_hp"));
		expect(ajukan[1]).toEqual({ opening_shift: "S-1", total_tunai: 9620000 });
		call.mockImplementation(async (url = "") => {
			if (url.endsWith("ajukan_hp")) throw new Error("Angka tutup shift sudah berubah");
			return {};
		});
		await w.find('[data-test="kirim-hp"]').trigger("click");
		await flushPromises();
		expect(teks(w, "hp-galat")).toContain("sudah berubah");
		expect(w.emitted("data-berubah")).toHaveLength(1);
	});
	it("permohonan HP ditolak: alasan penolak tampil", async () => {
		call.mockImplementation(async (url = "") => {
			if (url.endsWith("penyetuju")) return { penyetuju: [], pin_length: 4 };
			if (url.endsWith("status_permohonan")) return { status: "Ditolak", alasan: "Hitung ulang", diputuskan_oleh_nama: "Kepala" };
			return {};
		});
		const w = mount(TutupKirim, {
			props: { openingShift: "S-1", totalTunai: 1, kartu: kartuDari(), labelCompany: label },
		});
		await flushPromises();
		expect(teks(w, "hp-ditolak")).toContain("Hitung ulang");
		expect(teks(w, "tanpa-penyetuju")).toContain("belum punya Kepala Toko");
	});
});
