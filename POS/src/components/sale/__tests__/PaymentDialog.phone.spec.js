// @vitest-environment jsdom
import { flushPromises, mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const METHODS = [
	{ mode_of_payment: "Tunai", type: "Cash", default: 1 },
	{ mode_of_payment: "Transfer BCA", type: "Bank" },
];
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
			if (options.url.endsWith("get_customer_balance")) {
				options.onSuccess?.({ total_outstanding: 100000, total_credit: 30000, net_balance: 70000 });
			}
			if (options.url.endsWith("get_available_credit")) {
				options.onSuccess?.([{ type: "Invoice", credit_origin: "RET-1", available_credit: 30000 }]);
			}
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

async function open({ phone, width, props = {} }) {
	setActivePinia(createPinia());
	window.innerWidth = width;
	document.body.classList.toggle("pos-mobile-ui", phone);
	const w = mount(PaymentDialog, {
		props: {
			modelValue: false,
			grandTotal: 87000,
			subtotal: 87000,
			posProfile: "UJI",
			currency: "IDR",
			items: [{ item_code: "A", qty: 1 }],
			...props,
		},
		global: { mocks: { __: globalThis.__ }, stubs: { DpSplitInput: true, DeliveryAddressFields: true } },
	});
	await flushPromises();
	await w.setProps({ modelValue: true });
	await flushPromises();
	return w;
}
const key = (w, k) => w.find(`[data-key="${k}"]`).trigger("click");
const type = async (w, digits) => {
	for (const d of digits) await key(w, d);
	await flushPromises();
};

beforeEach(() => call.mockClear());
afterEach(() => document.body.classList.remove("pos-mobile-ui"));

describe("PaymentDialog on the phone layout (Phase 8)", () => {
	it("desktop keeps the old layout: no phone panel", async () => {
		const w = await open({ phone: false, width: 1366 });
		expect(t(w, "pay-entry").exists()).toBe(false);
		expect(t(w, "pay-submit").exists()).toBe(false);
		expect(w.find(".pay-pills").exists()).toBe(false);
	});

	it("a cashier phone (no pos-mobile-ui) also keeps the old layout", async () => {
		const w = await open({ phone: false, width: 390 });
		expect(t(w, "pay-entry").exists()).toBe(false);
	});

	it("shows the big total and the method pills", async () => {
		const w = await open({ phone: true, width: 390 });
		expect(t(w, "pay-total-value").text()).toBe("Rp 87.000");
		expect(w.find(".pay-pills").exists()).toBe(true);
		expect(w.findAll(".pay-pills > button")).toHaveLength(2);
	});

	it("Tunai is selected, typing 100000 on the keypad gives Rp 13.000 change", async () => {
		const w = await open({ phone: true, width: 390 });
		await type(w, "100");
		await key(w, "000");
		await flushPromises();
		expect(t(w, "pay-amount").text()).toBe("Rp 100.000");
		expect(t(w, "pay-status").text()).toBe("Kembalian Rp 13.000");
		expect(t(w, "pay-submit").attributes("disabled")).toBeUndefined();
	});

	it("the reported bug: Uang pas fills the bill, the amount stays editable afterwards", async () => {
		const w = await open({ phone: true, width: 390 });
		await t(w, "pay-pas").trigger("click");
		await flushPromises();
		expect(t(w, "pay-amount").text()).toBe("Rp 87.000");
		expect(t(w, "pay-status").text()).toBe("Uang pas");
		// the keypad is still there: backspace, then retype 100000
		await key(w, "back");
		await key(w, "back");
		await key(w, "back");
		await key(w, "back");
		await key(w, "back");
		await flushPromises();
		expect(t(w, "pay-amount").text()).toBe("Rp 0");
		await type(w, "100");
		await key(w, "000");
		await flushPromises();
		expect(t(w, "pay-status").text()).toBe("Kembalian Rp 13.000");
		expect(w.findAll('[data-test="pay-row"]')).toHaveLength(0);
	});

	it("shows Kurang for a short amount and keeps Bayar off", async () => {
		const w = await open({ phone: true, width: 390 });
		await type(w, "5");
		await key(w, "000");
		await flushPromises();
		expect(t(w, "pay-status").text()).toBe("Kurang Rp 82.000");
		expect(t(w, "pay-status").attributes("data-tone")).toBe("due");
		expect(t(w, "pay-submit").attributes("disabled")).toBeDefined();
	});

	it("pays with return credit and cash even when prior debt exceeds the credit", async () => {
		const w = await open({
			phone: true,
			width: 390,
			props: { customer: "Customer", company: "PT", allowCustomerCreditPayment: true },
		});
		await t(w, "apply-customer-credit").trigger("click");
		await t(w, "pay-pas").trigger("click");
		await t(w, "pay-submit").trigger("click");
		await flushPromises();
		expect(w.emitted("payment-completed")[0][0].payments).toMatchObject([
			{ is_customer_credit: true, amount: 30000, credit_details: [{ credit_origin: "RET-1" }] },
			{ mode_of_payment: "Tunai", amount: 57000 },
		]);
	});

	it("keeps return credit as payment when the cashier puts the remainder on account", async () => {
		const w = await open({
			phone: false,
			width: 1366,
			props: { customer: "Customer", company: "PT", allowCreditSale: true },
		});
		await t(w, "apply-customer-credit").trigger("click");
		await t(w, "pay-on-account").trigger("click");
		await flushPromises();
		expect(w.emitted("payment-completed")[0][0]).toMatchObject({
			outstanding_amount: 57000,
			payments: [{ is_customer_credit: true, amount: 30000 }],
		});
	});

	it("split payment: Tunai part, then Transfer for the rest, each listed with remove", async () => {
		const w = await open({ phone: true, width: 390 });
		await type(w, "50");
		await key(w, "000");
		await flushPromises();
		const pills = w.findAll(".pay-pills > button");
		await pills[1].trigger("pointerdown", { pointerId: 1 });
		await pills[1].trigger("pointerup", { pointerId: 1 });
		await flushPromises();
		expect(t(w, "pay-display-label").text()).toContain("Transfer BCA");
		await t(w, "pay-pas").trigger("click");
		await flushPromises();
		const rows = w.findAll('[data-test="pay-row"]');
		expect(rows).toHaveLength(2);
		expect(rows[0].text()).toContain("Rp 50.000");
		expect(rows[1].text()).toContain("Rp 37.000");
		expect(t(w, "pay-submit").attributes("disabled")).toBeUndefined();
		// remove the Transfer row: back to Kurang
		await rows[1].find('[data-test="pay-row-remove"]').trigger("click");
		await flushPromises();
		expect(w.findAll('[data-test="pay-row"]')).toHaveLength(1);
		expect(t(w, "pay-status").text()).toBe("Kurang Rp 37.000");
	});

	it("tapping an added row selects its method so the amount can be changed", async () => {
		const w = await open({ phone: true, width: 390 });
		await type(w, "50");
		await key(w, "000");
		const pills = w.findAll(".pay-pills > button");
		await pills[1].trigger("pointerdown", { pointerId: 1 });
		await pills[1].trigger("pointerup", { pointerId: 1 });
		await flushPromises();
		expect(t(w, "pay-amount").text()).toBe("Rp 0");
		await w.find('[data-test="pay-row-select"]').trigger("click");
		await flushPromises();
		expect(t(w, "pay-display-label").text()).toContain("Tunai");
		expect(t(w, "pay-amount").text()).toBe("Rp 50.000");
	});

	it("Bayar emits payment-completed once, with change, and ignores a second tap", async () => {
		const w = await open({ phone: true, width: 390 });
		await type(w, "100");
		await key(w, "000");
		await flushPromises();
		const bayar = t(w, "pay-submit");
		await bayar.trigger("click");
		await bayar.trigger("click");
		await flushPromises();
		const sent = w.emitted("payment-completed") || [];
		expect(sent).toHaveLength(1);
		expect(sent[0][0].change_amount).toBe(13000);
		expect(sent[0][0].payments[0]).toMatchObject({ mode_of_payment: "Tunai", amount: 100000 });
	});

	it("Bayar is off while the parent is submitting and shows the busy state", async () => {
		const w = await open({ phone: true, width: 390, props: { isSubmitting: true } });
		await t(w, "pay-pas").trigger("click");
		expect(t(w, "pay-submit").attributes("disabled")).toBeDefined();
		expect(t(w, "pay-submit").attributes("aria-busy")).toBe("true");
	});
});
