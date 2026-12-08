// @vitest-environment jsdom
import { flushPromises, mount } from "@vue/test-utils";
import { describe, expect, it, vi } from "vitest";

vi.mock("frappe-ui", () => ({
	Dialog: { template: "<div><slot name='body-content' /></div>" },
	Button: {
		props: ["disabled", "loading"],
		template: '<button :disabled="disabled" @click="$emit(\'click\')"><slot /></button>',
		emits: ["click"],
	},
}));
globalThis.__ = (s, args = []) => String(s).replace(/\{(\d+)\}/g, (_, i) => args[i]);

import SoSiapKirimDialog from "@/components/sale/SoSiapKirimDialog.vue";

const DATA = {
	jumlah: 1,
	kepala_toko: false,
	rows: [
		{
			kode_grup: "SOG-1",
			cabang: "UTAMA",
			customer: "C1",
			customer_name: "Pak Budi",
			mobile_no: "0812",
			status: "Siap kirim",
			lama_hari: 3,
			barang: [{ item_code: "CAT", item_name: "Cat A", uom: "Pail", qty_siap: 5, qty_sisa: 5 }],
		},
	],
};

const mountIt = (props = {}) =>
	mount(SoSiapKirimDialog, {
		props: { modelValue: true, data: DATA, ...props },
		global: { mocks: { __: globalThis.__ } },
	});

describe("SoSiapKirimDialog", () => {
	it("lists customer, phone, branch, ready goods and waiting time; Kirim opens the group", async () => {
		const wrapper = mountIt();
		const text = wrapper.text();
		for (const t of ["Pak Budi", "0812", "Cabang UTAMA", "Cat A: 5 Pail", "Menunggu 3 hari", "SOG-1"])
			expect(text).toContain(t);
		await wrapper.find('[data-test="siap-kirim"]').trigger("click");
		expect(wrapper.emitted("kirim")).toEqual([["SOG-1"]]);
	});

	it("SPG cannot deliver, with the reason shown", () => {
		const wrapper = mountIt({ spgMode: true });
		expect(wrapper.find('[data-test="siap-kirim"]').attributes("disabled")).toBeDefined();
		expect(wrapper.text()).toContain("Pengiriman dibuat kasir");
	});

	it("empty list explains when it fills, and reloads on open", async () => {
		const wrapper = mountIt({ modelValue: false, data: { rows: [] } });
		await wrapper.setProps({ modelValue: true });
		await flushPromises();
		expect(wrapper.emitted("reload")).toHaveLength(1);
		expect(wrapper.text()).toContain("Belum ada pesanan yang siap dikirim");
	});
});
