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
// QRIS and debit have a company account too: they ride the same rows as a transfer.
const SETUP_RUTE = {
	...SETUP,
	rute_modes: ["QRIS", "Kartu Debit"],
	rute_company: { QRIS: ["CV Contoh"], "Kartu Debit": ["PT Contoh", "CV Contoh"] },
	rekening_mode: { ...SETUP.rekening_mode, QRIS: { "CV Contoh": null }, "Kartu Debit": {} },
};
const GROUPS = [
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

async function open(props = {}) {
	call.mockImplementation(async (method) => (method.endsWith("get_kasir_setup") ? SETUP : {}));
	setActivePinia(createPinia());
	window.innerWidth = 1366;
	document.body.classList.remove("pos-mobile-ui");
	const w = mount(PaymentDialog, {
		props: {
			modelValue: false,
			grandTotal: 2000000,
			subtotal: 2000000,
			posProfile: "UJI",
			company: "PT Contoh",
			currency: "IDR",
			customer: { name: "Budi", customer_name: "Budi" },
			items: [{ item_code: "A", qty: 1 }],
			targetDoctype: "Sales Order",
			saleGroups: GROUPS,
			fixedOrder: { deliveryDate: "2020-01-05", poNo: "PO-9" },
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
const complete = (w) => t(w, "pay-complete");
const sent = (w) => w.emitted("payment-completed")[0][0];
const perTujuan = (w) => JSON.parse(sent(w).transfer.nextend_transfer_per_tujuan);

beforeEach(() => {
	call.mockClear();
	localStorage.removeItem("nextend_transfer_setup");
});

describe("payment of a Kepala Toko Sales Order", () => {
	it("splits by the saved orders (PT and CV), not by the cart", async () => {
		const w = await open();
		const cards = w.findAll("[data-test='pay-nota']").map((c) => c.text());
		expect(cards).toHaveLength(2);
		expect(cards[0]).toContain("Rp1.665.000");
		expect(cards[1]).toContain("Rp335.000");
	});

	it("cash for both companies", async () => {
		const w = await open();
		await add(w, "tunai");
		expect(complete(w).attributes("disabled")).toBeUndefined();
		await complete(w).trigger("click");
		await flushPromises();
		expect(sent(w).payments.map((p) => [p.mode_of_payment, p.amount])).toEqual([["Tunai", 2000000]]);
		expect(sent(w).transfer?.nextend_transfer_per_tujuan).toBeUndefined();
	});

	it("transfer to each company", async () => {
		const w = await open();
		await add(w, "transfer");
		await complete(w).trigger("click");
		await flushPromises();
		expect(perTujuan(w).map((e) => [e.company, e.amount])).toEqual([
			["PT Contoh", 1665000],
			["CV Contoh", 335000],
		]);
	});

	it("cash and transfer together: every non-cash rupiah has its account", async () => {
		const w = await open();
		await add(w, "tunai");
		await typeAmount(w, 0, "500000");
		await add(w, "transfer");
		expect(complete(w).attributes("disabled")).toBeUndefined();
		await complete(w).trigger("click");
		await flushPromises();
		const data = sent(w);
		expect(data.payments.map((p) => [p.mode_of_payment, p.amount]).sort()).toEqual([
			["Transfer BCA", 1500000],
			["Tunai", 500000],
		]);
		const entries = perTujuan(w);
		expect(entries.reduce((sum, e) => sum + e.amount, 0)).toBe(1500000);
		expect(entries.every((e) => e.company && e.mode === "Transfer BCA")).toBe(true);
	});

	it("short: the button stays off and says why", async () => {
		const w = await open();
		await add(w, "tunai");
		await typeAmount(w, 0, "1000000");
		expect(complete(w).attributes("disabled")).toBeDefined();
		expect(w.text()).toContain("wajib dibayar lunas");
	});

	it("date and PO number are shown read-only; a past date does not block", async () => {
		const w = await open();
		const date = t(w, "delivery-date");
		expect(date.element.value).toBe("2020-01-05");
		expect(date.attributes("readonly")).toBeDefined();
		expect(t(w, "po-no").element.value).toBe("PO-9");
		expect(t(w, "po-no").attributes("readonly")).toBeDefined();
		await add(w, "tunai");
		expect(complete(w).attributes("disabled")).toBeUndefined();
	});

	it("cash with a method that has no account: refused with the reason", async () => {
		const w = await open();
		await add(w, "tunai");
		await typeAmount(w, 0, "500000");
		await t(w, "pay-lainnya").trigger("click");
		await t(w, "pay-more").find("button").trigger("click");
		await flushPromises();
		expect(complete(w).attributes("disabled")).toBeDefined();
		expect(w.text()).toContain("Kartu Kredit tidak bisa digabung");
	});

	it("a double click pays once", async () => {
		const w = await open();
		await add(w, "tunai");
		complete(w).element.click();
		complete(w).element.click();
		await flushPromises();
		expect(w.emitted("payment-completed")).toHaveLength(1);
	});

	it("offline: a transfer treasury must check is refused with the reason", async () => {
		const w = await open({ isOffline: true });
		expect(w.find("[data-add='transfer']").exists()).toBe(false);
	});
});
