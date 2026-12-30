// @vitest-environment jsdom
import { enableAutoUnmount, mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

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
import { usePOSCartStore } from "@/stores/posCart";
import { shiftState } from "@/composables/useShift";

// A cart left mounted reacts to the shared shift state and takes over the active pinia
enableAutoUnmount(afterEach);

const ITEMS = [
	{ item_code: "A", item_name: "Cat A", quantity: 1, rate: 10000, uom: "Nos", warehouse: "W", amount: 10000 },
];

// `plugins`: a cart test pins its own pinia, stores of earlier tests still react to the shift
function mountCart(props = {}, plugins = []) {
	return mount(InvoiceCart, {
		props: { items: ITEMS, currency: "IDR", ...props },
		global: {
			plugins,
			mocks: { __: globalThis.__ },
			stubs: { EditItemDialog: true, Teleport: true },
		},
	});
}

// The old Sales Invoice / Sales Order switch carried these two labels
const docTypeButtons = (w) =>
	w.findAll("button").filter((b) => ["Invoice", "Sales Order"].includes(b.text().trim()));
const checkout = (w) => w.find(".cart-checkout-btn");
const banner = (w) => w.find("[data-test='stock-short-banner']");

describe("InvoiceCart - tanpa pilihan jenis dokumen", () => {
	beforeEach(() => {
		setActivePinia(createPinia());
		usePOSSettingsStore().settings.allow_sales_order = 1;
	});

	it.each([
		["kasir", {}],
		["kasir di HP", { mobile: true }],
		["SPG", { spgMode: true }],
	])("%s tidak punya sakelar Invoice / Sales Order", (name, props) => {
		expect(docTypeButtons(mountCart(props))).toHaveLength(0);
	});
});

describe("InvoiceCart - stok tidak cukup", () => {
	let cart;
	const short = {
		...ITEMS[0],
		quantity: 4,
		is_stock_item: 1,
		actual_qty: 1,
		stock_uom: "Nos",
	};
	beforeEach(() => {
		setActivePinia(createPinia());
		shiftState.value.spgMode = false;
		shiftState.value.kepalaToko = false;
		usePOSSettingsStore().settings.enabled = 1;
		usePOSSettingsStore().settings.allow_negative_stock = 0;
		cart = usePOSCartStore();
		cart.invoiceItems = [short];
	});

	it("kasir: Checkout mati, barang, stok dan jumlahnya disebut", () => {
		const w = mountCart({ items: cart.invoiceItems });
		expect(checkout(w).attributes("disabled")).toBeDefined();
		expect(banner(w).text()).toContain("Belum bisa Checkout");
		expect(banner(w).text()).toContain("Stok Cat A hanya 1 Nos, diminta 4");
	});

	it("kasir: cukup stoknya, Checkout menyala tanpa keterangan", () => {
		cart.invoiceItems = [{ ...short, actual_qty: 9 }];
		const w = mountCart({ items: cart.invoiceItems });
		expect(checkout(w).attributes("disabled")).toBeUndefined();
		expect(banner(w).exists()).toBe(false);
	});

	it("SPG: tombol tetap membuka dialog, keterangannya untuk penyimpanan", () => {
		shiftState.value.spgMode = true;
		const w = mountCart({ spgMode: true, items: cart.invoiceItems });
		expect(checkout(w).attributes("disabled")).toBeUndefined();
		expect(checkout(w).text()).toBe("Simpan Pesanan");
		expect(banner(w).text()).toContain("Pesanan belum bisa disimpan");
	});

	const asKt = () => {
		shiftState.value.spgMode = true;
		shiftState.value.kepalaToko = true;
	};
	const reset = () => {
		shiftState.value.spgMode = false;
		shiftState.value.kepalaToko = false;
	};
	const note = (w) => w.find("[data-test='kt-route-note']");
	const faktur = (w) => w.find("[data-test='spg-faktur-open']");

	it("Kepala Toko: barang ready jadi Simpan Pesanan tanpa keterangan", () => {
		asKt();
		cart.invoiceItems = [{ ...short, actual_qty: 9 }];
		for (const mobile of [false, true]) {
			const w = mountCart({ spgMode: true, mobile, items: cart.invoiceItems, spgFakturAvailable: true }, [cart._p]);
			expect(checkout(w).text()).toBe("Simpan Pesanan");
			expect(note(w).exists()).toBe(false);
			expect(faktur(w).exists()).toBe(true);
		}
		reset();
	});

	it("Kepala Toko: keranjang campuran, tombol mati dan kedua kelompok disebut", () => {
		asKt();
		cart.invoiceItems = [short, { ...short, item_code: "B", item_name: "Cat B", actual_qty: 9 }];
		const w = mountCart({ spgMode: true, items: cart.invoiceItems }, [cart._p]);
		expect(checkout(w).attributes("disabled")).toBeDefined();
		expect(note(w).text()).toContain("sebagai pesanan: Cat B.");
		expect(note(w).text()).toContain("sebagai Sales Order: Cat A (stok 1 Nos, diminta 4).");
		expect(banner(w).exists()).toBe(false);
		reset();
	});

	it("Kepala Toko: barang kosong boleh, tombol Buat Sales Order dan sebabnya", () => {
		shiftState.value.spgMode = true;
		shiftState.value.kepalaToko = true;
		const w = mountCart({ spgMode: true, items: cart.invoiceItems, spgFakturAvailable: true }, [cart._p]);
		expect(checkout(w).attributes("disabled")).toBeUndefined();
		expect(checkout(w).text()).toBe("Buat Sales Order");
		expect(banner(w).exists()).toBe(false);
		expect(note(w).text()).toContain("Cat A (stok 1 Nos, diminta 4)");
		expect(faktur(w).exists()).toBe(false);
		shiftState.value.kepalaToko = false;
		shiftState.value.spgMode = false;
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
