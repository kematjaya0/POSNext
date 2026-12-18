// @vitest-environment jsdom
import { flushPromises, mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import { beforeEach, describe, expect, it, vi } from "vitest";

const METHODS = [
	{ mode_of_payment: "Tunai", type: "Cash", default: 1 },
	{ mode_of_payment: "Transfer BCA", type: "Bank" },
];
const SETUP = {
	modes: ["Transfer BCA"],
	today: "2026-12-18",
	rekening_mode: {
		"Transfer BCA": {
			"PT Contoh": { name: "PT-BCA", bank: "BCA", nomor: "111" },
			"CV Contoh": { name: "CV-BCA", bank: "BCA", nomor: "222" },
		},
	},
};
const { call } = vi.hoisted(() => ({ call: vi.fn(async () => ({})) }));
vi.mock("frappe-ui", () => ({
	Dialog: { template: "<div><slot name='body-content' /><slot name='body' /></div>" },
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

const t = (w, name) => w.find(`[data-test="${name}"]`);
const tabs = (w) => w.findAll("[data-test='payment-steps'] [role='tab']").map((tab) => tab.attributes("data-step"));

function setupCalls({ named }) {
	call.mockImplementation(async (method) => {
		if (method.endsWith("get_kasir_setup")) return SETUP;
		if (method.endsWith("info_faktur")) return { pkp: false, customer: { umum: !named } };
		return {};
	});
}

async function open({ named = false, props = {} } = {}) {
	setupCalls({ named });
	setActivePinia(createPinia());
	window.innerWidth = 1366;
	document.body.classList.remove("pos-mobile-ui");
	const w = mount(PaymentDialog, {
		props: {
			modelValue: false,
			grandTotal: 87000,
			subtotal: 87000,
			posProfile: "UJI",
			company: "PT Contoh",
			currency: "IDR",
			customer: named ? "Budi" : "",
			items: [{ item_code: "A", qty: 1 }],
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

const addPayment = async (w, mode, amount) => {
	const method = METHODS.find((m) => m.mode_of_payment === mode);
	w.vm.paymentEntries.push({ mode_of_payment: mode, amount, type: method.type });
	await flushPromises();
};

beforeEach(() => {
	call.mockClear();
	localStorage.removeItem("nextend_transfer_setup");
});

describe("PaymentDialog steps (desktop)", () => {
	it("a walk-in sale has two steps and opens on Bayar", async () => {
		const w = await open();
		expect(tabs(w)).toEqual(["transaksi", "bayar"]);
		expect(w.find("[role='tab'][aria-selected='true']").attributes("data-step")).toBe("bayar");
		expect(t(w, "step-prev").exists()).toBe(true);
		expect(t(w, "step-next").exists()).toBe(false);
	});

	it("a named customer also gets the discount step", async () => {
		const w = await open({ named: true });
		expect(tabs(w)).toEqual(["transaksi", "diskon", "bayar"]);
	});

	it("walks between steps with Sebelumnya / Berikutnya", async () => {
		const w = await open({ named: true });
		await w.find("[data-step='transaksi']").trigger("click");
		expect(t(w, "po-no").isVisible()).toBe(true);
		expect(t(w, "pay-bayar").exists()).toBe(false);
		expect(t(w, "step-prev").exists()).toBe(false);
		await t(w, "step-next").trigger("click");
		expect(w.find("[role='tab'][aria-selected='true']").attributes("data-step")).toBe("diskon");
		await t(w, "step-next").trigger("click");
		expect(w.find("[role='tab'][aria-selected='true']").attributes("data-step")).toBe("bayar");
		expect(t(w, "pay-bayar").isVisible()).toBe(true);
	});

	it("labels the document Sales Invoice / Sales Order", async () => {
		const w = await open({ props: { allowDoctypeSwitch: true, targetDoctype: "Sales Invoice" } });
		const text = w.text();
		expect(text).toContain("Sales Invoice");
		expect(text).toContain("Sales Order");
	});

	it("sends the customer's PO number with the payment", async () => {
		const w = await open({ named: true });
		await t(w, "po-no").setValue("PO-2026-77");
		await addPayment(w, "Tunai", 87000);
		await t(w, "pay-complete").trigger("click");
		await flushPromises();
		expect(w.emitted("payment-completed")[0][0].transfer).toEqual({ po_no: "PO-2026-77" });
	});

	it("sends no transfer data for a sale paid in cash", async () => {
		const w = await open({ named: true });
		await addPayment(w, "Tunai", 87000);
		await t(w, "pay-complete").trigger("click");
		await flushPromises();
		expect(w.emitted("payment-completed")[0][0].transfer).toBeNull();
	});
});

const rows = (w) => w.findAll("[data-test='pay-row']");
const amounts = (w) => w.findAll("[data-test='pay-amount']");
const setAmount = async (w, index, value) => {
	await amounts(w)[index].setValue(value);
	await flushPromises();
};
const add = async (w, key) => {
	await w.find(`[data-add='${key}']`).trigger("click");
	await flushPromises();
};

describe("PaymentDialog transfer rows", () => {
	it("C16: a second transfer to the same account is a second entry", async () => {
		const w = await open({ named: true });
		await add(w, "transfer");
		expect(rows(w)).toHaveLength(1);
		expect(amounts(w)[0].element.value).toBe("87.000");
		await setAmount(w, 0, "50000");
		expect(amounts(w)[0].element.value).toBe("50.000");
		await add(w, "transfer");
		expect(rows(w)).toHaveLength(2);
		expect(amounts(w)[1].element.value).toBe("37.000");
		expect(w.vm.totalPaid).toBe(87000);
		await t(w, "pay-complete").trigger("click");
		await flushPromises();
		const entries = JSON.parse(w.emitted("payment-completed")[0][0].transfer.nextend_transfer_per_tujuan);
		expect(entries.map((e) => [e.company, e.amount])).toEqual([
			["PT Contoh", 50000],
			["PT Contoh", 37000],
		]);
	});

	it("deleting the second transfer gives its amount back to the first of that account", async () => {
		const w = await open({ named: true });
		await add(w, "transfer");
		await setAmount(w, 0, "50000");
		await add(w, "transfer");
		await w.findAll("[data-test='pay-remove']")[1].trigger("click");
		await flushPromises();
		expect(rows(w)).toHaveLength(1);
		expect(amounts(w)[0].element.value).toBe("87.000");
		expect(w.vm.totalPaid).toBe(87000);
	});

	it("C14: a named customer may leave the excess as credit, the tick sends cash change", async () => {
		const w = await open({ named: true });
		await add(w, "transfer");
		await setAmount(w, 0, "100000");
		expect(t(w, "pay-kembali").exists()).toBe(true);
		expect(t(w, "pay-saldo").text()).toContain("13.000");
		expect(t(w, "pay-complete").attributes("disabled")).toBeUndefined();
		await t(w, "pay-kembali").find("input").setValue(true);
		expect(t(w, "pay-saldo").exists()).toBe(false);
		expect(t(w, "pay-kembalian").text()).toContain("13.000");
		await t(w, "pay-complete").trigger("click");
		await flushPromises();
		const [entry] = JSON.parse(w.emitted("payment-completed")[0][0].transfer.nextend_transfer_per_tujuan);
		expect(entry).toMatchObject({ company: "PT Contoh", amount: 100000, kembalian_tunai: true });
	});

	it("C14: a walk-in customer cannot pay until the change is ticked", async () => {
		const w = await open();
		await add(w, "transfer");
		await setAmount(w, 0, "100000");
		expect(t(w, "pay-messages").text()).toContain("Pelanggan umum tidak punya saldo");
		expect(t(w, "pay-complete").attributes("disabled")).toBeDefined();
		await t(w, "pay-kembali").find("input").setValue(true);
		await flushPromises();
		expect(t(w, "pay-messages").text()).not.toContain("Pelanggan umum tidak punya saldo");
		expect(t(w, "pay-complete").attributes("disabled")).toBeUndefined();
	});

	it("deleting the transfer moves its amount to the cash row", async () => {
		const w = await open({ named: true });
		await add(w, "tunai");
		await setAmount(w, 0, "10000");
		await add(w, "transfer");
		expect(amounts(w)[1].element.value).toBe("77.000");
		await w.findAll("[data-test='pay-remove']")[1].trigger("click");
		await flushPromises();
		expect(rows(w)).toHaveLength(1);
		expect(w.vm.paymentEntries.map((e) => [e.mode_of_payment, e.amount])).toEqual([["Tunai", 87000]]);
	});

	it("an exact transfer shows no tick", async () => {
		const w = await open({ named: true });
		await add(w, "transfer");
		expect(t(w, "pay-kembali").exists()).toBe(false);
	});

	it("D4: a walk-in with a discount cannot pay", async () => {
		const w = await open({ props: { discountAmount: 5000 } });
		await addPayment(w, "Tunai", 87000);
		expect(t(w, "pay-complete").attributes("disabled")).toBeDefined();
	});
});
