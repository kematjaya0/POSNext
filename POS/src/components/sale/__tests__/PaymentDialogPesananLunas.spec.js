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
const key = (w, k) => w.find(`[data-key="${k}"]`).trigger("click");
const type = async (w, digits) => {
	for (const d of digits) await key(w, d);
	await flushPromises();
};

async function open({ phone = true, props = {} } = {}) {
	setActivePinia(createPinia());
	window.innerWidth = phone ? 390 : 1366;
	document.body.classList.toggle("pos-mobile-ui", phone);
	const w = mount(PaymentDialog, {
		props: {
			modelValue: false,
			grandTotal: 2000000,
			subtotal: 2000000,
			posProfile: "UJI",
			currency: "IDR",
			items: [{ item_code: "A", qty: 1 }],
			targetDoctype: "Sales Order",
			allowDoctypeSwitch: true,
			...props,
		},
		global: { mocks: { __: globalThis.__ }, stubs: { DeliveryAddressFields: true } },
	});
	await flushPromises();
	await w.setProps({ modelValue: true });
	await flushPromises();
	return w;
}

beforeEach(() => call.mockClear());
afterEach(() => document.body.classList.remove("pos-mobile-ui"));

describe("PaymentDialog: a Pesanan is paid in full", () => {
	it("short by one thousand: the pay button stays off, no Tambah DP wording", async () => {
		const w = await open();
		await type(w, "1999");
		await key(w, "000");
		await flushPromises();
		expect(t(w, "pay-status").text()).toBe("Kurang Rp 1.000");
		expect(t(w, "pay-submit").attributes("disabled")).toBeDefined();
		expect(w.text()).not.toContain("Tambah DP");
	});

	it("nothing paid: the pay button stays off", async () => {
		const w = await open();
		expect(t(w, "pay-submit").attributes("disabled")).toBeDefined();
	});

	it("paid exactly: the order can be saved and no dp split is sent", async () => {
		const w = await open();
		await t(w, "pay-pas").trigger("click");
		await flushPromises();
		expect(t(w, "pay-submit").attributes("disabled")).toBeUndefined();
		await t(w, "pay-submit").trigger("click");
		await flushPromises();
		const data = w.emitted("payment-completed")[0][0];
		expect(data.paid_amount).toBe(2000000);
		expect(data).not.toHaveProperty("dp_split");
	});

	it("cash above the total: change, still saved", async () => {
		const w = await open();
		await type(w, "2100");
		await key(w, "000");
		await flushPromises();
		expect(t(w, "pay-status").text()).toBe("Kembalian Rp 100.000");
		expect(t(w, "pay-submit").attributes("disabled")).toBeUndefined();
	});

	it("desktop: tells the cashier the order must be paid in full, with the shortfall", async () => {
		const w = await open({ phone: false });
		const note = t(w, "dp-minimal");
		expect(note.text()).toContain("wajib dibayar lunas");
		expect(note.text()).toContain("Rp 2.000.000");
		expect(note.text()).toContain("Kurang Rp 2.000.000");
		expect(w.text()).not.toContain("DP minimal");
		expect(w.text()).not.toContain("DP seluruhnya");
	});

	it("locked to Pesanan by the stock: shows the reason to read to the customer", async () => {
		const reason =
			"Cat Avian 5 kg: stok di semua gudang teritori 3 Nos, diminta 10 Nos. Transaksi ini hanya bisa jadi Pesanan.";
		const w = await open({
			phone: false,
			props: { lockedDoctype: "Sales Order", lockedReason: reason },
		});
		expect(t(w, "locked-reason").text()).toContain("hanya bisa jadi Pesanan");
		const nota = w.findAll('button[role="radio"]').find((b) => b.text().includes("Invoice"));
		expect(nota.attributes("disabled")).toBeDefined();
		expect(nota.attributes("title")).toContain("stok di semua gudang teritori 3");
	});

	it("a Nota is not asked to be paid in full by this rule", async () => {
		const w = await open({ phone: false, props: { targetDoctype: "Sales Invoice" } });
		expect(t(w, "dp-minimal").exists()).toBe(false);
	});
});

describe("PaymentDialog: pesanan COD tanpa DP", () => {
	const codProps = (extra = {}) => ({
		targetDoctype: "Sales Invoice",
		allowDoctypeSwitch: true,
		lockedDoctype: "Sales Invoice",
		codOrder: true,
		allowPartialPayment: true,
		singleModeOfPayment: true,
		prepaidAmount: 0,
		orderTotal: 2000000,
		grandTotal: 2000000,
		customer: "Budi",
		company: "PT Contoh",
		...extra,
	});

	it("desktop: indikator tampil di bawah metode bayar, tombol selesai bayar di tempat tanpa payment", async () => {
		const w = await open({ phone: false, props: codProps() });
		const notice = t(w, "cod-payment-notice");
		expect(notice.exists()).toBe(true);
		expect(notice.text()).toContain(
			"Pesanan COD tanpa DP: tidak perlu menambahkan pembayaran di kasir."
		);
		expect(notice.text()).toContain("Rp 2.000.000");
		const bold = t(w, "cod-payment-bold");
		expect(bold.text()).toBe(
			"Tidak perlu menambahkan pembayaran jika tidak ada pembayaran muka dari pelanggan."
		);
		expect(bold.classes()).toContain("font-bold");
		const html = w.html();
		expect(html.indexOf('data-test="pay-methods"')).toBeLessThan(
			html.indexOf('data-test="cod-payment-notice"')
		);
		expect(html.indexOf('data-test="cod-payment-notice"')).toBeLessThan(
			html.indexOf('data-test="pay-rows"')
		);
		expect(t(w, "pay-messages").text()).not.toContain("tanpa DP");
		const submit = t(w, "pay-complete");
		expect(submit.text()).toContain("Selesai, bayar di tempat");
		expect(submit.attributes("disabled")).toBeUndefined();
		await submit.trigger("click");
		await flushPromises();
		const data = w.emitted("payment-completed")[0][0];
		expect(data.payments).toEqual([]);
		expect(data.is_partial_payment).toBe(true);
	});

	it("phone: notice tampil di panel pembayaran dan bisa selesai tanpa payment", async () => {
		const w = await open({ phone: true, props: codProps() });
		const notice = t(w, "cod-no-dp-notice");
		expect(notice.exists()).toBe(true);
		expect(notice.text()).toContain("tidak perlu menambahkan pembayaran di kasir");
		const bold = t(w, "cod-no-dp-bold");
		expect(bold.text()).toBe(
			"Tidak perlu menambahkan pembayaran jika tidak ada pembayaran muka dari pelanggan."
		);
		expect(bold.classes()).toContain("font-bold");
		const submit = t(w, "pay-submit");
		expect(submit.attributes("disabled")).toBeUndefined();
		await submit.trigger("click");
		await flushPromises();
		expect(w.emitted("payment-completed")[0][0].payments).toEqual([]);
	});

	it("bila sudah ada DP, info memakai pesan sisa COD biasa dan tanpa notice tanpa DP", async () => {
		const w = await open({
			phone: false,
			props: codProps({ prepaidAmount: 1000000, orderTotal: 3000000, grandTotal: 2000000 }),
		});
		expect(t(w, "cod-no-dp-info").exists()).toBe(false);
		const notice = t(w, "cod-payment-notice");
		expect(notice.text()).toContain("Sisa Rp 2.000.000 dibayar di tempat (COD).");
		expect(notice.text()).not.toContain("tanpa DP");
	});
});
