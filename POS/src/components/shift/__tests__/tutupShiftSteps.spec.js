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
import TutupHitung from "../TutupHitung.vue";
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
const kartuDari = (total, data = DATA) => hitungKartu(data.companies, "Cash", total);
const teks = (w, sel) => w.find(`[data-test="${sel}"]`).text().replace(/\u00a0/g, " ");

beforeEach(() => call.mockReset());

describe("KartuRingkasan", () => {
	const pasang = (props) => mount(KartuRingkasan, { props: { kartu: kartuDari(9600000), labelCompany: label, ...props } });

	it("empat kartu dengan angka utama dan sub teks", () => {
		const w = pasang();
		expect(teks(w, "kartu-omset-angka")).toContain("18.270.000");
		expect(teks(w, "kartu-omset-sub")).toBe("PT Rp 13.750.000 · CV Rp 4.520.000".replace(/Rp /g, (m) => m));
		expect(teks(w, "kartu-cash-angka")).toContain("9.620.000");
		expect(teks(w, "kartu-cash-sub")).toContain("Saldo awal shift");
		expect(teks(w, "kartu-cash-sub")).toContain("500.000");
		expect(teks(w, "kartu-nontunai-angka")).toContain("9.150.000");
		expect(teks(w, "kartu-nontunai-sub")).toContain("PT");
		expect(teks(w, "kartu-selisih-angka")).toContain("-");
		expect(teks(w, "kartu-selisih-angka")).toContain("20.000");
		expect(teks(w, "kartu-selisih-sub")).toContain("Dihitung");
		expect(teks(w, "kartu-selisih-sub")).toContain("9.600.000");
		expect(teks(w, "kartu-selisih-sub")).toContain("9.620.000");
	});
	it("kartu omset memakai warna aksen dan selisih negatif merah", () => {
		const w = pasang();
		expect(w.find('[data-test="kartu-omset"]').classes()).toContain("bg-[#B83A23]");
		expect(w.find('[data-test="kartu-selisih"]').classes()).toContain("bg-[#FDF1EE]");
		expect(w.find('[data-test="kartu-selisih-angka"]').classes()).toContain("text-[#B42318]");
	});
	it("tanpa selisih: hijau dan kartu putih", () => {
		const w = pasang({ kartu: kartuDari(9620000) });
		expect(w.find('[data-test="kartu-selisih"]').classes()).not.toContain("bg-[#FDF1EE]");
		expect(w.find('[data-test="kartu-selisih-angka"]').classes()).toContain("text-[#067647]");
	});
	it("hideExpectedAmount: total cash Disembunyikan, selisih tanpa nominal", () => {
		const w = pasang({ sembunyi: true });
		expect(teks(w, "kartu-cash-angka")).toBe("Disembunyikan");
		expect(w.find('[data-test="kartu-cash-sub"]').exists()).toBe(false);
		expect(teks(w, "kartu-selisih-angka")).toBe("Ada selisih");
		expect(teks(w, "kartu-selisih-sub")).not.toMatch(/\d/);
		expect(w.find('[data-test="kartu-cash"]').text()).not.toMatch(/9\.620|500\.000/);
		expect(w.find('[data-test="kartu-selisih"]').text()).not.toMatch(/20\.000|9\.6/);
	});
	it("hideExpectedAmount tanpa selisih", () => {
		const w = pasang({ sembunyi: true, kartu: kartuDari(9620000) });
		expect(teks(w, "kartu-selisih-angka")).toBe("Tidak ada selisih");
	});
	it("CV tanpa transaksi tetap tampil Rp 0", () => {
		const kosong = { companies: [PT, { company: "BUANA, CV", payment_reconciliation: [p("Cash", 0, 0)], rincian: [] }] };
		const w = pasang({ kartu: kartuDari(6850000, kosong), labelCompany: buatLabelCompany(kosong.companies) });
		expect(teks(w, "kartu-omset-sub")).toContain("CV Rp 0");
	});
});

describe("TutupRingkasan", () => {
	const pasang = (props = {}) =>
		mount(TutupRingkasan, {
			props: { data: DATA, kartu: kartuDari(9600000), cashMode: "Cash", labelCompany: label, ...props },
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
	it("tanpa transaksi tertahan: tabel tertahan tidak muncul", () => {
		expect(pasang().find('[data-test="belum-masuk"]').exists()).toBe(false);
	});
	it("mode sembunyi: tidak membocorkan total cash di kartu", () => {
		const w = pasang({ sembunyi: true });
		expect(w.find('[data-test="kartu-cash"]').text()).not.toMatch(/\d/);
	});
});

describe("TutupRekap", () => {
	const pasang = () => mount(TutupRekap, { props: { data: DATA, kartu: kartuDari(9600000), labelCompany: label } });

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

describe("TutupHitung (langkah 1)", () => {
	it("tidak membocorkan angka seharusnya", () => {
		const w = mount(TutupHitung, { props: { modelValue: "", held: { count: 0, total: 0 }, urutan: "PT" } });
		expect(w.text()).not.toMatch(/\d{1,3}(\.\d{3})+/);
		expect(w.find("[data-test='step-hitung']").text()).toContain("Angka seharusnya baru tampil di langkah berikutnya");
	});
});

describe("TutupHitung: alasan hitung ulang dari HP Kepala Toko", () => {
	it("menampilkan nama dan alasan", () => {
		const w = mount(TutupHitung, {
			props: { modelValue: "", urutan: "CV", ditolak: { nama: "Bu Kepala", alasan: "Uang receh belum dihitung" } },
		});
		expect(teks(w, "hitung-ulang-alasan")).toContain("Bu Kepala minta hitung ulang");
		expect(teks(w, "hitung-ulang-alasan")).toContain("Uang receh belum dihitung");
	});
	it("tanpa penolakan atau alasan kosong: tidak ada kotak", () => {
		expect(mount(TutupHitung, { props: { modelValue: "" } }).find('[data-test="hitung-ulang-alasan"]').exists()).toBe(false);
		const w = mount(TutupHitung, { props: { modelValue: "", ditolak: { nama: "X", alasan: "" } } });
		expect(w.find('[data-test="hitung-ulang-alasan"]').exists()).toBe(false);
	});
	it("nama kosong: pakai Kepala Toko", () => {
		const w = mount(TutupHitung, { props: { modelValue: "", ditolak: { alasan: "Hitung lagi" } } });
		expect(teks(w, "hitung-ulang-alasan")).toContain("Kepala Toko minta hitung ulang");
	});
});

describe("ShiftSteps (4 langkah)", () => {
	const steps = [
		{ key: "hitung", label: "Hitung uang", sub: "Belum diisi" },
		{ key: "ringkasan", label: "Ringkasan", sub: "2 nota" },
		{ key: "rekap", label: "Rekap", sub: "PT · CV" },
		{ key: "kirim", label: "Setujui & kirim", sub: "PIN Kepala Toko" },
	];
	it("empat tombol; langkah di depan maxStep nonaktif dengan alasan", () => {
		const w = mount(ShiftSteps, { props: { steps, current: 0, maxStep: 0 } });
		expect(w.findAll("button")).toHaveLength(4);
		expect(w.find('[data-test="step-1"]').attributes("disabled")).toBeDefined();
		expect(w.find('[data-test="step-1"]').attributes("title")).toContain("Lanjut");
		expect(w.text()).not.toMatch(/Selisih/);
	});
	it("mengirim pilihan langkah yang boleh", async () => {
		const w = mount(ShiftSteps, { props: { steps, current: 1, maxStep: 2 } });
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
				openingShift: "S-1", totalTunai: 9600000, hasil: { adaSelisih: true, difference: -20000 },
				kartu: kartuDari(9600000), labelCompany: label, bagian: { PT: 6850000, CV: 2750000 }, ...props,
			},
		});
	};

	it("kartu yang sama, catatan wajib bila ada selisih, dan persetujuan Kepala Toko", async () => {
		const w = pasang();
		await flushPromises();
		expect(w.find('[data-test="kartu-ringkasan"]').exists()).toBe(true);
		expect(teks(w, "kartu-omset-angka")).toContain("18.270.000");
		expect(teks(w, "catatan-wajib")).toContain("wajib");
		expect(w.text()).toContain("Persetujuan Kepala Toko");
		expect(w.find('[data-test="pin"]').exists()).toBe(true);
		expect(w.find('[data-test="blok-hp"]').exists()).toBe(true);
	});
	it("tombol PIN dan Kirim ke HP nonaktif disertai alasan", async () => {
		const w = pasang({ alasanHp: "Isi catatan selisih" });
		await flushPromises();
		expect(w.find('[data-test="tombol-pin"]').attributes("disabled")).toBeDefined();
		expect(w.text()).toContain("Ketik 4 angka PIN");
		expect(w.find('[data-test="kirim-hp"]').attributes("disabled")).toBeDefined();
		expect(teks(w, "alasan-hp")).toBe("Isi catatan selisih");
	});
	it("mode sembunyi: kartu tidak menampilkan nominal seharusnya, catatan menyebut lokasi", async () => {
		const w = pasang({ sembunyi: true, lokasiSelisih: ["Tunai CV"] });
		await flushPromises();
		expect(teks(w, "kartu-cash-angka")).toBe("Disembunyikan");
		expect(teks(w, "catatan-wajib")).toContain("Tunai CV");
		expect(teks(w, "catatan-wajib")).not.toMatch(/\d/);
	});
	it("tanpa selisih: catatan tidak wajib", async () => {
		const w = pasang({ hasil: { adaSelisih: false, difference: 0 }, kartu: kartuDari(9620000) });
		await flushPromises();
		expect(w.find('[data-test="catatan-wajib"]').exists()).toBe(false);
		expect(w.text()).toContain("tidak ada selisih");
	});
	it("Menunggu lalu Ditolak dari HP: kirim ditolak-hp sekali dengan alasan", async () => {
		vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"] });
		let status = { status: "Menunggu" };
		call.mockImplementation(async (url = "") => {
			if (url.endsWith("penyetuju")) return { penyetuju: [{ user: "kt@x", full_name: "Kepala" }], pin_length: 4 };
			if (url.endsWith("status_permohonan")) return status;
			return {};
		});
		const w = mount(TutupKirim, {
			props: { openingShift: "S-1", totalTunai: 1, hasil: { adaSelisih: false, difference: 0 }, kartu: kartuDari(9620000), labelCompany: label },
		});
		await flushPromises();
		expect(w.emitted("ditolak-hp")).toBeUndefined();
		status = { status: "Ditolak", alasan: "Receh belum dihitung", diputuskan_oleh: "kt@x", diputuskan_oleh_nama: "Kepala" };
		vi.advanceTimersByTime(4000);
		await flushPromises();
		expect(w.emitted("ditolak-hp")).toEqual([[{ oleh: "kt@x", nama: "Kepala", alasan: "Receh belum dihitung" }]]);
		vi.advanceTimersByTime(8000);
		await flushPromises();
		expect(w.emitted("ditolak-hp")).toHaveLength(1);
		vi.useRealTimers();
	});
	it("sudah Ditolak saat layar dibuka: tidak kirim ulang ditolak-hp", async () => {
		call.mockImplementation(async (url = "") => {
			if (url.endsWith("penyetuju")) return { penyetuju: [], pin_length: 4 };
			if (url.endsWith("status_permohonan")) return { status: "Ditolak", alasan: "x" };
			return {};
		});
		const w = mount(TutupKirim, {
			props: { openingShift: "S-1", totalTunai: 1, hasil: { adaSelisih: false, difference: 0 }, kartu: kartuDari(9620000), labelCompany: label },
		});
		await flushPromises();
		expect(w.emitted("ditolak-hp")).toBeUndefined();
	});
	it("permohonan HP ditolak: alasan penolak tampil", async () => {
		call.mockImplementation(async (url = "") => {
			if (url.endsWith("penyetuju")) return { penyetuju: [], pin_length: 4 };
			if (url.endsWith("status_permohonan")) return { status: "Ditolak", alasan: "Hitung ulang", diputuskan_oleh_nama: "Kepala" };
			return {};
		});
		const w = mount(TutupKirim, {
			props: { openingShift: "S-1", totalTunai: 1, hasil: { adaSelisih: false, difference: 0 }, kartu: kartuDari(9620000), labelCompany: label },
		});
		await flushPromises();
		expect(teks(w, "hp-ditolak")).toContain("Hitung ulang");
		expect(teks(w, "tanpa-penyetuju")).toContain("belum punya Kepala Toko");
	});
});
