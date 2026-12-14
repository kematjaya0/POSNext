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

import OpnameKanisterPanel from "@/components/sale/OpnameKanisterPanel.vue";
import { lampirkanFoto, mockUpload } from "./fotoUpload.js";

const M = "nextend.opname_kanister";
const TINTA = [
	{ item_code: "PRP-BLUE", item_name: "TINTA PROPAN  BLUE", stock_uom: "Mililiter", saldo_kanister: 1500 },
	{ item_code: "PRP-RED", item_name: "TINTA PROPAN  RED", stock_uom: "Mililiter", saldo_kanister: -40 },
	...Array.from({ length: 12 }, (_, i) => ({
		item_code: `PRP-${i}`,
		item_name: `TINTA PROPAN  C${i}`,
		stock_uom: "Mililiter",
		saldo_kanister: 100 + i,
	})),
];
const BARU = {
	name: "OPN-0001",
	brand: "PROPAN",
	cabang: "UTAMA",
	posting_date: "2026-12-01",
	posting_time: "10:00:00",
	status: "Baru",
	diajukan_oleh: "SPG UTAMA",
	bisa_setujui: true,
	bisa_batal: true,
	bisa_tarik: false,
	tinta: [{ item_code: "PRP-BLUE", item_name: "TINTA PROPAN  BLUE", sisa_ml: 120, saldo_ml: 150, susut_ml: 30, rp_reklas: 2700 }],
};
const MILIK = {
	...BARU,
	name: "OPN-0002",
	bisa_setujui: false,
	bisa_tarik: true,
	tinta: [{ item_code: "PRP-RED", item_name: "TINTA PROPAN  RED", sisa_ml: 0 }],
};

function respond({ groups = ["G1"], items = [], brands = ["PROPAN"], tinta = TINTA } = {}) {
	call.mockImplementation(async (method, args) => {
		if (method === "nextend.tuang_tinta.get_context")
			return { allowed: true, warehouse_groups: groups, labels: { G1: "UTAMA", G2: "DKB" } };
		if (method === "nextend.tuang_tinta.get_brands") return brands;
		if (method === `${M}.get_tinta`) return tinta;
		if (method === `${M}.riwayat`) return args.status === "Baru" ? items : [];
		if (method === `${M}.simpan`) return "OPN-0002";
		if (method === `${M}.batalkan`) return null;
		return null;
	});
}

async function mountPanel() {
	const wrapper = mount(OpnameKanisterPanel, {
		props: { active: true },
		global: { mocks: { __: globalThis.__ } },
	});
	await flushPromises();
	return wrapper;
}

async function bukaForm(wrapper) {
	await wrapper.find('[data-test="opname-baru"]').trigger("click");
	await flushPromises();
}

async function isi(wrapper, code, value) {
	await wrapper.find(`[data-test="isi-${code}"]`).setValue(value);
}

describe("OpnameKanisterPanel", () => {
	beforeEach(() => {
		call.mockReset();
		mockUpload();
	});

	it("memuat daftar Baru saat tab aktif", async () => {
		respond({ items: [BARU] });
		const wrapper = await mountPanel();
		expect(call).toHaveBeenCalledWith(`${M}.riwayat`, { status: "Baru" });
		const row = wrapper.find('[data-test="opname-OPN-0001"]');
		expect(row.text()).toContain("BLUE");
		expect(row.text()).toContain("120 ml");
		expect(row.text()).toContain("SPG UTAMA");
		// Penyetuju melihat saldo komputer dan Rp yang jadi biaya penyesuaian.
		expect(row.text()).toContain("150 ml");
		expect(row.text()).toContain("Jadi biaya penyesuaian Rp 2.700");
		expect(row.text()).not.toMatch(/reklas/i);
	});

	it("form tidak menampilkan saldo meski server mengirimnya", async () => {
		respond();
		const wrapper = await mountPanel();
		await bukaForm(wrapper);
		expect(call).toHaveBeenCalledWith(`${M}.get_tinta`, { warehouse_group: "G1", brand: "PROPAN" });
		const grid = wrapper.find('[data-test="tinta-grid"]');
		expect(grid.findAll('[data-test^="tinta-"]')).toHaveLength(14);
		const blue = wrapper.find('[data-test="tinta-PRP-BLUE"]');
		expect(blue.text()).not.toContain("1.500");
		expect(blue.text()).not.toContain("Di mesin");
		expect(wrapper.find('[data-test="isi-PRP-BLUE"]').exists()).toBe(true);
	});

	it("mengirim hanya tinta yang diisi, termasuk 0, lalu kembali ke daftar", async () => {
		respond();
		const wrapper = await mountPanel();
		await bukaForm(wrapper);
		await isi(wrapper, "PRP-BLUE", "120");
		await isi(wrapper, "PRP-RED", "0");
		await lampirkanFoto(wrapper, 2);

		await wrapper.find('[data-test="ajukan-opname"]').trigger("click");
		await flushPromises();
		const send = call.mock.calls.find(([method]) => method === `${M}.simpan`)[1];
		expect(JSON.parse(send.items)).toEqual([
			{ item_code: "PRP-BLUE", sisa_ml: 120 },
			{ item_code: "PRP-RED", sisa_ml: 0 },
		]);
		expect(send.client_request_id).toBeTruthy();
		expect(JSON.parse(send.foto)).toEqual(["FILE-1", "FILE-2"]);
		expect(wrapper.find('[data-test="opname-notice"]').text()).toContain("OPN-0002 diajukan");
		expect(wrapper.find('[data-test="daftar-opname"]').exists()).toBe(true);
	});

	it("id permintaan sama saat ajukan diulang dengan isi yang sama", async () => {
		respond();
		const wrapper = await mountPanel();
		await bukaForm(wrapper);
		await isi(wrapper, "PRP-BLUE", "120");
		await lampirkanFoto(wrapper);

		call.mockImplementationOnce(async () => {
			throw new Error("Jaringan putus");
		});
		await wrapper.find('[data-test="ajukan-opname"]').trigger("click");
		await flushPromises();
		expect(wrapper.find('[data-test="opname-error"]').text()).toContain("Jaringan putus");

		respond();
		await wrapper.find('[data-test="ajukan-opname"]').trigger("click");
		await flushPromises();
		const sends = call.mock.calls.filter(([method]) => method === `${M}.simpan`);
		expect(sends).toHaveLength(2);
		expect(sends[0][1].client_request_id).toBe(sends[1][1].client_request_id);
	});

	it("tombol Ajukan nonaktif dengan alasan saat belum ada tinta diisi", async () => {
		respond();
		const wrapper = await mountPanel();
		await bukaForm(wrapper);

		expect(wrapper.find('[data-test="ajukan-opname"]').element.disabled).toBe(true);
		expect(wrapper.find('[data-test="alasan-nonaktif"]').text()).toContain("Isi sisa fisik minimal satu tinta");
	});

	it("foto wajib minimal sejumlah tinta yang diisi", async () => {
		respond();
		const wrapper = await mountPanel();
		await bukaForm(wrapper);
		await isi(wrapper, "PRP-BLUE", "120");
		await isi(wrapper, "PRP-RED", "0");
		await isi(wrapper, "PRP-0", "5");
		const ajukan = () => wrapper.find('[data-test="ajukan-opname"]').element;
		const alasan = () => wrapper.find('[data-test="alasan-nonaktif"]').text();
		expect(ajukan().disabled).toBe(true);
		expect(alasan()).toContain("Lampirkan 3 foto lagi");

		await lampirkanFoto(wrapper, 2);
		expect(alasan()).toContain("Lampirkan 1 foto lagi");
		await lampirkanFoto(wrapper);
		expect(ajukan().disabled).toBe(false);

		// Tinta yang dikosongkan lagi menurunkan syaratnya; foto yang dihapus menaikkannya.
		await wrapper.find('[data-test="foto-0"] button').trigger("click");
		expect(alasan()).toContain("Lampirkan 1 foto lagi");
		await isi(wrapper, "PRP-0", "");
		expect(ajukan().disabled).toBe(false);
	});

	it("daftar menampilkan foto opname", async () => {
		respond({ items: [{ ...BARU, foto: ["/private/files/o1.jpg", "/private/files/o2.jpg"] }] });
		const wrapper = await mountPanel();
		const links = wrapper.findAll('[data-test="opname-OPN-0001"] [data-test="daftar-foto"] a');
		expect(links.map((a) => a.attributes("href"))).toEqual(["/private/files/o1.jpg", "/private/files/o2.jpg"]);
	});

	it("menampilkan pesan error server apa adanya", async () => {
		respond();
		const wrapper = await mountPanel();
		await bukaForm(wrapper);
		await isi(wrapper, "PRP-BLUE", "120");
		await lampirkanFoto(wrapper);
		call.mockImplementationOnce(async () => {
			throw { messages: ["Opname OPN-0001 untuk kanister ini masih menunggu persetujuan."] };
		});

		await wrapper.find('[data-test="ajukan-opname"]').trigger("click");
		await flushPromises();
		expect(wrapper.find('[data-test="opname-error"]').text()).toContain("masih menunggu persetujuan");
	});

	it("tombol Tarik hanya untuk permohonan sendiri yang masih Baru", async () => {
		respond({ items: [BARU, MILIK] });
		const wrapper = await mountPanel();
		expect(wrapper.find('[data-test="opname-OPN-0002"] [data-test="tarik"]').exists()).toBe(true);
		expect(wrapper.find('[data-test="opname-OPN-0001"] [data-test="tarik"]').exists()).toBe(false);

		await wrapper.find('[data-test="opname-OPN-0002"] [data-test="tarik"]').trigger("click");
		await flushPromises();
		expect(call).toHaveBeenCalledWith(`${M}.batalkan`, { name: "OPN-0002" });
	});

	it("membaca angka format Indonesia: 12,5 dan 1.250", async () => {
		respond();
		const wrapper = await mountPanel();
		await bukaForm(wrapper);
		await isi(wrapper, "PRP-BLUE", "12,5");
		await isi(wrapper, "PRP-RED", "1.250");
		await lampirkanFoto(wrapper, 2);

		await wrapper.find('[data-test="ajukan-opname"]').trigger("click");
		await flushPromises();
		const send = call.mock.calls.find(([method]) => method === `${M}.simpan`)[1];
		expect(JSON.parse(send.items)).toEqual([
			{ item_code: "PRP-BLUE", sisa_ml: 12.5 },
			{ item_code: "PRP-RED", sisa_ml: 1250 },
		]);
	});

	it("isian yang tidak bisa dibaca ditandai dan menahan Ajukan", async () => {
		respond();
		const wrapper = await mountPanel();
		await bukaForm(wrapper);
		await isi(wrapper, "PRP-BLUE", "120");
		await isi(wrapper, "PRP-RED", "12.5");

		expect(wrapper.find('[data-test="salah-PRP-RED"]').text()).toContain("koma");
		expect(wrapper.find('[data-test="ajukan-opname"]').element.disabled).toBe(true);
		expect(wrapper.find('[data-test="alasan-nonaktif"]').text()).toContain("RED");
		await wrapper.find('[data-test="ajukan-opname"]').trigger("click");
		await flushPromises();
		expect(call.mock.calls.some(([method]) => method === `${M}.simpan`)).toBe(false);

		await isi(wrapper, "PRP-RED", "abc");
		expect(wrapper.find('[data-test="salah-PRP-RED"]').exists()).toBe(true);
		await isi(wrapper, "PRP-RED", "12,5");
		expect(wrapper.find('[data-test="salah-PRP-RED"]').exists()).toBe(false);
		await lampirkanFoto(wrapper, 2);
		expect(wrapper.find('[data-test="ajukan-opname"]').element.disabled).toBe(false);
	});
});

describe("OpnameKanisterPanel di HP (prop mobile)", () => {
	beforeEach(() => call.mockReset());

	async function mountMobile(items = []) {
		respond({ items });
		const wrapper = mount(OpnameKanisterPanel, { props: { active: true, mobile: true }, global: { mocks: { __: globalThis.__ } } });
		await flushPromises();
		return wrapper;
	}

	it("satu baris per kanister dengan kotak ml; alasan tombol mati terlihat", async () => {
		const wrapper = await mountMobile();
		await wrapper.find('[data-test="opname-baru-mobile"]').trigger("click");
		await flushPromises();
		expect(wrapper.find('[data-test="tinta-grid"]').exists()).toBe(false);
		expect(wrapper.findAll('[data-test="tinta-list"] li')).toHaveLength(TINTA.length);
		expect(wrapper.find('[data-test="ajukan-opname"]').element.disabled).toBe(true);
		expect(wrapper.find('[data-test="alasan-nonaktif"]').text()).toBe("Isi sisa fisik minimal satu tinta dulu.");
		await wrapper.find('[data-test="isi-PRP-BLUE"]').setValue("12,x");
		expect(wrapper.find('[data-test="salah-PRP-BLUE"]').exists()).toBe(true);
		await wrapper.find('[data-test="isi-PRP-BLUE"]').setValue("1.200");
		expect(wrapper.find('[data-test="alasan-nonaktif"]').text()).toContain("Lampirkan 1 foto lagi");
	});

	it("Tarik milik sendiri tetap ada di HP", async () => {
		const wrapper = await mountMobile([MILIK]);
		await wrapper.find('[data-test="tarik"]').trigger("click");
		await flushPromises();
		expect(call).toHaveBeenCalledWith(`${M}.batalkan`, { name: "OPN-0002" });
	});
});
