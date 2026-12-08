// @vitest-environment jsdom
import { flushPromises, mount } from "@vue/test-utils";
import { beforeEach, describe, expect, it, vi } from "vitest";

const call = vi.fn();
const showError = vi.fn();
const showSuccess = vi.fn();

vi.mock("@/utils/apiWrapper", () => ({ call: (...args) => call(...args) }));
vi.mock("@/utils/currency", () => ({ formatCurrency: (value) => `Rp ${Number(value || 0)}` }));
vi.mock("@/composables/useToast", () => ({ useToast: () => ({ showError, showSuccess }) }));
vi.mock("frappe-ui", () => ({
	Dialog: { template: "<div><slot name='body-content' /></div>" },
	Button: {
		props: ["disabled", "loading"],
		template: '<button :disabled="disabled" @click="$emit(\'click\')"><slot /></button>',
		emits: ["click"],
	},
}));
globalThis.__ = (s, args = []) => String(s).replace(/\{(\d+)\}/g, (_, i) => args[i]);

import TambahDpDialog from "@/components/sale/TambahDpDialog.vue";

const GRUP = {
	kode_grup: "SOG5",
	orders: [
		{ name: "TXSO5-1", company: "MAJU JAYA PT", abbr: "MJP", is_pkp: 1, ruang_dp: 900000 },
		{ name: "SO5-1", company: "BUANA INDAH SENTOSA, CV", abbr: "BISC", is_pkp: 0, ruang_dp: 500000 },
	],
};

beforeEach(() => {
	call.mockReset();
	showError.mockReset();
	showSuccess.mockReset();
	call.mockImplementation(async (method) => {
		if (method.endsWith("get_payment_methods"))
			return [
				{ mode_of_payment: "Tunai", type: "Cash", default: 1 },
				{ mode_of_payment: "Transfer BCA", type: "Bank" },
			];
		if (method.endsWith("get_kasir_setup")) return { modes: ["Transfer BCA"] };
		if (method.endsWith("tambah_dp")) return { kode_grup: "SOG5", total: 1000000, payments: [] };
	});
});

async function open(grup = GRUP) {
	const wrapper = mount(TambahDpDialog, {
		props: { modelValue: false, grup, posProfile: "Kasir", currency: "IDR" },
		global: { mocks: { __: globalThis.__ } },
	});
	await wrapper.setProps({ modelValue: true });
	await flushPromises();
	return wrapper;
}

const simpan = (wrapper) => wrapper.findAll("button").find((b) => b.text() === "Simpan DP");
const reason = (wrapper) => wrapper.find('[data-test="dp-blok"]');

describe("TambahDpDialog", () => {
	it("sends one mode of payment and the cashier's split", async () => {
		const wrapper = await open();
		await wrapper.find('[data-test="dp-nominal"]').setValue("1000000");
		await flushPromises();
		// 50:50 proposal; the cashier moves 200.000 to the PT
		await wrapper.find('[data-test="dp-input-MJP"]').setValue("700000");
		await wrapper.find('[data-test="dp-input-BISC"]').setValue("300000");
		await simpan(wrapper).trigger("click");
		await flushPromises();
		expect(call).toHaveBeenCalledWith("nextend.penjualan_grup.api.tambah_dp", {
			kode_grup: "SOG5",
			payments: [{ mode_of_payment: "Tunai", amount: 1000000 }],
			pos_profile: "Kasir",
			dp_split: JSON.stringify({ "MAJU JAYA PT": 700000, "BUANA INDAH SENTOSA, CV": 300000 }),
			change_amount: 0,
			transfer: null,
		});
		expect(wrapper.emitted("saved")).toBeTruthy();
	});

	it("says why it cannot be saved", async () => {
		const wrapper = await open();
		expect(reason(wrapper).text()).toContain("Isi nominal DP");
		await wrapper.find('[data-test="dp-nominal"]').setValue("1500000");
		await flushPromises();
		expect(reason(wrapper).text()).toContain("melebihi sisa pesanan yang belum dikirim");
		expect(simpan(wrapper).attributes("disabled")).toBeDefined();
		expect(call.mock.calls.some(([m]) => m.endsWith("tambah_dp"))).toBe(false);
	});

	it("one order takes the whole down payment without split inputs", async () => {
		const wrapper = await open({ kode_grup: "SOG6", orders: [GRUP.orders[0]] });
		await wrapper.find('[data-test="dp-nominal"]').setValue("400000");
		await flushPromises();
		expect(wrapper.find('[data-test="dp-split"]').exists()).toBe(false);
		expect(wrapper.text()).toContain("DP seluruhnya masuk ke Sales Order MJP");
		await simpan(wrapper).trigger("click");
		await flushPromises();
		const payload = call.mock.calls.find(([m]) => m.endsWith("tambah_dp"))[1];
		expect(payload.dp_split).toBeNull();
	});

	it("asks the transfer sender for a transfer mode", async () => {
		const wrapper = await open();
		await wrapper.find('[data-test="dp-mode"]').setValue("Transfer BCA");
		await wrapper.find('[data-test="dp-nominal"]').setValue("500000");
		await flushPromises();
		expect(reason(wrapper).text()).toContain("Isi nama pengirim transfer");
		await wrapper.find('[data-test="dp-pengirim"]').setValue("Budi");
		await simpan(wrapper).trigger("click");
		await flushPromises();
		const payload = call.mock.calls.find(([m]) => m.endsWith("tambah_dp"))[1];
		expect(JSON.parse(payload.transfer)).toMatchObject({ nextend_transfer_pengirim: "Budi" });
	});

	it("shows the server's refusal as is", async () => {
		call.mockImplementation(async (method) => {
			if (method.endsWith("get_payment_methods")) return [{ mode_of_payment: "Tunai", type: "Cash" }];
			if (method.endsWith("get_kasir_setup")) return { modes: [] };
			if (method.endsWith("tambah_dp")) throw new Error("Buka shift kasir untuk POS Profile Kasir");
		});
		const wrapper = await open({ kode_grup: "SOG6", orders: [GRUP.orders[0]] });
		await wrapper.find('[data-test="dp-nominal"]').setValue("400000");
		await simpan(wrapper).trigger("click");
		await flushPromises();
		expect(showError).toHaveBeenCalledWith("Buka shift kasir untuk POS Profile Kasir");
		expect(wrapper.text()).toContain("Buka shift kasir");
	});

	it("hands a transfer down payment waiting for treasury to the parent", async () => {
		const held = { status: "menunggu_cek", menunggu_cek: true, doctype: "Payment Entry", jenis: "pelunasan", name: "PE-1" };
		const base = call.getMockImplementation();
		call.mockImplementation(async (method, args) => (method.endsWith("tambah_dp") ? held : base(method, args)));
		const wrapper = await open();
		await wrapper.find('[data-test="dp-mode"]').setValue("Transfer BCA");
		await wrapper.find('[data-test="dp-nominal"]').setValue("500000");
		await wrapper.find('[data-test="dp-pengirim"]').setValue("Budi");
		await flushPromises();
		await simpan(wrapper).trigger("click");
		await flushPromises();
		expect(wrapper.emitted("menunggu")[0][0]).toEqual(held);
		expect(wrapper.emitted("saved")).toBeTruthy();
	});
});
