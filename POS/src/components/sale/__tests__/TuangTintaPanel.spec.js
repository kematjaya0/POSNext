// @vitest-environment jsdom
import { flushPromises, mount } from "@vue/test-utils";
import { beforeEach, describe, expect, it, vi } from "vitest";

const call = vi.fn();
vi.mock("@/utils/apiWrapper", () => ({ call: (...args) => call(...args) }));
vi.mock("frappe-ui", () => ({
	Button: {
		props: ["disabled", "loading"],
		template: "<button :disabled=\"disabled\" @click=\"$emit('click')\"><slot /></button>",
		emits: ["click"],
	},
}));
globalThis.__ = (s, args = []) => String(s).replace(/\{(\d+)\}/g, (_, i) => args[i]);

import TuangTintaPanel from "@/components/sale/TuangTintaPanel.vue";

const M = "nextend.tuang_tinta";
const TINTA = [
	{ item_code: "DLX-YEL", item_name: "Kuning", uom: "Liter", isi: 1000, stok_kemasan: 3, error: null },
	{ item_code: "DLX-RED", item_name: "Merah", uom: "Liter", isi: 1000, stok_kemasan: 1, error: null },
	{ item_code: "DLX-NOPACK", item_name: "Hitam", uom: null, isi: null, stok_kemasan: 0, error: "Tinta DLX-NOPACK belum punya kemasan." },
];
const PENDING = {
	name: "TT-0001",
	brand: "DULUX",
	posting_time: "09:15:00",
	status: "Diajukan",
	tinta: [{ item_name: "Kuning", qty_kemasan: 2, uom: "Liter" }],
	bisa_tarik: false,
	bisa_putuskan: true,
	bisa_batal: false,
};

let list;

function respond({ groups = ["Cabang A"], riwayat = [] } = {}) {
	list = riwayat;
	call.mockImplementation(async (method, args) => {
		if (method === `${M}.get_context`) return { allowed: true, warehouse_groups: groups };
		if (method === `${M}.get_brands`) return ["DULUX"];
		if (method === `${M}.get_tinta`) return TINTA;
		if (method === `${M}.riwayat`) return list;
		if (method === `${M}.simpan`) return "TT-0002";
		return null;
	});
}

async function mountPanel() {
	const wrapper = mount(TuangTintaPanel, { props: { active: true }, global: { mocks: { __: globalThis.__ } } });
	await flushPromises();
	return wrapper;
}

function button(wrapper, text) {
	return wrapper.findAll("button").find((b) => b.text() === text);
}

describe("TuangTintaPanel", () => {
	beforeEach(() => call.mockReset());

	it("memilih brand tunggal otomatis dan menampilkan stok dalam kemasan", async () => {
		respond();
		const wrapper = await mountPanel();
		expect(call).toHaveBeenCalledWith(`${M}.get_tinta`, { warehouse_group: "Cabang A", brand: "DULUX" });
		const yellow = wrapper.find('[data-test="tinta-DLX-YEL"]');
		expect(yellow.text()).toContain("Stok 3 Liter (1.000 ml per Liter)");
		const noPack = wrapper.find('[data-test="tinta-DLX-NOPACK"]');
		expect(noPack.element.disabled).toBe(true);
		expect(noPack.text()).toContain("belum punya kemasan");
	});

	it("stepper kemasan utuh dibatasi stok, nol menghapus baris", async () => {
		respond();
		const wrapper = await mountPanel();
		await wrapper.find('[data-test="tinta-DLX-RED"]').trigger("click");
		const row = wrapper.find('[data-test="pilih-DLX-RED"]');
		expect(row.find('[data-test="qty"]').text()).toBe("1");
		expect(row.text()).toContain("= 1.000 ml");
		const plus = row.find('button[aria-label="Tambah"]');
		expect(plus.element.disabled).toBe(true);
		await row.find('button[aria-label="Kurangi"]').trigger("click");
		expect(wrapper.find('[data-test="pilih-DLX-RED"]').exists()).toBe(false);
	});

	it("mengajukan dengan id permintaan yang sama saat dikirim ulang", async () => {
		respond();
		const wrapper = await mountPanel();
		await wrapper.find('[data-test="tinta-DLX-YEL"]').trigger("click");
		await wrapper.find('[data-test="pilih-DLX-YEL"]').find('button[aria-label="Tambah"]').trigger("click");

		call.mockImplementationOnce(async () => {
			throw new Error("Jaringan putus");
		});
		await wrapper.find('[data-test="ajukan-tuang"]').trigger("click");
		await flushPromises();
		expect(wrapper.find('[data-test="tuang-error"]').text()).toContain("Jaringan putus");

		respond();
		await wrapper.find('[data-test="ajukan-tuang"]').trigger("click");
		await flushPromises();
		const sends = call.mock.calls.filter(([method]) => method === `${M}.simpan`);
		expect(sends).toHaveLength(2);
		expect(sends[0][1].client_request_id).toBe(sends[1][1].client_request_id);
		expect(JSON.parse(sends[1][1].items)).toEqual([{ item_code: "DLX-YEL", qty_kemasan: 2 }]);
		expect(wrapper.find('[data-test="tuang-notice"]').text()).toContain("menunggu persetujuan Kepala Toko");
		expect(wrapper.find('[data-test="ringkasan"]').exists()).toBe(false);
	});

	it("kepala toko menyetujui atau menolak dengan alasan", async () => {
		respond({ riwayat: [PENDING] });
		const wrapper = await mountPanel();
		const card = () => wrapper.find('[data-test="tuang-TT-0001"]');
		expect(card().text()).toContain("Kuning 2 Liter");

		await card().find('[data-test="setujui"]').trigger("click");
		await flushPromises();
		expect(call).toHaveBeenCalledWith(`${M}.setujui`, { name: "TT-0001" });

		await card().find('[data-test="tolak"]').trigger("click");
		const kirim = card().find('[data-test="kirim-alasan"]');
		expect(kirim.element.disabled).toBe(true);
		await card().find('[data-test="alasan"]').setValue("jumlah salah");
		await card().find('[data-test="kirim-alasan"]').trigger("click");
		await flushPromises();
		expect(call).toHaveBeenCalledWith(`${M}.tolak`, { name: "TT-0001", alasan: "jumlah salah" });
	});

	it("SPG hanya melihat tombol tarik untuk pengajuannya", async () => {
		respond({ riwayat: [{ ...PENDING, bisa_putuskan: false, bisa_tarik: true }] });
		const wrapper = await mountPanel();
		const card = wrapper.find('[data-test="tuang-TT-0001"]');
		expect(card.find('[data-test="setujui"]').exists()).toBe(false);
		await card.find('[data-test="tarik"]').trigger("click");
		await flushPromises();
		expect(call).toHaveBeenCalledWith(`${M}.tarik`, { name: "TT-0001" });
	});

	it("filter menunggu persetujuan memanggil riwayat per status", async () => {
		respond();
		const wrapper = await mountPanel();
		await wrapper.find('select[aria-label="Tampilkan"]').setValue("Diajukan");
		await flushPromises();
		expect(call).toHaveBeenCalledWith(`${M}.riwayat`, { warehouse_group: "Cabang A", status: "Diajukan" });
		expect(button(wrapper, "Refresh")).toBeTruthy();
	});
});

describe("TuangTintaPanel tanpa akses", () => {
	it("menampilkan error server, bukan pesan tanpa akses", async () => {
		call.mockReset();
		call.mockImplementation(async () => {
			throw new Error("Not permitted");
		});
		const wrapper = mount(TuangTintaPanel, { props: { active: true }, global: { mocks: { __: globalThis.__ } } });
		await flushPromises();
		expect(wrapper.find('[data-test="tuang-error"]').text()).toContain("Not permitted");
		expect(wrapper.text()).not.toContain("tidak punya akses");
	});
});
