// @vitest-environment jsdom
import { mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("frappe-ui", () => ({
	createResource: () => ({ data: null, loading: false, fetch: vi.fn(), reload: vi.fn(), submit: vi.fn() }),
	call: vi.fn(async () => ({})),
	Dialog: { template: "<div><slot name='body-content' /></div>" },
	Button: { template: "<button><slot /></button>" },
	FeatherIcon: { template: "<i />" },
}));
vi.mock("@/utils/offline/workerClient", () => ({
	offlineWorker: new Proxy({}, { get: () => vi.fn(async () => null) }),
}));
vi.mock("@/composables/useToast", () => ({
	useToast: () => ({ showWarning: vi.fn(), showInfo: vi.fn(), showError: vi.fn(), showSuccess: vi.fn() }),
}));
vi.hoisted(() => {
	globalThis.__ = (s, args = []) => String(s).replace(/\{(\d+)\}/g, (_, i) => args[i]);
});

import InvoiceCart from "@/components/sale/InvoiceCart.vue";
import { usePOSSettingsStore } from "@/stores/posSettings";

const ITEMS = [
	{ item_code: "A", item_name: "Cat A", quantity: 1, rate: 10000, uom: "Nos", warehouse: "W", amount: 10000 },
];

function mountCart(props = {}) {
	return mount(InvoiceCart, {
		props: { items: ITEMS, currency: "IDR", ...props },
		global: {
			mocks: { __: globalThis.__ },
			stubs: { EditItemDialog: true, Teleport: true },
		},
	});
}

// Both layouts of the Sales Invoice / Sales Order switch carry these two labels
const docTypeButtons = (w) =>
	w.findAll("button").filter((b) => ["Invoice", "Sales Order"].includes(b.text().trim()));

describe("InvoiceCart - jenis dokumen (Sales Invoice / Sales Order)", () => {
	beforeEach(() => {
		setActivePinia(createPinia());
		usePOSSettingsStore().settings.allow_sales_order = 1;
	});

	it("tampil di kasir bila allowSalesOrder", () => {
		const w = mountCart();
		// Invoice + Sales Order buttons of the layout that is rendered
		expect(docTypeButtons(w).length).toBeGreaterThanOrEqual(2);
	});

	it("tidak tampil di kasir bila allowSalesOrder mati", () => {
		usePOSSettingsStore().settings.allow_sales_order = 0;
		expect(docTypeButtons(mountCart())).toHaveLength(0);
	});

	it("tidak tampil di keranjang SPG ", () => {
		expect(docTypeButtons(mountCart({ spgMode: true }))).toHaveLength(0);
	});
});

describe("InvoiceCart - edit baris barang", () => {
	beforeEach(() => {
		setActivePinia(createPinia());
	});

	async function clickRow(w, selector = ".cart-row") {
		await w.find(selector).trigger("click");
		return w.findComponent({ name: "EditItemDialog" });
	}
	const dialogOpen = (w) => w.vm.showEditDialog ?? w.findComponent({ name: "EditItemDialog" }).props("modelValue");

	it("SPG: klik baris barang membuka dialog edit", async () => {
		const w = mountCart({ spgMode: true });
		await clickRow(w);
		expect(dialogOpen(w)).toBe(true);
	});

	it("SPG: baris dari pesanan yang dibuka ulang (editable) bisa diedit", async () => {
		const w = mountCart({ spgMode: true, items: [{ ...ITEMS[0], pos_order_row: undefined }] });
		await clickRow(w);
		expect(dialogOpen(w)).toBe(true);
	});

	it("kasir: baris pos_order_row tidak bisa diedit", async () => {
		const w = mountCart({ items: [{ ...ITEMS[0], pos_order_row: true }] });
		await clickRow(w);
		expect(dialogOpen(w)).toBe(false);
	});

	it("kasir: baris biasa bisa diedit", async () => {
		const w = mountCart();
		await clickRow(w);
		expect(dialogOpen(w)).toBe(true);
	});
});

describe("InvoiceCart - tombol Penawaran dan Kupon", () => {
	beforeEach(() => setActivePinia(createPinia()));

	it("kasir punya tombol Offers dan Coupon", () => {
		const w = mountCart();
		expect(w.find(".cart-promo-row").exists()).toBe(true);
		expect(w.findAll(".cart-promo-row button")).toHaveLength(2);
	});

	it("keranjang SPG tidak punya keduanya (pindah ke langkah Konfirmasi)", () => {
		const w = mountCart({ spgMode: true });
		expect(w.find(".cart-promo-row").exists()).toBe(false);
	});
});
