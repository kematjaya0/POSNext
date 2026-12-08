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

import BatalNotaDaftar from "@/components/sale/BatalNotaDaftar.vue";

const DOC = {
	name: "BN-0001",
	creation: "2026-12-06T09:00:00",
	cabang: "UTAMA",
	kasir: "Kasir UTAMA",
	alasan: "Stok fisik kosong",
	keterangan: "rak kosong",
	perlu_audit: 1,
	foto: ["/private/files/a.jpg"],
	nota: [{ name: "TXPOS-1", company: "PT · MJP", customer_name: "Pak Budi", grand_total: 300000 }],
	barang: [{ sales_invoice: "TXPOS-1", item_name: "DULUX BASE 2,5L", qty: 2, uom: "Nos", stok_komputer: 8, stock_uom: "Nos" }],
	total_tunai: 300000,
	total_non_tunai: 0,
};

const t = (wrapper, name) => wrapper.find(`[data-test="${name}"]`);

async function mountDaftar(items = [DOC]) {
	const wrapper = mount(BatalNotaDaftar, { props: { items }, global: { mocks: { __: globalThis.__ } } });
	await flushPromises();
	return wrapper;
}

describe("BatalNotaDaftar", () => {
	beforeEach(() => call.mockReset());

	it("menampilkan alasan, nota, stok komputer dan uang", async () => {
		const wrapper = await mountDaftar();
		const row = t(wrapper, "batal-BN-0001");
		expect(row.text()).toContain("Stok fisik kosong");
		expect(row.text()).toContain("Kasir UTAMA");
		expect(row.text()).toContain("TXPOS-1");
		expect(row.text()).toContain("Stok komputer 8 Nos");
		expect(t(wrapper, "tunai").text()).toContain("Tunai");
		expect(t(wrapper, "keterangan").text()).toBe("rak kosong");
	});

	it("menyetujui dengan Perlu audit tercentang dari awal, bisa dimatikan", async () => {
		call.mockResolvedValue(null);
		const wrapper = await mountDaftar();
		expect(t(wrapper, "perlu-audit").element.checked).toBe(true);
		await t(wrapper, "perlu-audit").setValue(false);
		await t(wrapper, "setujui").trigger("click");
		await flushPromises();
		expect(call).toHaveBeenCalledWith("nextend.batal_nota.setujui", { name: "BN-0001", perlu_audit: 0, perlakuan: null });
		expect(wrapper.emitted("done")[0][0].message).toContain("TXPOS-1 dibatalkan");
	});

	it("menolak wajib alasan", async () => {
		call.mockResolvedValue(null);
		const wrapper = await mountDaftar();
		await t(wrapper, "tolak").trigger("click");
		expect(t(wrapper, "konfirmasi-tolak").attributes("disabled")).toBeDefined();
		await t(wrapper, "alasan").setValue("Barang masih ada");
		await t(wrapper, "konfirmasi-tolak").trigger("click");
		await flushPromises();
		expect(call).toHaveBeenCalledWith("nextend.batal_nota.tolak", { name: "BN-0001", alasan: "Barang masih ada" });
	});

	it("meneruskan pesan server saat gagal", async () => {
		const wrapper = await mountDaftar();
		call.mockImplementationOnce(async () => {
			throw { messages: ["Shift sudah ditutup."] };
		});
		await t(wrapper, "setujui").trigger("click");
		await flushPromises();
		expect(wrapper.emitted("error")[0][0]).toContain("Shift sudah ditutup");
	});

	it("kosong bila tidak ada permohonan", async () => {
		const wrapper = await mountDaftar([]);
		expect(t(wrapper, "kosong").text()).toContain("Tidak ada permohonan batal nota");
	});

	it("uang transfer wajib dipilih dikembalikan atau dititip sebelum menyetujui", async () => {
		call.mockResolvedValue(null);
		const wrapper = await mountDaftar([{ ...DOC, total_non_tunai: 200000, perlu_pilihan_dana: true }]);
		expect(t(wrapper, "setujui").attributes("disabled")).toBeDefined();
		expect(t(wrapper, "alasan-nonaktif").text()).toContain("dikembalikan atau dititip");
		await t(wrapper, "pilih-Dititip").setValue(true);
		expect(t(wrapper, "setujui").attributes("disabled")).toBeUndefined();
		await t(wrapper, "setujui").trigger("click");
		await flushPromises();
		expect(call).toHaveBeenCalledWith("nextend.batal_nota.setujui", { name: "BN-0001", perlu_audit: 1, perlakuan: "Dititip" });
	});

	it("tanpa uang transfer tidak ada pilihan", async () => {
		const wrapper = await mountDaftar();
		expect(t(wrapper, "pilihan-dana").exists()).toBe(false);
		expect(t(wrapper, "setujui").attributes("disabled")).toBeUndefined();
	});
});
