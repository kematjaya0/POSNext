// @vitest-environment jsdom
import { mount } from "@vue/test-utils";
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
import { usePOSCartStore } from "@/stores/posCart";
import { shiftState } from "@/composables/useShift";

const SPGS = [
	{ sales_person: "Rina", sales_person_name: "Rina" },
	{ sales_person: "Dewi", sales_person_name: "Dewi" },
];
let cartStore;

function mountCart(props = {}) {
	return mount(InvoiceCart, {
		props: { items: [], currency: "IDR", ...props },
		global: {
			mocks: { __: globalThis.__ },
			stubs: { EditItemDialog: true, Teleport: true },
		},
	});
}
const t = (w, name) => w.find(`[data-test="${name}"]`);

describe("InvoiceCart - shared Customer Umum", () => {
	let originalProfile;
	beforeEach(() => {
		setActivePinia(createPinia());
		originalProfile = shiftState.value.pos_profile;
		shiftState.value.pos_profile = { name: "POS-PT", customer: "CUST-UMUM" };
	});
	afterEach(() => { shiftState.value.pos_profile = originalProfile; });

	it.each([false, true])("blocks editing the default customer (mobile: %s), while allowing replacement", async (mobile) => {
		const w = mountCart({ mobile, customer: { name: "CUST-UMUM", customer_name: "Umum" } });
		expect(w.find('button[title="Edit customer details"]').exists()).toBe(false);
		await w.find(".cart-cust-info").trigger("click");
		expect(w.emitted("edit-customer")).toBeUndefined();
		expect(w.find('button[title="Create new customer"]').exists()).toBe(true);
		// The existing remove control still clears the selection for another customer.
		await w.find('button[title="Remove customer"]').trigger("click");
		expect(w.emitted("select-customer")[0]).toEqual([null]);
		w.unmount();
	});

	it.each([false, true])("keeps editing a registered customer (mobile: %s)", async (mobile) => {
		const customer = { name: "CUST-ANDI", customer_name: "Andi" };
		const w = mountCart({ mobile, customer });
		await w.find('button[title="Edit customer details"]').trigger("click");
		expect(w.emitted("edit-customer")[0]).toEqual([customer]);
		if (mobile) {
			await w.find(".cart-cust-info").trigger("click");
			expect(w.emitted("edit-customer")).toHaveLength(2);
		}
		w.unmount();
	});
});

describe("InvoiceCart - SPG order strip (U4)", () => {
	beforeEach(() => {
		setActivePinia(createPinia());
		cartStore = usePOSCartStore();
	});

	it("shows the order number, SPG name, customer and the locked hint when an order is loaded", async () => {
		cartStore.loadPosOrder({
			name: "SPO-000009-1",
			sales_person: "Rina",
			spg_name: "Rina Wati",
			items: [],
		});
		cartStore.setCustomer({ name: "CUST-1", customer_name: "Toko Maju" });
		const w = mountCart();

		const strip = t(w, "order-strip");
		expect(strip.exists()).toBe(true);
		expect(strip.text()).toContain("Pesanan SPO-000009-1");
		expect(t(w, "order-strip-spg").text()).toBe("SPG: Rina Wati");
		expect(strip.text()).toContain("Pelanggan: Toko Maju");
		expect(strip.text()).toContain("Omset Sales Invoice ini otomatis tercatat untuk Rina Wati.");
		expect(strip.text()).toContain("Isi pesanan dikunci");

		await t(w, "order-strip-release").trigger("click");
		expect(w.emitted("clear-cart")).toHaveLength(1);
	});

	it("an order by Kepala Toko without a sales person says no SPG gets the omset", () => {
		cartStore.loadPosOrder({
			name: "SPO-10",
			sales_person: null,
			spg_name: "Pak Hendra",
			pembuat_peran: "Kepala Toko",
			items: [],
		});
		const w = mountCart();
		expect(t(w, "order-strip-spg").text()).toBe("Kepala Toko: Pak Hendra");
		expect(t(w, "order-strip").text()).toContain("Dibuat Kepala Toko: nota ini tidak masuk omset SPG.");
		expect(t(w, "order-strip").text()).not.toContain("otomatis tercatat");
	});

	it("is absent without an order", () => {
		expect(t(mountCart(), "order-strip").exists()).toBe(false);
	});
});

const ITEMS = [
	{ item_code: "A", item_name: "Cat A", quantity: 1, rate: 10000, uom: "Nos", warehouse: "W", amount: 10000 },
];

describe("InvoiceCart - SPG row on a direct sale (U5, F4)", () => {
	beforeEach(() => {
		setActivePinia(createPinia());
		cartStore = usePOSCartStore();
	});

	it("is hidden on an empty cart and visible once there are items", () => {
		expect(t(mountCart({ spgChoices: SPGS }), "spg-picker").exists()).toBe(false);
		const w = mountCart({ spgChoices: SPGS, items: ITEMS });
		expect(t(w, "spg-picker").exists()).toBe(true);
		expect(t(w, "spg-value").text()).toBe("Tanpa SPG");
		expect(t(w, "spg-list").exists()).toBe(false);
		expect(cartStore.directSalesPerson).toBeNull();
	});

	it("opens a small list, picks one SPG into the cart state, and back to Tanpa SPG", async () => {
		const w = mountCart({ spgChoices: SPGS, items: ITEMS });
		await t(w, "spg-toggle").trigger("click");
		expect(w.findAll("[data-test='spg-option']")).toHaveLength(2);

		await w.findAll("[data-test='spg-option']")[0].trigger("click");
		expect(cartStore.directSalesPerson).toEqual(SPGS[0]);
		expect(t(w, "spg-list").exists()).toBe(false);
		expect(t(w, "spg-value").text()).toBe("Rina");

		await t(w, "spg-toggle").trigger("click");
		await t(w, "spg-none").trigger("click");
		expect(cartStore.directSalesPerson).toBeNull();
	});

	it("resets to Tanpa SPG when the cart is cleared (also after a sale)", async () => {
		const w = mountCart({ spgChoices: SPGS, items: ITEMS });
		await t(w, "spg-toggle").trigger("click");
		await w.findAll("[data-test='spg-option']")[1].trigger("click");
		expect(cartStore.directSalesPerson?.sales_person).toBe("Dewi");

		await cartStore.clearCart();
		expect(cartStore.directSalesPerson).toBeNull();
	});

	it("an SPG order shows the locked name, no list and no click target", () => {
		cartStore.loadPosOrder({ name: "SPO-1", sales_person: "Rina", spg_name: "Rina Wati", items: [] });
		const w = mountCart({ spgChoices: SPGS, items: ITEMS });
		expect(t(w, "spg-picker").exists()).toBe(false);
		expect(t(w, "spg-locked-name").text()).toBe("Rina Wati");
		expect(t(w, "spg-locked").text()).toContain("dari pesanan");
		expect(t(w, "spg-toggle").exists()).toBe(false);
		// nothing on an empty cart even for an order
		expect(t(mountCart({ spgChoices: SPGS }), "spg-locked").exists()).toBe(false);
	});

	it("is hidden for the SPG and without a branch list", () => {
		expect(t(mountCart({ spgChoices: SPGS, items: ITEMS, spgMode: true }), "spg-picker").exists()).toBe(false);
		expect(t(mountCart({ spgChoices: [], items: ITEMS }), "spg-picker").exists()).toBe(false);
	});
});

describe("InvoiceCart - variant values", () => {
	beforeEach(() => setActivePinia(createPinia()));

	it("shows them on a variant row only", () => {
		const row = (item_code, extra) => ({ item_code, item_name: item_code, uom: "Pcs", quantity: 1, rate: 1000, ...extra });
		const w = mountCart({
			items: [row("CAT-MRH-B", { attributes: { Warna: "Merah", Ukuran: "25 KG" } }), row("KUAS")],
		});
		expect(w.findAll("[data-test='cart-item-attributes']").map((p) => p.text())).toEqual(["Merah · 25 KG"]);
	});
});

// One-warehouse branch: no split preview, yet two lines of one item need a name
describe("InvoiceCart - two lines of one item", () => {
	beforeEach(() => {
		setActivePinia(createPinia());
		cartStore = usePOSCartStore();
	});

	it("names each line's warehouse without a split preview", () => {
		const line = (line_id, warehouse) => ({
			line_id, item_code: "X", item_name: "Cat X", quantity: 1, uom: "Nos", rate: 1000, warehouse,
		});
		cartStore.invoiceItems = [line("L1", "Toko - PT"), line("L2", "Gudang B - PT")];
		const w = mountCart({ items: cartStore.invoiceItems });
		const titles = ["Toko - PT", "Gudang B - PT"].map((name) => w.find(`li[title="${name}"], [title="${name}"]`));
		expect(titles.every((found) => found.exists())).toBe(true);
		w.unmount();
	});
});
