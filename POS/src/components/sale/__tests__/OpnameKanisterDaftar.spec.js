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

import OpnameKanisterDaftar from "@/components/sale/OpnameKanisterDaftar.vue";

const M = "nextend.opname_kanister";
const DOC = {
	name: "OPN-0001",
	brand: "PROPAN",
	cabang: "UTAMA",
	posting_date: "2026-12-01",
	posting_time: "10:00:00",
	status: "Baru",
	diajukan_oleh: "SPG UTAMA",
	bisa_setujui: true,
	bisa_batal: true,
	tinta: [
		{ item_code: "PRP-BLUE", item_name: "TINTA PROPAN  BLUE", sisa_ml: 120 },
		{ item_code: "PRP-RED", item_name: "TINTA PROPAN  RED", sisa_ml: 50 },
	],
};
const PRATINJAU = {
	ambang_persen: 5,
	hambatan: [],
	items: [
		{
			item_code: "PRP-BLUE",
			item_name: "TINTA PROPAN  BLUE",
			sisa_ml: 120,
			saldo_ml: 150,
			susut_ml: 30,
			susut_persen: 6,
			rp_reklas: 2700,
			hpp_per_ml: 450,
			perlu_hpp: false,
			perlu_catatan: false,
		},
		{
			item_code: "PRP-RED",
			item_name: "TINTA PROPAN  RED",
			sisa_ml: 50,
			saldo_ml: 20,
			susut_ml: -30,
			susut_persen: -150,
			rp_reklas: 0,
			hpp_per_ml: 300,
			perlu_hpp: false,
			perlu_catatan: true,
		},
	],
};

function respond({ pratinjau = PRATINJAU } = {}) {
	call.mockImplementation(async (method) => {
		if (method === `${M}.pratinjau`) return pratinjau;
		if (method === `${M}.setujui`) return null;
		if (method === `${M}.batalkan`) return null;
		return null;
	});
}

async function mountDaftar(items = [DOC]) {
	const wrapper = mount(OpnameKanisterDaftar, {
		props: { items, loading: false },
		global: { mocks: { __: globalThis.__ } },
	});
	await flushPromises();
	return wrapper;
}

async function periksa(wrapper, name = "OPN-0001") {
	await wrapper.find(`[data-test="opname-${name}"] [data-test="periksa"]`).trigger("click");
	await flushPromises();
}

describe("OpnameKanisterDaftar", () => {
	beforeEach(() => call.mockReset());

	it("penyetuju melihat foto opname sebelum memeriksa", async () => {
		respond();
		const wrapper = await mountDaftar([{ ...DOC, foto: ["/private/files/o1.jpg"] }]);
		const link = wrapper.find('[data-test="opname-OPN-0001"] [data-test="daftar-foto"] a');
		expect(link.attributes("href")).toBe("/private/files/o1.jpg");
		expect(link.attributes("target")).toBe("_blank");
	});

	it("Periksa menampilkan baris tinta dan ambang", async () => {
		respond();
		const wrapper = await mountDaftar();
		await periksa(wrapper);

		expect(call).toHaveBeenCalledWith(`${M}.pratinjau`, { name: "OPN-0001" });
		const card = wrapper.find('[data-test="opname-OPN-0001"]');
		const blue = card.find('[data-test="baris-PRP-BLUE"]');
		expect(blue.text()).toContain("BLUE");
		expect(blue.text()).toContain("120");
		expect(blue.text()).toContain("150");
		expect(blue.text()).toContain("30");
		expect(blue.text()).toContain("6%");
		expect(blue.text()).toContain("2.700");
		expect(card.text()).toContain("Susut sampai 5% tetap di HPP Tinta");
		expect(card.find('[data-test="baris-PRP-RED"]').text()).toContain("Lebih 30 ml");
	});

	it("hambatan menonaktifkan Setujui dengan alasannya", async () => {
		respond({ pratinjau: { ...PRATINJAU, hambatan: ["Tuang Tinta TT-0001 belum diputuskan."] } });
		const wrapper = await mountDaftar();
		await periksa(wrapper);

		expect(wrapper.find('[data-test="hambatan"]').text()).toContain("TT-0001");
		const setujui = wrapper.find('[data-test="setujui"]');
		expect(setujui.element.disabled).toBe(true);
		expect(wrapper.find('[data-test="alasan-setujui"]').text()).toContain("TT-0001");
	});

	it("catatan wajib menonaktifkan Setujui sampai diisi", async () => {
		respond();
		const wrapper = await mountDaftar();
		await periksa(wrapper);

		const setujui = () => wrapper.find('[data-test="setujui"]');
		expect(setujui().element.disabled).toBe(true);
		expect(wrapper.find('[data-test="alasan-setujui"]').text()).toContain("Wajib");

		const catatan = wrapper.find('[data-test="catatan-PRP-RED"]');
		expect(catatan.exists()).toBe(true);
		await catatan.setValue("isi kanister lama");
		expect(setujui().element.disabled).toBe(false);
	});

	it("Setujui mengirim HPP per ml dan catatan", async () => {
		respond();
		const wrapper = await mountDaftar();
		await periksa(wrapper);
		await wrapper.find('[data-test="hpp-PRP-RED"]').setValue("350");
		await wrapper.find('[data-test="catatan-PRP-RED"]').setValue("isi kanister lama");

		await wrapper.find('[data-test="setujui"]').trigger("click");
		await flushPromises();
		const send = call.mock.calls.find(([method]) => method === `${M}.setujui`)[1];
		expect(send.name).toBe("OPN-0001");
		expect(JSON.parse(send.items)).toEqual([
			{ item_code: "PRP-BLUE", hpp_per_ml: 450, catatan: "" },
			{ item_code: "PRP-RED", hpp_per_ml: 350, catatan: "isi kanister lama" },
		]);
		const done = wrapper.emitted("done");
		expect(done[0][0].message).toContain("OPN-0001 disetujui");
		expect(done[0][0].message).toContain("2.700");
	});

	it("Tolak tanpa alasan tidak memanggil server", async () => {
		respond();
		const wrapper = await mountDaftar();
		await wrapper.find('[data-test="tolak"]').trigger("click");
		const konfirmasi = wrapper.find('[data-test="konfirmasi-tolak"]');
		expect(konfirmasi.element.disabled).toBe(true);
		await konfirmasi.trigger("click");
		await flushPromises();
		expect(call).not.toHaveBeenCalledWith(`${M}.batalkan`, expect.anything());

		await wrapper.find('[data-test="alasan"]').setValue("  salah ukur  ");
		await wrapper.find('[data-test="konfirmasi-tolak"]').trigger("click");
		await flushPromises();
		expect(call).toHaveBeenCalledWith(`${M}.batalkan`, { name: "OPN-0001", alasan: "salah ukur" });
	});

	it("meneruskan error server lewat event error", async () => {
		respond();
		const wrapper = await mountDaftar();
		await periksa(wrapper);
		await wrapper.find('[data-test="catatan-PRP-RED"]').setValue("isi lama");
		call.mockImplementationOnce(async () => {
			throw { messages: ["Stok tinta berubah sejak pratinjau."] };
		});

		await wrapper.find('[data-test="setujui"]').trigger("click");
		await flushPromises();
		expect(wrapper.emitted("error")[0][0]).toContain("Stok tinta berubah");
	});

	it("permohonan dari Kepala Toko menampilkan alasan tanpa tombol Setujui", async () => {
		respond();
		const kepala = {
			...DOC,
			bisa_setujui: false,
			alasan_tidak_bisa: "Permohonan ini diajukan Kepala Toko, jadi harus disetujui administrator atau owner.",
		};
		const wrapper = await mountDaftar([kepala]);
		const card = wrapper.find('[data-test="opname-OPN-0001"]');
		expect(card.text()).toContain("diajukan Kepala Toko");
		expect(card.find('[data-test="periksa"]').exists()).toBe(false);
		expect(card.find('[data-test="setujui"]').exists()).toBe(false);
	});

	it("memakai bahasa biasa, bukan istilah akuntansi", async () => {
		respond();
		const wrapper = await mountDaftar();
		await periksa(wrapper);
		const blue = wrapper.find('[data-test="baris-PRP-BLUE"]').text();
		expect(blue).toContain("Jadi biaya penyesuaian Rp 2.700");
		expect(wrapper.text()).not.toMatch(/reklas/i);
	});

	it("HPP awal tampil format Indonesia dan HPP 450,5 terkirim sebagai 450.5", async () => {
		const items = PRATINJAU.items.map((row) =>
			row.item_code === "PRP-RED" ? { ...row, hpp_per_ml: 466.6666667 } : row
		);
		respond({ pratinjau: { ...PRATINJAU, items } });
		const wrapper = await mountDaftar();
		await periksa(wrapper);
		const hpp = wrapper.find('[data-test="hpp-PRP-RED"]');
		expect(hpp.element.value).toBe("466,6666667");

		await hpp.setValue("450,5");
		await wrapper.find('[data-test="catatan-PRP-RED"]').setValue("isi lama");
		await wrapper.find('[data-test="setujui"]').trigger("click");
		await flushPromises();
		const send = call.mock.calls.find(([method]) => method === `${M}.setujui`)[1];
		const red = JSON.parse(send.items).find((row) => row.item_code === "PRP-RED");
		expect(red.hpp_per_ml).toBe(450.5);
	});

	it("HPP yang tidak bisa dibaca menahan Setujui dengan alasannya", async () => {
		respond();
		const wrapper = await mountDaftar();
		await periksa(wrapper);
		await wrapper.find('[data-test="catatan-PRP-RED"]').setValue("isi lama");
		await wrapper.find('[data-test="hpp-PRP-RED"]').setValue("abc");

		expect(wrapper.find('[data-test="setujui"]').element.disabled).toBe(true);
		const alasan = wrapper.find('[data-test="alasan-setujui"]').text();
		expect(alasan).toContain("HPP");
		expect(alasan).toContain("RED");
		await wrapper.find('[data-test="setujui"]').trigger("click");
		expect(call.mock.calls.some(([method]) => method === `${M}.setujui`)).toBe(false);
	});

	it("opname pertama tampil sebagai saldo awal: tanpa susut, tanpa wajib catatan", async () => {
		const awal = {
			item_code: "PRP-RED",
			item_name: "TINTA PROPAN  RED",
			sisa_ml: 10,
			saldo_ml: 0,
			susut_ml: 0,
			susut_persen: null,
			rp_reklas: 0,
			hpp_per_ml: 30,
			saldo_awal: true,
			perlu_hpp: false,
			perlu_catatan: false,
		};
		respond({ pratinjau: { ...PRATINJAU, items: [awal] } });
		const wrapper = await mountDaftar();
		await periksa(wrapper);

		const baris = wrapper.find('[data-test="baris-PRP-RED"]');
		expect(baris.find('[data-test="saldo-awal"]').text()).toContain("Saldo awal 10 ml · Rp 300");
		expect(baris.text()).not.toContain("Susut");
		expect(baris.text()).not.toContain("Wajib");
		expect(wrapper.find('[data-test="alasan-setujui"]').exists()).toBe(false);
		expect(wrapper.find('[data-test="setujui"]').element.disabled).toBe(false);

		// Nilai mengikuti HPP per ml yang diubah penyetuju.
		await wrapper.find('[data-test="hpp-PRP-RED"]').setValue("40");
		expect(wrapper.find('[data-test="saldo-awal"]').text()).toContain("Rp 400");
	});

	it("saldo awal tanpa HPP per ml menahan Setujui", async () => {
		const awal = {
			item_code: "PRP-RED",
			item_name: "TINTA PROPAN  RED",
			sisa_ml: 10,
			saldo_ml: 0,
			susut_ml: 0,
			rp_reklas: 0,
			hpp_per_ml: 0,
			saldo_awal: true,
			perlu_hpp: true,
			perlu_catatan: false,
		};
		respond({ pratinjau: { ...PRATINJAU, items: [awal] } });
		const wrapper = await mountDaftar();
		await periksa(wrapper);
		expect(wrapper.find('[data-test="setujui"]').element.disabled).toBe(true);
		expect(wrapper.find('[data-test="alasan-setujui"]').text()).toContain("Isi HPP per ml RED");
		await wrapper.find('[data-test="hpp-PRP-RED"]').setValue("30");
		expect(wrapper.find('[data-test="setujui"]').element.disabled).toBe(false);
	});
});
