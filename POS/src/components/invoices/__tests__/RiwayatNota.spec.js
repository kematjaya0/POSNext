// @vitest-environment jsdom
import { flushPromises, mount } from "@vue/test-utils";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { call, cek } = vi.hoisted(() => {
	globalThis.__ = (s, args = []) => String(s).replace(/\{(\d+)\}/g, (_, i) => args[i]);
	return {
		call: vi.fn(),
		cek: { busy: { value: "" }, batalkan: vi.fn(), terbitkanUlang: vi.fn() },
	};
});
vi.mock("frappe-ui", () => ({ call: (...args) => call(...args) }));
vi.mock("@/composables/useCekBayar", () => ({ useCekBayar: () => cek }));
vi.mock("@/composables/useToast", () => ({
	useToast: () => ({ showError: vi.fn(), showSuccess: vi.fn(), showWarning: vi.fn() }),
}));
vi.mock("@/utils/offline/sync", () => ({ removeCachedInvoices: vi.fn() }));
vi.mock("@/components/sale/BatalNotaDialog.vue", () => ({
	default: { name: "BatalNotaDialog", props: ["modelValue", "invoice"], template: "<div />" },
}));

import RiwayatNota from "@/components/invoices/RiwayatNota.vue";

const nota = (name, company = "PT", lain = {}) => ({
	name,
	company,
	grand_total: 100000,
	docstatus: 1,
	status: "Paid",
	outstanding_amount: 0,
	posa_pos_opening_shift: "SHIFT-1",
	is_return: 0,
	nextend_minta_faktur: 0,
	...lain,
});
const baris = (invoices, lain = {}) => ({
	names: invoices.map((i) => i.name),
	invoices,
	customer_name: "Pak Budi",
	posting_date: "2026-12-08",
	posting_time: "14:10:00",
	grand_total: invoices.reduce((s, i) => s + i.grand_total, 0),
	cara_bayar: "Cash",
	...lain,
});
const tertahan = (name, keadaan, lain = {}) => ({
	name,
	keadaan,
	jenis: "nota",
	doctype: "Sales Invoice",
	invoices: [{ name }],
	customer_name: "Bu Rina",
	grand_total: 157000,
	gagal_terbit: null,
	cek: [{ keadaan, status: keadaan === "ditolak" ? "Ditolak" : "Belum dicek", alasan: keadaan === "ditolak" ? "uang belum masuk" : null, sejak: "2026-12-08 14:00:00" }],
	...lain,
});
const DATA = {
	hitung: { ditolak: 1, menunggu: 1, cetak: 1, semua: 5 },
	tertahan: [tertahan("SI-TOLAK", "ditolak"), tertahan("SI-TUNGGU", "menunggu")],
	siap_cetak: [baris([nota("SI-PT"), nota("SI-CV", "CV")])],
	riwayat: [baris([nota("SI-SELESAI")]), baris([nota("SI-BATAL", "PT", { docstatus: 2 })])],
	ada_lagi: true,
};

const t = (w, name) => w.find(`[data-test="${name}"]`);

async function pasang(props = {}, data = DATA) {
	call.mockImplementation(async (method) => {
		if (method.endsWith("riwayat_nota.daftar")) return structuredClone(data);
		if (method.endsWith("keterangan_nota"))
			return { "SI-BATAL": { alasan: "Stok fisik kosong", disetujui_oleh: "Kepala A", uang: "Tunai dikembalikan" } };
		if (method.endsWith("daftar_saya")) return [];
		if (method.endsWith("info_faktur")) return { pkp_companies: ["PT"] };
		return {};
	});
	const w = mount(RiwayatNota, {
		props: { posProfile: "Kasir", posOpeningShift: "SHIFT-1", ...props },
		global: { mocks: { __: globalThis.__ } },
	});
	await flushPromises();
	return w;
}

describe("RiwayatNota", () => {
	beforeEach(() => {
		call.mockReset();
		cek.batalkan.mockReset().mockResolvedValue({ message: "ok" });
		cek.terbitkanUlang.mockReset().mockResolvedValue({ status: "terbit" });
	});

	it("menampilkan urutan ditolak, menunggu, siap dicetak, lalu riwayat, dengan angka kartu", async () => {
		const w = await pasang();
		expect(w.findAll(".rn-row").map((r) => r.attributes("data-test"))).toEqual([
			"baris-ditolak",
			"baris-menunggu",
			"baris-cetak",
			"baris-selesai",
			"baris-batal",
		]);
		expect(t(w, "kartu-ditolak").text()).toContain("1");
		expect(t(w, "kartu-semua").text()).toContain("5");
		expect(t(w, "baris-ditolak").text()).toContain("Alasan: uang belum masuk");
		expect(t(w, "baris-menunggu").text()).toContain("Sudah menunggu");
		expect(t(w, "baris-cetak").text()).toContain("SI-PT + SI-CV");
		expect(t(w, "baris-batal").text()).toContain("Stok fisik kosong");
		expect(t(w, "baris-batal").text()).toContain("Tunai dikembalikan");
		expect(t(w, "baris-batal").find('[data-test="cetak"]').exists()).toBe(false);
	});

	it("kartu menyaring daftar, klik lagi menampilkan semua", async () => {
		const w = await pasang();
		await t(w, "kartu-cetak").trigger("click");
		expect(t(w, "kartu-cetak").attributes("aria-pressed")).toBe("true");
		expect(w.findAll(".rn-row")).toHaveLength(1);
		expect(t(w, "muat-lagi").exists()).toBe(false);
		await t(w, "kartu-cetak").trigger("click");
		expect(w.findAll(".rn-row")).toHaveLength(5);
	});

	it("Cetak 2 nota mengirim kedua nomor; Lihat memberi pilihan nota", async () => {
		const w = await pasang();
		const row = t(w, "baris-cetak");
		expect(row.find('[data-test="cetak"]').text()).toBe("Cetak 2 nota");
		await row.find('[data-test="cetak"]').trigger("click");
		expect(w.emitted("print-rows")[0]).toEqual([["SI-PT", "SI-CV"]]);
		await row.find('[data-test="lihat"]').trigger("click");
		const pilih = t(w, "pilih-nota").findAll("button");
		await pilih[1].trigger("click");
		expect(w.emitted("view-invoice")[0]).toEqual(["SI-CV"]);
	});

	it("baris PT + CV hanya punya satu Batalkan Nota", async () => {
		const w = await pasang();
		expect(t(w, "baris-cetak").findAll('[data-test="batalkan-nota"]')).toHaveLength(1);
		expect(t(w, "baris-cetak").findAll('[data-test="minta-faktur"]')).toHaveLength(1);
	});

	it("Ganti pembayaran membuka dialog cek; Batalkan minta konfirmasi dulu", async () => {
		const w = await pasang();
		const row = () => t(w, "baris-ditolak");
		await row().find('[data-test="ganti"]').trigger("click");
		expect(w.emitted("buka-cek")[0][1]).toEqual({ ganti: true });
		await row().find('[data-test="batalkan"]').trigger("click");
		expect(row().text()).toContain("Nota draftnya dihapus");
		expect(cek.batalkan).not.toHaveBeenCalled();
		call.mockClear();
		await row().find('[data-test="ya-batalkan"]').trigger("click");
		await flushPromises();
		expect(cek.batalkan).toHaveBeenCalledWith("SI-TOLAK", "Sales Invoice");
		expect(w.emitted("cek-changed")).toHaveLength(1);
		expect(call).toHaveBeenCalledWith("nextend.riwayat_nota.daftar", expect.anything());
	});

	it("ganti terkunci: tombol nonaktif dengan alasan tertulis", async () => {
		const dua = tertahan("SI-DUA", "ditolak");
		dua.cek.push({ keadaan: "menunggu", status: "Belum dicek", nominal: 5000 });
		const w = await pasang({}, { ...DATA, tertahan: [dua] });
		const row = t(w, "baris-ditolak");
		expect(row.find('[data-test="ganti"]').attributes("disabled")).toBeDefined();
		expect(row.text()).toContain("belum ditolak treasury");
		expect(row.find('[data-test="lihat"]').exists()).toBe(true);
	});

	it("gagal terbit bisa diterbitkan ulang", async () => {
		const gagal = tertahan("SI-GAGAL", "gagal_terbit", { gagal_terbit: "Periode tertutup" });
		const w = await pasang({}, { ...DATA, tertahan: [gagal] });
		const row = t(w, "baris-ditolak");
		expect(row.text()).toContain("Gagal terbit");
		expect(row.text()).toContain("Periode tertutup");
		await row.find('[data-test="terbit-ulang"]').trigger("click");
		await flushPromises();
		expect(cek.terbitkanUlang).toHaveBeenCalledWith("SI-GAGAL", "Sales Invoice");
	});

	it("menunggu Kepala Toko ditulis jelas", async () => {
		const r = tertahan("SI-KT", "menunggu");
		r.cek[0].menunggu_kepala = true;
		const w = await pasang({}, { ...DATA, tertahan: [r] });
		expect(t(w, "baris-menunggu").text()).toContain("Menunggu persetujuan Kepala Toko");
	});

	it("Muat lagi menambah baris dengan offset, muat ulang saat token atau status treasury berubah", async () => {
		const w = await pasang();
		call.mockClear();
		await t(w, "muat-lagi").trigger("click");
		await flushPromises();
		expect(call).toHaveBeenCalledWith("nextend.riwayat_nota.daftar", expect.objectContaining({ offset: 2 }));
		expect(w.findAll('[data-test="baris-selesai"]')).toHaveLength(2);
		call.mockClear();
		await w.setProps({ menungguKey: "SI-TOLAK:menunggu" });
		await flushPromises();
		expect(call).toHaveBeenCalledWith("nextend.riwayat_nota.daftar", expect.objectContaining({ offset: 0 }));
	});

	it("mencari ke server setelah jeda", async () => {
		const w = await pasang();
		vi.useFakeTimers();
		await t(w, "cari").setValue("cat");
		vi.advanceTimersByTime(300);
		vi.useRealTimers();
		await flushPromises();
		expect(call).toHaveBeenCalledWith("nextend.riwayat_nota.daftar", expect.objectContaining({ search: "cat" }));
	});

	it("offline: pakai cache, kartu nonaktif dengan alasan", async () => {
		const w = await pasang({
			offline: true,
			historyInvoices: [{ ...nota("SI-CACHE"), customer_name: "Pak Cache", posting_date: "2026-12-08", posting_time: "09:00:00" }],
		});
		expect(call).not.toHaveBeenCalledWith("nextend.riwayat_nota.daftar", expect.anything());
		expect(t(w, "kartu-ditolak").attributes("disabled")).toBeDefined();
		expect(t(w, "offline").text()).toContain("butuh internet");
		expect(w.text()).toContain("Pak Cache");
		expect(t(w, "batalkan-nota").exists()).toBe(false);
	});

	it("orderOnly: tanpa kartu status dan tanpa Batalkan Nota", async () => {
		const w = await pasang({ orderOnly: true }, { ...DATA, tertahan: [], siap_cetak: [] });
		expect(t(w, "kartu-ditolak").exists()).toBe(false);
		expect(t(w, "batalkan-nota").exists()).toBe(false);
	});

	it("kosong dan gagal", async () => {
		const kosong = await pasang({}, { ...DATA, tertahan: [], siap_cetak: [], riwayat: [], ada_lagi: false });
		expect(t(kosong, "kosong").exists()).toBe(true);
		call.mockImplementation(async (method) => {
			if (method.endsWith("daftar")) throw new Error("x");
			return [];
		});
		const gagal = mount(RiwayatNota, {
			props: { posProfile: "Kasir" },
			global: { mocks: { __: globalThis.__ } },
		});
		await flushPromises();
		expect(t(gagal, "gagal").text()).toContain("tidak bisa dimuat");
	});
});
