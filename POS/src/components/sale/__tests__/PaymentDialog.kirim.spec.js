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
// Delivery of a PT/CV order: PT still owes 400.000, CV 500.000.
const BILLS = [
	{ company: "PT Contoh", amount: 400000 },
	{ company: "CV Contoh", amount: 500000 },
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

async function open({ named = true, props = {}, split = true, setup = SETUP } = {}) {
	call.mockImplementation(async (method) => {
		if (method.endsWith("get_kasir_setup")) return setup;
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
			grandTotal: 900000,
			subtotal: 900000,
			posProfile: "UJI",
			company: "PT Contoh",
			currency: "IDR",
			customer: named ? "Budi" : "",
			items: [{ item_code: "A", qty: 1 }],
			orderedTransferBills: split ? BILLS : null,
			singleModeOfPayment: true,
			allowPartialPayment: false,
			allowCustomerCreditPayment: false,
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

const sent = (w) => w.emitted("payment-completed")[0][0];
const entriesOf = (w) => JSON.parse(sent(w).transfer.nextend_transfer_per_tujuan);
// One payment row to one company: add, drop the second company's row, then type the full amount.
async function oneRow(w, key, amount) {
	await add(w, key);
	if (rows(w).length > 1) await w.findAll("[data-test='pay-remove']")[1].trigger("click");
	await flushPromises();
	await typeAmount(w, 0, amount);
}

describe("Delivery of a PT/CV order: one non-cash row goes to one company account", () => {
	it("QRIS 1.000.000 to PT covers PT 400.000, pays CV 500.000 in cash and returns 100.000", async () => {
		const w = await open({ setup: { ...SETUP_RUTE, rute_company: { ...SETUP_RUTE.rute_company, QRIS: ["PT Contoh", "CV Contoh"] } } });
		await oneRow(w, "qris", "1000000");
		const text = t(w, "pay-rows").text();
		expect(text).toContain(
			"QRIS masuk ke rekening PT Rp1.000.000. Nota PT Rp400.000, nota CV Rp500.000 dibayar tunai dari laci, kembalian pelanggan Rp100.000."
		);
		expect(t(w, "pay-kembalian").text()).toBe("Rp100.000");
		expect(t(w, "pay-kembali").exists()).toBe(false);
		expect(t(w, "pay-complete").attributes("disabled")).toBeUndefined();
		await t(w, "pay-complete").trigger("click");
		await flushPromises();
		expect(entriesOf(w)).toHaveLength(1);
		expect(entriesOf(w)[0]).toMatchObject({ company: "PT Contoh", mode: "QRIS", amount: 1000000 });
		expect(sent(w).payments.map((p) => [p.mode_of_payment, p.amount])).toEqual([["QRIS", 1000000]]);
		expect(sent(w).change_amount).toBe(100000);
	});

	it("a mode with an account in one company only (QRIS: CV) is preselected, and the reverse direction works", async () => {
		const w = await open({ setup: SETUP_RUTE });
		await add(w, "qris");
		expect(rows(w)).toHaveLength(1);
		expect(amounts(w)).toEqual(["900.000"]);
		await typeAmount(w, 0, "1000000");
		const text = t(w, "pay-rows").text();
		expect(text).toContain(
			"QRIS masuk ke rekening CV Rp1.000.000. Nota CV Rp500.000, nota PT Rp400.000 dibayar tunai dari laci, kembalian pelanggan Rp100.000."
		);
		await t(w, "pay-complete").trigger("click");
		await flushPromises();
		expect(entriesOf(w)).toMatchObject([{ company: "CV Contoh", mode: "QRIS", amount: 1000000 }]);
	});

	it("a flagged transfer is checked by treasury with its full amount; the cash moved is not", async () => {
		const w = await open();
		await oneRow(w, "transfer", "1000000");
		expect(t(w, "pay-cek").text()).toContain("Dicek treasury (1 baris)");
		expect(t(w, "pay-cek").text()).toContain("Rp1.000.000");
		expect(t(w, "pay-pindah").text()).toContain("tunai nota CV Contoh");
		expect(t(w, "pay-complete").text()).toBe("Simpan dan tunggu treasury");
		await t(w, "pay-complete").trigger("click");
		await flushPromises();
		expect(entriesOf(w)).toMatchObject([{ company: "PT Contoh", mode: "Transfer BCA", amount: 1000000 }]);
		expect(entriesOf(w)[0]).not.toHaveProperty("kembalian_tunai");
	});

	it("an exact amount per company has no change and no cash moved", async () => {
		const w = await open();
		await add(w, "transfer");
		expect(amounts(w)).toEqual(["400.000", "500.000"]);
		expect(t(w, "pay-pindah").exists()).toBe(false);
		expect(t(w, "pay-rows").text()).not.toContain("Kembalian ke pelanggan");
		await t(w, "pay-complete").trigger("click");
		await flushPromises();
		expect(entriesOf(w).map((e) => [e.company, e.amount])).toEqual([["PT Contoh", 400000], ["CV Contoh", 500000]]);
		expect(sent(w).change_amount).toBe(0);
	});

	it("the amount typed in the payment list is one row to the first bill's company, not split over both", async () => {
		const w = await open();
		await add(w, "transfer");
		await w.findAll("[data-test='pay-remove']")[1].trigger("click");
		await flushPromises();
		await typeAmount(w, 0, "1000000");
		expect(w.vm.transferRows.map((r) => [r.company, r.amount])).toEqual([["PT Contoh", 1000000]]);
	});

	it("a transfer and a QRIS together are refused: a delivery takes one mode of payment, with a reason", async () => {
		const w = await open({ setup: SETUP_RUTE });
		await oneRow(w, "transfer", "300000");
		await add(w, "qris");
		await flushPromises();
		const text = t(w, "pay-messages").text();
		expect(text).toMatch(/hanya satu metode bayar/);
		expect(w.vm.paymentEntries.map((e) => e.mode_of_payment)).toEqual(["Transfer BCA"]);
	});

	it("paying less than the total cannot be completed when the last delivery must be paid in full", async () => {
		const w = await open({ setup: SETUP_RUTE });
		await oneRow(w, "qris", "300000");
		expect(t(w, "pay-complete").attributes("disabled")).toBeDefined();
		expect(t(w, "pay-messages").text()).toContain("Masih kurang Rp600.000");
	});
});
