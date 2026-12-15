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

import TutupSoDaftar from "@/components/sale/TutupSoDaftar.vue";

const DOC = {
	name: "G-1",
	kode_grup: "G-1",
	customer: "C1",
	customer_name: "Toko Sinar",
	cabang: "UTAMA",
	alasan: "Barang tidak ada lagi",
	diajukan_oleh: "Dewi",
	diajukan_pada: "2026-12-14 10:00:00",
	sisa_uang_muka: 400000,
	perlu_pilihan_dana: true,
	orders: [
		{ name: "SO-1", company: "PT · MJP", grand_total: 1000000 },
		{ name: "SO-2", company: "CV · BIS", grand_total: 250000 },
	],
	barang: [{ item_name: "Cat", uom: "Pail", qty: 5, terkirim: 3, sisa: 2 }],
};
const t = (wrapper, name) => wrapper.find(`[data-test="${name}"]`);

async function mountDaftar(items = [DOC]) {
	const wrapper = mount(TutupSoDaftar, { props: { items }, global: { mocks: { __: globalThis.__ } } });
	await flushPromises();
	return wrapper;
}

describe("TutupSoDaftar", () => {
	beforeEach(() => call.mockReset());

	it("shows one row per group with both SO, the reason and the remaining goods", async () => {
		const wrapper = await mountDaftar();
		const row = t(wrapper, "tutup-G-1");
		expect(row.text()).toContain("Toko Sinar");
		expect(row.text()).toContain("SO-1");
		expect(row.text()).toContain("SO-2");
		expect(t(wrapper, "alasan-pengajuan").text()).toContain("Barang tidak ada lagi");
		expect(t(wrapper, "barang").text()).toContain("Sisa 2 Pail");
	});

	it("needs the money choice before approving, then sends it", async () => {
		call.mockResolvedValue({});
		const wrapper = await mountDaftar();
		expect(t(wrapper, "setuju").attributes("disabled")).toBeDefined();
		expect(t(wrapper, "alasan-nonaktif").text()).toContain("dikembalikan atau dititip");
		await t(wrapper, "pilih-Dititip").setValue(true);
		await t(wrapper, "setuju").trigger("click");
		await flushPromises();
		expect(call).toHaveBeenCalledWith("nextend.penjualan_grup.tutup.setujui_tutup", { kode_grup: "G-1", perlakuan: "Dititip" });
		expect(wrapper.emitted("done")[0][0].message).toContain("G-1");
	});

	it("approves right away when no advance is left", async () => {
		call.mockResolvedValue({});
		const wrapper = await mountDaftar([{ ...DOC, sisa_uang_muka: 0, perlu_pilihan_dana: false }]);
		expect(t(wrapper, "pilih-Dititip").exists()).toBe(false);
		await t(wrapper, "setuju").trigger("click");
		await flushPromises();
		expect(call).toHaveBeenCalledWith("nextend.penjualan_grup.tutup.setujui_tutup", { kode_grup: "G-1", perlakuan: null });
	});

	it("rejecting needs a reason", async () => {
		call.mockResolvedValue({});
		const wrapper = await mountDaftar();
		await t(wrapper, "tolak").trigger("click");
		expect(t(wrapper, "konfirmasi-tolak").attributes("disabled")).toBeDefined();
		await t(wrapper, "alasan").setValue("Barang datang besok");
		await t(wrapper, "konfirmasi-tolak").trigger("click");
		await flushPromises();
		expect(call).toHaveBeenCalledWith("nextend.penjualan_grup.tutup.tolak_tutup", { kode_grup: "G-1", alasan: "Barang datang besok" });
	});

	it("passes the server reason on refusal", async () => {
		const wrapper = await mountDaftar([{ ...DOC, perlu_pilihan_dana: false }]);
		call.mockImplementationOnce(async () => {
			throw { messages: ["Pengajuan tutup pesanan tidak boleh disetujui atau ditolak oleh pengajunya sendiri."] };
		});
		await t(wrapper, "setuju").trigger("click");
		await flushPromises();
		expect(wrapper.emitted("error")[0][0]).toContain("pengajunya sendiri");
	});

	it("is empty when nothing waits", async () => {
		const wrapper = await mountDaftar([]);
		expect(t(wrapper, "kosong").exists()).toBe(true);
	});
});
