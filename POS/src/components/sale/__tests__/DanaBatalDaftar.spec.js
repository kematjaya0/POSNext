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

import DanaBatalDaftar from "@/components/sale/DanaBatalDaftar.vue";

const ASAL = "Nota batal (gagal terbit) SINV-1";
const DOC = {
	name: ASAL,
	asal: ASAL,
	creation: "2026-12-08T09:00:00",
	cabang: "UTAMA",
	kasir: "Kasir UTAMA",
	customer_name: "Pak Budi",
	keterangan: "Gagal terbit: Stok habis",
	total: 500000,
	uang: [{ payment_entry: "ACC-PAY-1", company: "PT · MJP", mode_of_payment: "Transfer BCA", amount: 500000 }],
};
const t = (wrapper, name) => wrapper.find(`[data-test="${name}"]`);

async function mountDaftar(items = [DOC]) {
	const wrapper = mount(DanaBatalDaftar, { props: { items }, global: { mocks: { __: globalThis.__ } } });
	await flushPromises();
	return wrapper;
}

describe("DanaBatalDaftar", () => {
	beforeEach(() => call.mockReset());

	it("shows the customer, branch, amount and why it waits", async () => {
		const wrapper = await mountDaftar();
		const row = t(wrapper, `dana-${ASAL}`);
		expect(row.text()).toContain("Pak Budi");
		expect(row.text()).toContain("UTAMA");
		expect(row.text()).toContain("Transfer BCA");
		expect(t(wrapper, "keterangan").text()).toContain("Stok habis");
	});

	it("needs a choice, then sends it", async () => {
		call.mockResolvedValue({});
		const wrapper = await mountDaftar();
		expect(t(wrapper, "simpan").attributes("disabled")).toBeDefined();
		expect(t(wrapper, "alasan-nonaktif").text()).toContain("dikembalikan atau dititip");
		await t(wrapper, "pilih-Dititip").setValue(true);
		await t(wrapper, "simpan").trigger("click");
		await flushPromises();
		expect(call).toHaveBeenCalledWith("nextend.dana_batal.putuskan", { asal: ASAL, perlakuan: "Dititip" });
		expect(wrapper.emitted("done")[0][0].message).toContain("dititip");
	});

	it("passes the server reason on refusal", async () => {
		const wrapper = await mountDaftar();
		call.mockImplementationOnce(async () => {
			throw { messages: ["Anda tidak bisa memutuskan uang transaksi yang Anda batalkan sendiri."] };
		});
		await t(wrapper, "pilih-Dikembalikan").setValue(true);
		await t(wrapper, "simpan").trigger("click");
		await flushPromises();
		expect(wrapper.emitted("error")[0][0]).toContain("batalkan sendiri");
	});

	it("is empty when nothing waits", async () => {
		const wrapper = await mountDaftar([]);
		expect(t(wrapper, "kosong").exists()).toBe(true);
	});
});
