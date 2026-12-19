// @vitest-environment jsdom
import { flushPromises, mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import { beforeEach, describe, expect, it, vi } from "vitest";

const METHODS = [
	{ mode_of_payment: "Tunai", type: "Cash", default: 1 },
	{ mode_of_payment: "Transfer BCA", type: "Bank" },
	{ mode_of_payment: "QRIS", type: "Bank" },
	{ mode_of_payment: "Kartu Debit", type: "Bank" },
	{ mode_of_payment: "Kartu Kredit", type: "Bank" },
	{ mode_of_payment: "Cheque", type: "Bank" },
];
const SETUP = {
	modes: ["Transfer BCA"],
	perlu_cek: ["Transfer BCA"],
	today: "2026-12-18",
	rekening_mode: {
		"Transfer BCA": {
			"PT Contoh": { name: "PT-BCA", bank: "BCA", nomor: "111", atas_nama: "PT Contoh" },
			"CV Contoh": { name: "CV-BCA", bank: "BCA", nomor: "222", atas_nama: "CV Contoh" },
		},
	},
};
const BILLS = [
	{ company: "PT Contoh", amount: 1665000 },
	{ company: "CV Contoh", amount: 335000 },
];
const { call } = vi.hoisted(() => ({ call: vi.fn(async () => ({})) }));
vi.mock("frappe-ui", () => ({
	Dialog: { template: "<div><slot name='body-content' /><slot name='body' /></div>" },
	FeatherIcon: { template: "<i />" },
	call: (...a) => call(...a),
	createResource: (options) => ({
		options,
		data: null,
		loading: false,
		fetch: async () => {
			if (options.url.endsWith("get_payment_methods")) options.onSuccess?.(METHODS);
		},
		submit: async () => ({}),
		reload: async () => ({}),
	}),
}));
vi.mock("@/utils/offline/workerClient", () => ({ offlineWorker: {} }));
vi.mock("@/composables/useToast", () => ({
	useToast: () => ({ showWarning: vi.fn(), showInfo: vi.fn(), showError: vi.fn() }),
}));
globalThis.__ = (s, args = []) => String(s).replace(/\{(\d+)\}/g, (_, i) => args[i]);

import PaymentDialog from "@/components/sale/PaymentDialog.vue";
import ToggleSwitch from "@/components/sale/ToggleSwitch.vue";

const t = (w, name) => w.find(`[data-test="${name}"]`);
const rows = (w) => w.findAll("[data-test='pay-row']");
const amounts = (w) => w.findAll("[data-test='pay-amount']").map((a) => a.element.value);
const add = async (w, key) => {
	await w.find(`[data-add='${key}']`).trigger("click");
	await flushPromises();
};
const typeAmount = async (w, index, value) => {
	await w.findAll("[data-test='pay-amount']")[index].setValue(value);
	await flushPromises();
};

async function open({ named = true, props = {}, split = false } = {}) {
	call.mockImplementation(async (method) => {
		if (method.endsWith("get_kasir_setup")) return SETUP;
		if (method.endsWith("info_faktur")) {
			return { pkp: true, pkp_companies: ["PT Contoh"], customer: { umum: !named } };
		}
		return {};
	});
	setActivePinia(createPinia());
	window.innerWidth = 1366;
	document.body.classList.remove("pos-mobile-ui");
	const w = mount(PaymentDialog, {
		props: {
			modelValue: false,
			grandTotal: 72500,
			subtotal: 72500,
			posProfile: "UJI",
			company: "CV Contoh",
			currency: "IDR",
			customer: named ? "Budi" : "",
			items: [{ item_code: "A", qty: 1 }],
			orderedTransferBills: split ? BILLS : null,
			allowCustomerCreditPayment: true,
			...props,
		},
		global: { mocks: { __: globalThis.__ }, stubs: { DeliveryAddressFields: true } },
		attachTo: document.body,
	});
	await flushPromises();
	await w.setProps({ modelValue: true });
	await flushPromises();
	return w;
}


beforeEach(() => {
	call.mockClear();
	localStorage.removeItem("nextend_transfer_setup");
});

describe("ToggleSwitch", () => {
	it("is a real switch input, off by default, and reports changes", async () => {
		const w = mount(ToggleSwitch, { slots: { default: "Kasir memberi kembalian tunai Rp10.000 dari laci" } });
		const input = w.find("input");
		expect(input.attributes("type")).toBe("checkbox");
		expect(input.attributes("role")).toBe("switch");
		expect(input.attributes("aria-checked")).toBe("false");
		expect(w.text()).toContain("Kasir memberi kembalian tunai Rp10.000 dari laci");
		await input.setValue(true);
		expect(w.emitted("change")[0]).toEqual([true]);
		await w.setProps({ checked: true });
		expect(w.find("input").attributes("aria-checked")).toBe("true");
		expect(w.classes()).toContain("tgl--on");
	});
});

describe("Sales Order: transfer over the order total with the cash change toggle", () => {
	it("sends the transfers and the toggle exactly like a Sales Invoice does", async () => {
		const w = await open({ props: { targetDoctype: "Sales Order", singleModeOfPayment: true } });
		await add(w, "transfer");
		await typeAmount(w, 0, "82500");
		const toggle = t(w, "pay-kembali");
		expect(toggle.exists()).toBe(true);
		expect(toggle.text()).toContain("Kasir memberi kembalian tunai Rp10.000 dari laci");
		expect(toggle.find("input").attributes("role")).toBe("switch");
		await toggle.find("input").setValue(true);
		expect(t(w, "pay-kembalian").text()).toBe("Rp10.000");
		await t(w, "pay-complete").trigger("click");
		await flushPromises();
		const sent = w.emitted("payment-completed")[0][0];
		expect(sent.change_amount).toBe(10000);
		expect(sent.payments.map((p) => [p.mode_of_payment, p.amount])).toEqual([["Transfer BCA", 82500]]);
		const [entry] = JSON.parse(sent.transfer.nextend_transfer_per_tujuan);
		expect(entry).toMatchObject({ mode: "Transfer BCA", amount: 82500, kembalian_tunai: true });
	});

	it("keeps the toggle off until the cashier turns it on", async () => {
		const w = await open({ props: { targetDoctype: "Sales Order", singleModeOfPayment: true } });
		await add(w, "transfer");
		await typeAmount(w, 0, "82500");
		expect(t(w, "pay-kembali").find("input").element.checked).toBe(false);
		await t(w, "pay-complete").trigger("click");
		await flushPromises();
		const [entry] = JSON.parse(w.emitted("payment-completed")[0][0].transfer.nextend_transfer_per_tujuan);
		expect(entry.kembalian_tunai).toBe(false);
	});
});
