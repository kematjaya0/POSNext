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

import ReferensiDobelDaftar from "@/components/sale/ReferensiDobelDaftar.vue";

const DOC = {
	name: "TRF-1",
	creation: "2026-12-08T09:00:00",
	cabang: "UTAMA",
	kasir: "Kasir UTAMA",
	customer_name: "Pak Budi",
	total: 200000,
	no_referensi: "123456",
	dokumen: ["SINV-9"],
	pesan: "No. referensi 123456 sudah dipakai untuk pembayaran SINV-1.",
	catatan_kasir: "bukti baru",
};
const t = (wrapper, name) => wrapper.find(`[data-test="${name}"]`);
const mountDaftar = async (items = [DOC]) => {
	const wrapper = mount(ReferensiDobelDaftar, { props: { items }, global: { mocks: { __: globalThis.__ } } });
	await flushPromises();
	return wrapper;
};

describe("ReferensiDobelDaftar", () => {
	beforeEach(() => call.mockReset());

	it("shows the warning, the cashier's note and the amount", async () => {
		const wrapper = await mountDaftar();
		expect(t(wrapper, "dobel-TRF-1").text()).toContain("Pak Budi");
		expect(t(wrapper, "pesan").text()).toContain("SINV-1");
		expect(t(wrapper, "catatan-kasir").text()).toContain("bukti baru");
	});

	it("approves with one click", async () => {
		call.mockResolvedValue(null);
		const wrapper = await mountDaftar();
		await t(wrapper, "setuju").trigger("click");
		await flushPromises();
		expect(call).toHaveBeenCalledWith("nextend.referensi_dobel.putuskan", { name: "TRF-1", keputusan: "setuju", alasan: "" });
		expect(wrapper.emitted("done")[0][0].message).toContain("TRF-1");
	});

	it("needs a reason to reject, and sends it", async () => {
		call.mockResolvedValue(null);
		const wrapper = await mountDaftar();
		await t(wrapper, "tolak").trigger("click");
		expect(t(wrapper, "konfirmasi-tolak").attributes("disabled")).toBeDefined();
		await t(wrapper, "alasan").setValue("bukti transfer lama");
		await t(wrapper, "konfirmasi-tolak").trigger("click");
		await flushPromises();
		expect(call).toHaveBeenCalledWith("nextend.referensi_dobel.putuskan", {
			name: "TRF-1",
			keputusan: "tolak",
			alasan: "bukti transfer lama",
		});
	});

	it("reports a server refusal and shows the empty state", async () => {
		call.mockImplementationOnce(async () => {
			throw { messages: ["Anda tidak bisa memutuskan transfer yang Anda catat sendiri."] };
		});
		const wrapper = await mountDaftar();
		await t(wrapper, "setuju").trigger("click");
		await flushPromises();
		expect(wrapper.emitted("error")[0][0]).toContain("catat sendiri");
		const kosong = await mountDaftar([]);
		expect(t(kosong, "kosong").exists()).toBe(true);
	});
});
