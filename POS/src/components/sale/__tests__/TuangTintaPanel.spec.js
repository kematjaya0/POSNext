// @vitest-environment jsdom
import { flushPromises, mount } from "@vue/test-utils";
import { beforeEach, describe, expect, it, vi } from "vitest";

const call = vi.fn();
vi.mock("@/utils/apiWrapper", () => ({ call: (...args) => call(...args) }));
vi.mock("frappe-ui", () => ({
	FeatherIcon: { template: "<i />" },
	Button: {
		props: ["disabled", "loading"],
		template: "<button :disabled=\"disabled\" @click=\"$emit('click')\"><slot /></button>",
		emits: ["click"],
	},
}));
globalThis.__ = (s, args = []) => String(s).replace(/\{(\d+)\}/g, (_, i) => args[i]);

import TuangTintaPanel from "@/components/sale/TuangTintaPanel.vue";
import { mockKamera, mockUnggah, rekamVideo } from "./videoMock.js";

const M = "nextend.tuang_tinta";
// Penyetuju menerima angka saldo; SPG hanya tanda hampir_habis (server tidak mengirim saldo_kanister).
const TINTA_PENYETUJU = [
	{ item_code: "PRP-BLUE", item_name: "TINTA PROPAN  BLUE", stock_uom: "Mililiter", uom: "Liter", isi: 1000, stok_kemasan: 3, saldo_kanister: 1250.4, hampir_habis: false, error: null },
	{ item_code: "PRP-RED", item_name: "TINTA PROPAN  RED", stock_uom: "Mililiter", uom: "Liter", isi: 1000, stok_kemasan: 1, saldo_kanister: -40, hampir_habis: true, error: null },
	{ item_code: "PRP-BLACK", item_name: "TINTA PROPAN  BLACK", uom: null, isi: null, stok_kemasan: 0, hampir_habis: false, error: "belum punya kemasan" },
];
const TINTA_SPG = TINTA_PENYETUJU.map(({ saldo_kanister, ...row }) => row);
let TINTA = TINTA_PENYETUJU;
const GUDANG = [
	{ warehouse: "Gudang - MJP", label: "Gudang (PT · MJP)", company: "MJP" },
	{ warehouse: "Toko - BISC", label: "Toko (CV · BISC)", company: "BISC" },
];
const BARU = {
	name: "TT-0001",
	brand: "PROPAN",
	posting_date: "2026-12-01",
	posting_time: "09:15:00",
	status: "Baru",
	tinta: [{ item_code: "PRP-BLUE", item_name: "TINTA PROPAN  BLUE", qty_kemasan: 2, uom: "Liter" }],
	diajukan_oleh: "SPG UTAMA",
	bisa_setujui: true,
	bisa_batal: true,
	perlu_alasan: true,
};

function respond({ groups = ["G1"], items = [], baru = items.length } = {}) {
	call.mockImplementation(async (method, args) => {
		if (method === `${M}.get_context`) return { allowed: true, warehouse_groups: groups, labels: { G1: "UTAMA", G2: "DKB" } };
		if (method === `${M}.get_brands`) return ["PROPAN"];
		if (method === `${M}.get_gudang`) return GUDANG;
		if (method === `${M}.get_tinta`) return TINTA;
		if (method === `${M}.riwayat`) return { items: args.status === "Baru" ? items : [], jumlah_baru: baru, bisa_menyetujui: true };
		if (method === `${M}.simpan`) return "TT-0002";
		return null;
	});
}

async function mountPanel(props = {}) {
	const wrapper = mount(TuangTintaPanel, { props: { active: true, ...props }, global: { mocks: { __: globalThis.__ } } });
	await flushPromises();
	return wrapper;
}

async function bukaForm(wrapper) {
	await wrapper.find('[data-test="tuang-baru"]').trigger("click");
	await flushPromises();
}

describe("TuangTintaPanel", () => {
	beforeEach(() => {
		call.mockReset();
		TINTA = TINTA_PENYETUJU;
	});

	it("langsung menampilkan permohonan berstatus Baru dengan jumlahnya", async () => {
		respond({ items: [BARU] });
		const wrapper = await mountPanel();
		expect(call).toHaveBeenCalledWith(`${M}.riwayat`, { status: "Baru" });
		const filter = wrapper.find('[data-test="filter-status"]');
		expect(filter.findAll("option").map((o) => o.text())).toEqual(["Baru (1)", "Disetujui", "Batal"]);
		const row = wrapper.find('[data-test="tuang-TT-0001"]');
		expect(row.text()).toContain("BLUE");
		expect(row.text()).toContain("2 Liter");
		expect(row.text()).toContain("SPG UTAMA");
		expect(row.text()).toContain("1 Des, 09.15");
		expect(wrapper.find('[data-test="tinta-grid"]').exists()).toBe(false);
	});

	it("mengganti status memuat daftar status itu, dengan pesan kosong", async () => {
		respond();
		const wrapper = await mountPanel();
		expect(wrapper.find('[data-test="kosong"]').text()).toBe("Tidak ada permohonan tuang yang menunggu.");
		await wrapper.find('[data-test="filter-status"]').setValue("Disetujui");
		await flushPromises();
		expect(call).toHaveBeenCalledWith(`${M}.riwayat`, { status: "Disetujui" });
		expect(wrapper.find('[data-test="kosong"]').text()).toBe("Belum ada tuang yang disetujui.");
	});

	it("form tuang: brand tunggal terpilih, nama tinta dipendekkan, stepper dibatasi stok", async () => {
		respond();
		const wrapper = await mountPanel();
		await bukaForm(wrapper);
		expect(call).toHaveBeenCalledWith(`${M}.get_tinta`, { warehouse_group: "G1", brand: "PROPAN", warehouse: "Gudang - MJP" });

		const black = wrapper.find('[data-test="tinta-PRP-BLACK"]');
		expect(black.text()).toContain("Kemasan tinta ini belum diatur. Minta admin mengisi Satuan Beli dan isinya di data barang.");
		await black.trigger("click");
		expect(wrapper.find('[data-test="pilih-PRP-BLACK"]').exists()).toBe(false);

		const red = wrapper.find('[data-test="tinta-PRP-RED"]');
		expect(red.text()).toContain("RED");
		expect(red.text()).not.toContain("PROPAN");
		await red.trigger("click");
		const stepper = wrapper.find('[data-test="pilih-PRP-RED"]');
		expect(stepper.find('[data-test="qty"]').text()).toBe("1");
		expect(stepper.find('button[aria-label="Tambah"]').element.disabled).toBe(true);
		expect(wrapper.find('[data-test="ringkasan"]').text()).toContain("1 tinta · 1 Liter (1.000 ml) dari Gudang (PT · MJP)");

		await stepper.find('button[aria-label="Kurangi"]').trigger("click");
		expect(wrapper.find('[data-test="pilih-PRP-RED"]').exists()).toBe(false);
		expect(wrapper.find('[data-test="ajukan-tuang"]').element.disabled).toBe(true);
	});

	it("penyetuju melihat isi kanister di mesin dan tanda hampir habis", async () => {
		respond();
		const wrapper = await mountPanel();
		await bukaForm(wrapper);

		const blue = wrapper.find('[data-test="tinta-PRP-BLUE"] [data-test="isi-mesin"]');
		expect(blue.text()).toBe("Di mesin ± 1.250 ml");
		// Saldo negatif (pemakaian belum ada tuangannya) tampil sebagai kosong.
		const red = wrapper.find('[data-test="tinta-PRP-RED"] [data-test="isi-mesin"]');
		expect(red.text()).toContain("Di mesin ± 0 ml");
		expect(red.text()).toContain("Hampir habis");
		expect(wrapper.find('[data-test="tinta-PRP-BLACK"] [data-test="isi-mesin"]').exists()).toBe(false);
		expect(wrapper.find('[data-test="penjelasan-mesin"]').exists()).toBe(true);
	});

	it("SPG tidak melihat angka ml maupun penjelasannya, hanya tanda hampir habis", async () => {
		TINTA = TINTA_SPG;
		respond();
		const wrapper = await mountPanel();
		await bukaForm(wrapper);

		expect(wrapper.find('[data-test="tinta-PRP-BLUE"] [data-test="isi-mesin"]').exists()).toBe(false);
		const red = wrapper.find('[data-test="tinta-PRP-RED"] [data-test="isi-mesin"]');
		expect(red.text()).toBe("Hampir habis");
		expect(wrapper.find('[data-test="tinta-grid"]').text()).not.toContain("Di mesin");
		expect(wrapper.find('[data-test="penjelasan-mesin"]').exists()).toBe(false);
	});

	it("ajukan memakai id permintaan yang sama saat dikirim ulang, lalu kembali ke daftar", async () => {
		respond();
		mockKamera();
		mockUnggah();
		const wrapper = await mountPanel({ defaultWarehouse: "Toko - BISC" });
		await bukaForm(wrapper);
		await wrapper.find('[data-test="tinta-PRP-BLUE"]').trigger("click");
		await wrapper.find('[data-test="pilih-PRP-BLUE"]').find('button[aria-label="Tambah"]').trigger("click");
		await rekamVideo(wrapper, 2);

		call.mockImplementationOnce(async () => {
			throw new Error("Jaringan putus");
		});
		await wrapper.find('[data-test="ajukan-tuang"]').trigger("click");
		await flushPromises();
		expect(wrapper.find('[data-test="tuang-error"]').text()).toContain("Jaringan putus");
		expect(wrapper.find('[data-test="tinta-grid"]').exists()).toBe(true);

		respond();
		await wrapper.find('[data-test="ajukan-tuang"]').trigger("click");
		await flushPromises();
		const sends = call.mock.calls.filter(([method]) => method === `${M}.simpan`);
		expect(sends).toHaveLength(2);
		expect(sends[0][1].client_request_id).toBe(sends[1][1].client_request_id);
		expect(JSON.parse(sends[1][1].items)).toEqual([{ item_code: "PRP-BLUE", qty_kemasan: 2 }]);
		expect(sends[1][1].warehouse).toBe("Toko - BISC");
		expect(JSON.parse(sends[1][1].video)).toEqual(["FILE-1", "FILE-2"]);
		expect(sends[1][1].foto).toBeUndefined();
		expect(wrapper.find('[data-test="tuang-notice"]').text()).toContain("TT-0002 terkirim");
		expect(wrapper.find('[data-test="daftar-tuang"]').exists()).toBe(true);
	});

	it("gudang default POS Profile, mengganti gudang memuat stok gudang itu", async () => {
		respond();
		const wrapper = await mountPanel({ defaultWarehouse: "Toko - BISC" });
		await bukaForm(wrapper);
		const pilih = wrapper.find('[data-test="pilih-gudang"]');
		expect(pilih.element.value).toBe("Toko - BISC");
		expect(pilih.findAll("option").map((o) => o.text())).toEqual(["Gudang (PT · MJP)", "Toko (CV · BISC)"]);
		await wrapper.find('[data-test="tinta-PRP-BLUE"]').trigger("click");

		await pilih.setValue("Gudang - MJP");
		await flushPromises();
		expect(call).toHaveBeenCalledWith(`${M}.get_tinta`, { warehouse_group: "G1", brand: "PROPAN", warehouse: "Gudang - MJP" });
		// Pilihan tinta dikosongkan: stok gudang lain bisa berbeda.
		expect(wrapper.find('[data-test="pilih-PRP-BLUE"]').exists()).toBe(false);
	});

	it("satu gudang di cabang tampil sebagai teks, bukan pilihan", async () => {
		respond();
		const panggil = call.getMockImplementation();
		call.mockImplementation(async (method, args) => (method === `${M}.get_gudang` ? [GUDANG[1]] : panggil(method, args)));
		const wrapper = await mountPanel();
		await bukaForm(wrapper);
		expect(wrapper.find('[data-test="pilih-gudang"]').exists()).toBe(false);
		expect(wrapper.find('[data-test="gudang-tunggal"]').text()).toBe("Ambil dari gudang Toko (CV · BISC)");
	});

	it("ajukan menunggu video: alasan tertulis saat belum ada, merekam, mengunggah, dan gagal", async () => {
		respond();
		mockKamera();
		const unggahan = mockUnggah({ tahan: true });
		const wrapper = await mountPanel();
		await bukaForm(wrapper);
		await wrapper.find('[data-test="tinta-PRP-BLUE"]').trigger("click");
		const ajukan = () => wrapper.find('[data-test="ajukan-tuang"]').element;
		const halangan = () => wrapper.find('[data-test="halangan"]').text();
		expect(ajukan().disabled).toBe(true);
		expect(halangan()).toBe("Rekam minimal 1 video saat menuang.");
		expect(wrapper.find('[data-test="input-foto"]').exists()).toBe(false);
		expect(wrapper.find('input[type="file"]').exists()).toBe(false);

		await wrapper.find('[data-test="rekam"]').trigger("click");
		await flushPromises();
		expect(halangan()).toBe("Selesaikan atau batalkan rekaman dulu.");
		await wrapper.find('[data-test="mulai"]').trigger("click");
		await wrapper.find('[data-test="berhenti"]').trigger("click");
		await flushPromises();
		expect(halangan()).toBe("Tunggu video selesai diunggah.");
		expect(ajukan().disabled).toBe(true);

		unggahan[0].jawab(500);
		await flushPromises();
		expect(halangan()).toBe("Ada video yang gagal diunggah. Ketuk Coba lagi, atau hapus videonya.");
		expect(ajukan().disabled).toBe(true);

		await wrapper.find('[data-test="coba-lagi"]').trigger("click");
		unggahan[1].jawab(200);
		await flushPromises();
		expect(wrapper.find('[data-test="halangan"]').exists()).toBe(false);
		expect(ajukan().disabled).toBe(false);

		await wrapper.find('[data-test="hapus-video"]').trigger("click");
		expect(ajukan().disabled).toBe(true);
	});

	it("video yang sudah direkam tidak hilang saat form ditutup lalu dibuka lagi", async () => {
		respond();
		mockKamera();
		mockUnggah();
		const wrapper = await mountPanel();
		await bukaForm(wrapper);
		await rekamVideo(wrapper);
		await wrapper.find('[data-test="kembali"]').trigger("click");
		await bukaForm(wrapper);
		expect(wrapper.find('[data-test="video-0"]').exists()).toBe(true);
	});

	it("penolakan server tampil apa adanya dan video tetap ada untuk dikirim lagi", async () => {
		respond();
		mockKamera();
		mockUnggah();
		const wrapper = await mountPanel();
		await bukaForm(wrapper);
		await wrapper.find('[data-test="tinta-PRP-BLUE"]').trigger("click");
		await rekamVideo(wrapper);
		call.mockImplementationOnce(async () => {
			throw new Error("Berkas rekaman bukan video. Hapus lalu rekam ulang.");
		});
		await wrapper.find('[data-test="ajukan-tuang"]').trigger("click");
		await flushPromises();
		expect(wrapper.find('[data-test="tuang-error"]').text()).toBe("Berkas rekaman bukan video. Hapus lalu rekam ulang.");
		expect(wrapper.find('[data-test="video-0"]').exists()).toBe(true);
	});

	it("daftar menampilkan gudang asal dan video; dokumen lama tetap menampilkan foto", async () => {
		const bersama = { ...BARU, warehouse: "Toko - BISC", gudang: "Toko (CV · BISC)" };
		respond({
			items: [
				{ ...bersama, video: ["/private/files/a.mp4"], foto: [] },
				{ ...bersama, name: "TT-LAMA", video: [], foto: ["/private/files/a.jpg"] },
			],
		});
		const wrapper = await mountPanel();
		const baru = wrapper.find('[data-test="tuang-TT-0001"]');
		expect(baru.find('[data-test="gudang"]').text()).toBe("Dari Toko (CV · BISC)");
		expect(baru.find('[data-test="daftar-video"] video').attributes("src")).toBe("/private/files/a.mp4#t=0.1");
		expect(baru.find('[data-test="daftar-foto"]').exists()).toBe(false);
		const lama = wrapper.find('[data-test="tuang-TT-LAMA"]');
		expect(lama.find('[data-test="daftar-video"]').exists()).toBe(false);
		expect(lama.find('[data-test="daftar-foto"] a').attributes("href")).toBe("/private/files/a.jpg");
	});

	it("kepala toko menyetujui, atau membatalkan dengan alasan wajib", async () => {
		respond({ items: [BARU] });
		const wrapper = await mountPanel();
		const row = () => wrapper.find('[data-test="tuang-TT-0001"]');

		await row().find('[data-test="setujui"]').trigger("click");
		await flushPromises();
		expect(call).toHaveBeenCalledWith(`${M}.setujui`, { name: "TT-0001" });
		expect(wrapper.find('[data-test="tuang-notice"]').text()).toContain("disetujui");

		await row().find('[data-test="batalkan"]').trigger("click");
		const konfirmasi = () => wrapper.find('[data-test="konfirmasi-batal"]');
		expect(konfirmasi().element.disabled).toBe(true);
		await wrapper.find('[data-test="alasan"]').setValue("jumlah salah");
		await konfirmasi().trigger("click");
		await flushPromises();
		expect(call).toHaveBeenCalledWith(`${M}.batalkan`, { name: "TT-0001", alasan: "jumlah salah" });
	});

	it("gabungan beberapa cabang: kolom cabang di daftar, cabang dipilih di form", async () => {
		respond({ groups: ["G1", "G2"], items: [{ ...BARU, cabang: "UTAMA" }] });
		const wrapper = await mountPanel();
		expect(wrapper.find('[data-test="tuang-TT-0001"]').text()).toContain("UTAMA");
		await bukaForm(wrapper);
		const pilih = wrapper.find('[data-test="pilih-cabang"]');
		expect(pilih.findAll("option").map((o) => o.text())).toEqual(["Cabang UTAMA", "Cabang DKB"]);
		await pilih.setValue("G2");
		await flushPromises();
		expect(call).toHaveBeenCalledWith(`${M}.get_brands`, { warehouse_group: "G2" });
	});

	it("SPG membatalkan permohonannya sendiri tanpa alasan dan tidak melihat Setujui", async () => {
		respond({ items: [{ ...BARU, bisa_setujui: false, perlu_alasan: false }] });
		const wrapper = await mountPanel();
		const row = wrapper.find('[data-test="tuang-TT-0001"]');
		expect(row.find('[data-test="setujui"]').exists()).toBe(false);
		await row.find('[data-test="batalkan"]').trigger("click");
		expect(wrapper.find('[data-test="konfirmasi-batal"]').element.disabled).toBe(false);
		await wrapper.find('[data-test="konfirmasi-batal"]').trigger("click");
		await flushPromises();
		expect(call).toHaveBeenCalledWith(`${M}.batalkan`, { name: "TT-0001", alasan: "" });
	});
});

describe("TuangTintaPanel tinta bersatuan Kg", () => {
	const KG = [
		{ item_code: "AVN-RED", item_name: "TINTA AVIAN RED", stock_uom: "Kg", uom: "Kg", isi: 1, stok_kemasan: 3, saldo_kanister: 0.4, hampir_habis: false, error: null },
		{ item_code: "AVN-BLUE", item_name: "TINTA AVIAN BLUE", stock_uom: "Kg", uom: "Kaleng", isi: 0.8, stok_kemasan: 2, saldo_kanister: 1.25, hampir_habis: false, error: null },
		{ item_code: "AVN-BLACK", item_name: "TINTA AVIAN BLACK", stock_uom: "Kg", uom: null, isi: null, stok_kemasan: 0, hampir_habis: false, error: "belum punya kemasan" },
	];

	beforeEach(() => {
		call.mockReset();
		TINTA = KG;
	});

	async function bukaKg(props) {
		respond();
		const wrapper = await mountPanel(props);
		await wrapper.find(props?.mobile ? '[data-test="tuang-baru-mobile"]' : '[data-test="tuang-baru"]').trigger("click");
		await flushPromises();
		return wrapper;
	}

	it("isi mesin dalam Kg tidak dibulatkan ke 0 dan tidak menyebut ml", async () => {
		const wrapper = await bukaKg();
		expect(wrapper.find('[data-test="tinta-AVN-RED"] [data-test="isi-mesin"]').text()).toBe("Di mesin ± 0,4 Kg");
		expect(wrapper.find('[data-test="tinta-grid"]').text()).not.toMatch(/\bml\b/);
	});

	it("ringkasan memakai satuan stok, tanpa mengulang bila kemasan = satuan stok", async () => {
		const wrapper = await bukaKg();
		await wrapper.find('[data-test="tinta-AVN-RED"]').trigger("click");
		const ringkasan = () => wrapper.find('[data-test="ringkasan"]').text();
		expect(ringkasan()).toContain("1 tinta · 1 Kg dari Gudang (PT · MJP)");
		await wrapper.find('[data-test="tinta-AVN-BLUE"]').trigger("click");
		expect(ringkasan()).toContain("2 tinta · 1 Kg, 1 Kaleng (1,8 Kg) dari");
		expect(ringkasan()).not.toContain("ml");
	});

	it("tinta yang kemasannya belum diatur tidak bisa dipilih, di komputer dan HP", async () => {
		for (const mobile of [false, true]) {
			const wrapper = await bukaKg({ mobile });
			const black = wrapper.find('[data-test="tinta-AVN-BLACK"]');
			expect(black.text()).toContain("Minta admin mengisi Satuan Beli");
			await black.trigger("click");
			expect(wrapper.find('[data-test="pilih-AVN-BLACK"]').exists()).toBe(false);
			expect(wrapper.find('[data-test="tambah-AVN-BLACK"]').exists()).toBe(false);
		}
	});
});

// Di luar describe utama: mockReset dari beforeEach + mock yang selalu melempar membuat
// vitest menandai test gagal walau error sudah ditangani komponen.
describe("TuangTintaPanel tanpa akses", () => {
	it("menampilkan error server, bukan pesan tanpa akses", async () => {
		call.mockImplementation(async () => {
			throw new Error("Not permitted");
		});
		const wrapper = await mountPanel();
		expect(wrapper.find('[data-test="tuang-error"]').text()).toContain("Not permitted");
		expect(wrapper.text()).not.toContain("tidak punya akses");
	});
});

describe("TuangTintaPanel di HP (prop mobile)", () => {
	beforeEach(() => {
		call.mockReset();
		TINTA = TINTA_SPG;
	});

	async function mountMobile() {
		respond({ items: [BARU] });
		const wrapper = mount(TuangTintaPanel, { props: { active: true, mobile: true }, global: { mocks: { __: globalThis.__ } } });
		await flushPromises();
		return wrapper;
	}

	it("status jadi tiga tombol selebar layar dengan jumlah menunggu", async () => {
		const wrapper = await mountMobile();
		expect(wrapper.find('[data-test="filter-status"]').exists()).toBe(false);
		const tombol = wrapper.findAll('[data-test="filter-status-mobile"] button');
		expect(tombol.map((b) => b.text())).toEqual(["Menunggu · 1", "Disetujui", "Batal"]);
		await tombol[1].trigger("click");
		await flushPromises();
		expect(call).toHaveBeenCalledWith("nextend.tuang_tinta.riwayat", { status: "Disetujui" });
	});

	it("tinta satu kolom: Tambah lalu -/+ dibatasi stok, Ajukan menunggu video", async () => {
		const wrapper = await mountMobile();
		await wrapper.find('[data-test="tuang-baru-mobile"]').trigger("click");
		await flushPromises();
		expect(wrapper.find('[data-test="tinta-grid"]').exists()).toBe(false);
		expect(wrapper.findAll('[data-test="tinta-list"] li')).toHaveLength(3);
		// Kemasan belum diatur: tidak bisa dipilih
		expect(wrapper.find('[data-test="tambah-PRP-BLACK"]').exists()).toBe(false);
		await wrapper.find('[data-test="tambah-PRP-RED"]').trigger("click");
		const pilih = wrapper.find('[data-test="pilih-PRP-RED"]');
		expect(pilih.find('[data-test="qty"]').text()).toBe("1");
		expect(pilih.findAll("button")[1].element.disabled).toBe(true);
		expect(wrapper.find('[data-test="ajukan-tuang"]').element.disabled).toBe(true);
		expect(wrapper.text()).toContain("Rekam minimal 1 video saat menuang.");
		await pilih.findAll("button")[0].trigger("click");
		expect(wrapper.find('[data-test="pilih-PRP-RED"]').exists()).toBe(false);
	});

	it("tampilan komputer tetap memakai kotak 2 kolom", async () => {
		respond();
		const wrapper = await mountPanel();
		await bukaForm(wrapper);
		expect(wrapper.find('[data-test="tinta-grid"]').exists()).toBe(true);
		expect(wrapper.find('[data-test="tinta-list"]').exists()).toBe(false);
	});
});
