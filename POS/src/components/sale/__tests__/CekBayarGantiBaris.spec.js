// @vitest-environment jsdom
import { flushPromises, mount } from "@vue/test-utils";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const call = vi.fn();
const toast = { showError: vi.fn(), showSuccess: vi.fn(), showWarning: vi.fn() };
vi.mock("@/utils/apiWrapper", () => ({ call: (...args) => call(...args) }));
vi.mock("@/composables/useToast", () => ({ useToast: () => toast }));
vi.mock("frappe-ui", () => ({
	FeatherIcon: { template: "<i />" },
	Dialog: { template: "<div><slot name='body' /></div>" },
	Button: {
		props: ["disabled", "loading"],
		template: "<button :disabled=\"disabled\" @click=\"$emit('click')\"><slot name='prefix' /><slot /></button>",
		emits: ["click"],
	},
}));
globalThis.__ = (s, args = []) => String(s).replace(/\{(\d+)\}/g, (_, i) => args[i]);

import CekBayarDialog from "@/components/sale/CekBayarDialog.vue";

const REKENING = { name: "BCA-PT", bank: "BCA", nomor: "0011223344", atas_nama: "PT Bumi Jaya", company: "PT" };
const cek = (extra = {}) => ({
	transfer: "TRF-0001",
	jenis: "Transfer",
	mode_of_payment: "Transfer BCA",
	status: "Belum dicek",
	keadaan: "menunggu",
	nominal: 1500000,
	total_transfer: 1500000,
	rekening: REKENING,
	nama_pengirim: "Budi Santoso",
	alasan: null,
	sejak: "2026-12-08 10:00:00",
	dokumen: ["SINV-0001"],
	...extra,
});
const sale = (extra = {}) => ({
	status: "menunggu_cek",
	menunggu_cek: true,
	keadaan: "menunggu",
	name: "SINV-0001",
	doctype: "Sales Invoice",
	docstatus: 0,
	invoices: [{ name: "SINV-0001", company: "PT", grand_total: 1500000, docstatus: 0 }],
	grand_total: 1500000,
	dibayar: 1500000,
	customer_name: "Toko Sinar",
	cek: [cek()],
	gagal_terbit: null,
	message: "Menunggu treasury mengecek transfer Rp 1.500.000.",
	...extra,
});
const _DITOLAK = sale({ keadaan: "ditolak", cek: [cek({ status: "Ditolak", keadaan: "ditolak", alasan: "Dana belum masuk" })] });
const _TERBIT = sale({ status: "terbit", menunggu_cek: undefined, keadaan: null, docstatus: 1, cek: [] });


let realtime;
beforeEach(() => {
	call.mockReset();
	Object.values(toast).forEach((fn) => fn.mockReset());
	window.frappe = { realtime: { on: vi.fn(), off: vi.fn() } };
});

async function open(info) {
	const wrapper = mount(CekBayarDialog, {
		props: { modelValue: false, info, posProfile: "Kasir", perluCek: ["Transfer BCA"] },
		global: { mocks: { __: globalThis.__ } },
	});
	await wrapper.setProps({ modelValue: true });
	await flushPromises();
	return wrapper;
}
const button = (wrapper, text) => wrapper.findAll("button").find((b) => b.text().trim() === text);

const DUA = sale({
	progres: { diterima: 1, total: 2, teks: "1 dari 2 transfer diterima" },
	message: "Transfer Rp32.500 ke BCA CV ditolak treasury: tidak ada di mutasi. Minta pelanggan transfer ulang atau bayar tunai.",
	keadaan: "ditolak",
	cek: [
		cek({ transfer: "TRF-1", urutan: 1, status: "Diterima", keadaan: "diterima", nominal: 50000 }),
		cek({ transfer: "TRF-2", urutan: 2, status: "Ditolak", keadaan: "ditolak", nominal: 32500, alasan: "tidak ada di mutasi" }),
	],
});

describe("CekBayarDialog per transfer row", () => {
	it("shows how many transfers are accepted and the state of each row", async () => {
		const wrapper = await open(DUA);
		expect(wrapper.find("[data-test=cek-progres]").text()).toBe("1 dari 2 transfer diterima");
		const rows = wrapper.findAll("[data-test=cek-row]");
		expect(rows[0].text()).toContain("Diterima");
		expect(rows[1].text()).toContain("Ditolak");
		// Only the rejected, numbered row can be replaced; the old whole-payment button is gone.
		expect(wrapper.findAll("[data-test=ganti-baris-btn]")).toHaveLength(1);
		expect(button(wrapper, "Ganti cara bayar")).toBeUndefined();
	});

	it("replaces the rejected row with cash for the shortfall and sends only the replacement", async () => {
		call.mockImplementation(async (method) => {
			if (method.endsWith("get_payment_methods"))
				return [{ mode_of_payment: "Cash", default: 1 }, { mode_of_payment: "Transfer BCA" }];
			if (method.endsWith("info_ganti"))
				return { transfer: "TRF-2", urutan: 2, nominal: 32500, company: "PT", mode: "Transfer BCA", kurang: 32500, per_company: [{ company: "PT", kurang: 32500 }] };
			return { ...DUA, status: "terbit", name: "SINV-0001", keadaan: null, cek: [] };
		});
		const wrapper = await open(DUA);
		await wrapper.find("[data-test=ganti-baris-btn]").trigger("click");
		await flushPromises();
		expect(wrapper.find("[data-test=ganti-baris-kurang]").text()).toContain("32.500");
		expect(wrapper.find("[data-test=ganti-baris-reason]").exists()).toBe(false);
		await wrapper.find("[data-test=ganti-baris-kirim]").trigger("click");
		await flushPromises();
		const sent = call.mock.calls.find(([m]) => m.endsWith("ganti_baris"))[1];
		expect(sent.transfer).toBe("TRF-2");
		expect(JSON.parse(sent.payments)).toEqual([{ mode_of_payment: "Cash", amount: 32500 }]);
		expect(JSON.parse(sent.transfers)).toEqual([]);
		expect(toast.showSuccess).toHaveBeenCalled();
	});

	it("blocks a replacement that is short and can add a transfer row", async () => {
		call.mockImplementation(async (method) => {
			if (method.endsWith("get_payment_methods")) return [{ mode_of_payment: "Cash", default: 1 }];
			return { transfer: "TRF-2", urutan: 2, nominal: 32500, company: "PT", mode: "Transfer BCA", kurang: 32500, per_company: [{ company: "PT", kurang: 32500 }] };
		});
		const wrapper = await open(DUA);
		await wrapper.find("[data-test=ganti-baris-btn]").trigger("click");
		await flushPromises();
		await wrapper.find("[data-test=ganti-baris-row] input").setValue("10000");
		expect(wrapper.find("[data-test=ganti-baris-reason]").text()).toContain("Masih kurang");
		await wrapper.find("[data-test=ganti-baris-transfer]").trigger("click");
		expect(wrapper.findAll("[data-test=ganti-baris-row]")).toHaveLength(2);
	});
});
