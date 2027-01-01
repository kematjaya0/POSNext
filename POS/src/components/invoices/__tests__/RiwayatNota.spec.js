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
	riwayat: [
		baris([nota("SI-PT"), nota("SI-CV", "CV")], { siap_cetak: true }),
		baris([nota("SI-SELESAI")]),
		baris([nota("SI-BATAL", "PT", { docstatus: 2 })]),
	],
	total: 3,
};
const KOSONG = { ...DATA, tertahan: [], riwayat: [], total: 0 };

const t = (w, name) => w.find(`[data-test="${name}"]`);
const urutanBaris = (w) => w.findAll(".rn-row").map((r) => r.attributes("data-test"));
const permintaan = () => call.mock.calls.filter(([m]) => m.endsWith("riwayat_nota.daftar")).map(([, a]) => a);
const cache = (jumlah) =>
	Array.from({ length: jumlah }, (_, i) => ({
		...nota(`SI-CACHE-${i + 1}`),
		customer_name: "Pak Cache",
		posting_date: "2026-12-08",
		posting_time: "09:00:00",
	}));
const klik = async (w, name) => {
	await t(w, name).trigger("click");
	await flushPromises();
};

async function pasang(props = {}, data = DATA) {
	call.mockImplementation(async (method) => {
		if (method.endsWith("riwayat_nota.daftar")) return structuredClone(typeof data === "function" ? data() : data);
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

	it("menampilkan ditolak dan menunggu, lalu riwayat urut waktu dengan tanda siap dicetak", async () => {
		const w = await pasang();
		expect(urutanBaris(w)).toEqual([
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
		expect(t(w, "halaman").exists()).toBe(false);
	});

	it("kartu siap dicetak meminta ke server, klik lagi menampilkan semua", async () => {
		const w = await pasang();
		await klik(w, "kartu-cetak");
		expect(t(w, "kartu-cetak").attributes("aria-pressed")).toBe("true");
		expect(permintaan().at(-1)).toMatchObject({ kartu: "cetak", offset: 0 });
		expect(urutanBaris(w)).toEqual(["baris-cetak"]);
		await klik(w, "kartu-cetak");
		expect(permintaan().at(-1)).toMatchObject({ kartu: "semua" });
		expect(urutanBaris(w)).toHaveLength(5);
	});

	it("kartu ditolak hanya menampilkan yang tertahan, tanpa kontrol halaman", async () => {
		const w = await pasang({}, { ...DATA, total: 60 });
		expect(t(w, "halaman").exists()).toBe(true);
		await klik(w, "kartu-ditolak");
		expect(urutanBaris(w)).toEqual(["baris-ditolak"]);
		expect(t(w, "halaman").exists()).toBe(false);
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

	it("halaman maju dan mundur memakai offset, tertahan hanya di halaman 1", async () => {
		const w = await pasang({}, { ...DATA, total: 45 });
		const geser = vi.fn();
		w.element.scrollIntoView = geser;
		expect(t(w, "halaman").text()).toContain("Halaman 1 dari 3");
		expect(t(w, "sebelumnya").attributes("disabled")).toBeDefined();
		await klik(w, "berikutnya");
		expect(permintaan().at(-1)).toMatchObject({ offset: 20, limit: 20 });
		expect(t(w, "halaman").text()).toContain("Halaman 2 dari 3");
		expect(urutanBaris(w)).toEqual(["baris-cetak", "baris-selesai", "baris-batal"]);
		expect(geser).toHaveBeenCalledTimes(1);
		await klik(w, "berikutnya");
		expect(permintaan().at(-1)).toMatchObject({ offset: 40 });
		expect(t(w, "berikutnya").attributes("disabled")).toBeDefined();
		await klik(w, "sebelumnya");
		await klik(w, "sebelumnya");
		expect(permintaan().at(-1)).toMatchObject({ offset: 0 });
		expect(urutanBaris(w)).toHaveLength(5);
	});

	it("ganti kartu, pencarian, atau saringan kembali ke halaman 1", async () => {
		const w = await pasang({}, { ...DATA, total: 45 });
		const keDua = async () => {
			await klik(w, "berikutnya");
			expect(permintaan().at(-1)).toMatchObject({ offset: 20 });
		};
		await keDua();
		await klik(w, "kartu-cetak");
		expect(permintaan().at(-1)).toMatchObject({ offset: 0, kartu: "cetak" });
		await keDua();
		vi.useFakeTimers();
		await t(w, "cari").setValue("cat");
		vi.advanceTimersByTime(300);
		vi.useRealTimers();
		await flushPromises();
		expect(permintaan().at(-1)).toMatchObject({ offset: 0, search: "cat" });
		await keDua();
		await klik(w, "saring");
		await t(w, "cara-bayar").setValue("Tunai");
		await flushPromises();
		expect(permintaan().at(-1)).toMatchObject({ offset: 0, cara_bayar: "Tunai" });
		await keDua();
		await t(w, "dari").setValue("2026-12-01");
		await flushPromises();
		expect(permintaan().at(-1)).toMatchObject({ offset: 0, from_date: "2026-12-01" });
	});

	it("muat ulang tetap di halaman yang sama, mundur bila halamannya habis", async () => {
		let total = 45;
		const halamanKosong = () => {
			const offset = permintaan().at(-1).offset;
			return { ...DATA, total, riwayat: offset < total ? DATA.riwayat : [] };
		};
		const w = await pasang({}, halamanKosong);
		await klik(w, "berikutnya");
		await klik(w, "berikutnya");
		await w.setProps({ refreshToken: 1 });
		await flushPromises();
		expect(permintaan().at(-1)).toMatchObject({ offset: 40 });
		total = 25;
		await w.setProps({ menungguKey: "SI-TOLAK:menunggu" });
		await flushPromises();
		expect(permintaan().at(-1)).toMatchObject({ offset: 20 });
		expect(t(w, "halaman").text()).toContain("Halaman 2 dari 2");
		expect(urutanBaris(w)).toHaveLength(3);
	});

	it("saringan cara bayar: jumlah aktif terlihat saat panel tertutup, hapus membersihkan semua", async () => {
		const w = await pasang();
		await klik(w, "saring");
		expect(t(w, "cara-bayar").findAll("option").map((o) => o.text())).toEqual([
			"Semua",
			"Tunai",
			"Transfer",
			"Lainnya",
		]);
		await t(w, "cara-bayar").setValue("Transfer");
		await t(w, "dari").setValue("2026-12-01");
		await t(w, "sampai").setValue("2026-12-08");
		await klik(w, "saring");
		expect(t(w, "rentang").exists()).toBe(false);
		expect(t(w, "jumlah-saringan").text()).toBe("2");
		expect(t(w, "saring").attributes("aria-label")).toContain("2 saringan aktif");
		await klik(w, "saring");
		await klik(w, "hapus-saringan");
		expect(permintaan().at(-1)).toMatchObject({ cara_bayar: null, from_date: null, to_date: null });
		expect(t(w, "jumlah-saringan").exists()).toBe(false);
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

	it("offline: cache dibagi 20, kartu dan cara bayar nonaktif dengan alasan", async () => {
		const w = await pasang({ offline: true, historyInvoices: cache(45) });
		expect(permintaan()).toHaveLength(0);
		expect(t(w, "kartu-ditolak").attributes("disabled")).toBeDefined();
		expect(t(w, "offline").text()).toContain("butuh internet");
		expect(urutanBaris(w)).toHaveLength(20);
		expect(t(w, "halaman").text()).toContain("Halaman 1 dari 3");
		await klik(w, "berikutnya");
		await klik(w, "berikutnya");
		expect(urutanBaris(w)).toHaveLength(5);
		expect(w.text()).toContain("SI-CACHE-45");
		await klik(w, "saring");
		expect(t(w, "cara-bayar").attributes("disabled")).toBeDefined();
		expect(t(w, "rentang").text()).toContain("cara bayar tidak bisa dipilih");
		expect(t(w, "batalkan-nota").exists()).toBe(false);
		await w.setProps({ offline: false });
		await flushPromises();
		expect(permintaan().at(-1)).toMatchObject({ offset: 0 });
	});

	it("orderOnly: tanpa kartu status dan Batalkan Nota, tetap punya saringan dan halaman", async () => {
		const w = await pasang({ orderOnly: true }, { ...DATA, tertahan: [], total: 30 });
		expect(t(w, "kartu-ditolak").exists()).toBe(false);
		expect(t(w, "batalkan-nota").exists()).toBe(false);
		await klik(w, "saring");
		expect(t(w, "cara-bayar").exists()).toBe(true);
		await klik(w, "berikutnya");
		expect(permintaan().at(-1)).toMatchObject({ offset: 20 });
	});

	it("kosong membedakan belum ada nota dan tidak cocok saringan", async () => {
		const w = await pasang({}, KOSONG);
		expect(t(w, "kosong").text()).toBe("Belum ada nota.");
		expect(t(w, "kosong-hapus").exists()).toBe(false);
		await klik(w, "kartu-cetak");
		expect(t(w, "kosong").text()).toBe("Tidak ada nota di kartu ini.");
		await klik(w, "saring");
		await t(w, "cara-bayar").setValue("Lainnya");
		await flushPromises();
		expect(t(w, "kosong").text()).toContain("cocok dengan pencarian atau saringan");
		await klik(w, "kosong-hapus");
		expect(permintaan().at(-1)).toMatchObject({ cara_bayar: null, search: null });
	});

	it("gagal memuat bisa dicoba lagi", async () => {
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
		call.mockClear();
		await t(gagal, "gagal").find("button").trigger("click");
		await flushPromises();
		expect(permintaan()).toHaveLength(1);
	});
});

describe("RiwayatNota: ditahan persetujuan harga", () => {
	it("hanya menawarkan Lihat (membuka daftar), tanpa Batalkan atau Ganti pembayaran", async () => {
		const harga = tertahan("SI-HARGA", "harga_ditolak", {
			cek: [],
			persetujuan: { role: "Kepala Toko", alasan: "Terlalu murah" },
		});
		const w = await pasang({}, { ...DATA, tertahan: [harga] });
		const row = t(w, "baris-ditolak");
		expect(row.text()).toContain("Harga ditolak");
		expect(row.text()).toContain("Alasan: Terlalu murah");
		expect(row.find("[data-test=batalkan]").exists()).toBe(false);
		expect(row.find("[data-test=ganti]").exists()).toBe(false);
		expect(row.find("[data-test=lihat]").exists()).toBe(true);
	});
});
