// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { flushPromises, mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { call } = vi.hoisted(() => ({ call: vi.fn(async () => []) }));
vi.mock("frappe-ui", () => ({
	createResource: () => ({ data: null, loading: false, fetch: vi.fn(), reload: vi.fn() }),
	call,
	Dialog: { template: "<div><slot name='body-content' /><slot name='actions' /></div>" },
	Button: { template: "<button><slot /></button>" },
	FeatherIcon: { template: "<i />" },
}));
vi.mock("@/utils/offline/workerClient", () => ({
	offlineWorker: new Proxy({}, { get: () => vi.fn(async () => null) }),
}));
vi.mock("@/composables/useToast", () => ({
	useToast: () => ({ showWarning: vi.fn(), showInfo: vi.fn(), showError: vi.fn() }),
}));
globalThis.__ = (s, args = []) => String(s).replace(/\{(\d+)\}/g, (_, i) => args[i]);

import ItemSelectionDialog from "@/components/sale/ItemSelectionDialog.vue";
import ItemsSelector from "@/components/sale/ItemsSelector.vue";
import { useItemSearchStore } from "@/stores/itemSearch";

const variant = (code, size) => ({
	item_code: code,
	item_name: `VINILEX-${size}`,
	stock_uom: "Nos",
	uom: "Nos",
	rate: 1000,
	is_stock_item: 1,
	variant_of: "TPL",
	attributes: { Warna: "PUTIH", Ukuran: size },
});
const ROWS = [variant("TPL-5", "5 KG"), variant("TPL-25", "25 KG")];
const mocks = { __: globalThis.__ };
const stubs = { WarehouseAvailabilityDialog: true, LazyImage: true };

beforeEach(() => setActivePinia(createPinia()));

describe("search box and variant rows", () => {
	const mountSelector = (props) =>
		mount(ItemsSelector, {
			props: { posProfile: "UJI", ...props },
			global: { mocks, stubs },
		});

	it.each([
		["phone", true],
		["desktop", false],
	])("has an X button only with text, on %s", async (_, mobile) => {
		const w = mountSelector({ mobile });
		const clear = () => w.find("[data-test='search-clear']");
		expect(clear().exists()).toBe(false);
		await w.find("#item-search").setValue("cat");
		expect(clear().exists()).toBe(true);
		await w.find("#item-search").trigger("click");
		expect(useItemSearchStore().searchTerm).toBe("cat");
		await clear().trigger("click");
		expect(useItemSearchStore().searchTerm).toBe("");
	});

	it("shows two variants of one template as two rows with their values", async () => {
		const w = mountSelector({ mobile: true });
		await flushPromises(); // let the initial load finish
		useItemSearchStore().allItems = ROWS;
		await flushPromises();
		expect(w.findAll("[data-test='item-attributes']").map((p) => p.text())).toEqual([
			"PUTIH · 5 KG",
			"PUTIH · 25 KG",
		]);
	});

	it("the placeholder mentions brand and size", () => {
		expect(mountSelector({ mobile: true }).find("#item-search").attributes("placeholder")).toBe(
			"Search by name, brand, size, item code or scan barcode"
		);
	});
});

describe("unit popup of a variant row", () => {
	it("shows the variant's values and asks for the unit only", async () => {
		const item = { ...ROWS[0], item_uoms: [{ uom: "Box", conversion_factor: 4 }] };
		const w = mount(ItemSelectionDialog, {
			props: { modelValue: false, item, mode: "uom", posProfile: "UJI" },
			global: { mocks, stubs: { WarehouseStockList: true } },
		});
		await w.setProps({ modelValue: true });
		await flushPromises();
		expect(w.find("[data-test='selection-attributes']").text().replace(/\s+/g, " ")).toBe(
			"Warna: PUTIH · Ukuran: 5 KG"
		);
		expect(w.text()).toContain("Box");
		expect(w.text()).not.toContain("Choose a variant");
	});
});

describe("tapping a row (POSSale.handleItemSelected)", () => {
	// POSSale is too large to mount: run its own routing function with stubs
	const source = readFileSync(resolve(process.cwd(), "src/pages/POSSale.vue"), "utf8");
	const body = source.match(/\nfunction handleItemSelected\([\s\S]*?\n}\n/)[0];

	function tap(item, { warehouseChoice = false, autoAdd = false, problem = "" } = {}) {
		const cartStore = {
			posOrder: null,
			addItem: vi.fn(),
			setPendingItem: vi.fn(),
			supplyProblem: () => problem,
		};
		const uiStore = {};
		const addToWarehouse = vi.fn();
		new Function(
			"cartStore",
			"uiStore",
			"shiftStore",
			"hasWarehouseChoice",
			"addItemToSessionWarehouse",
			`${body}; return handleItemSelected;`
		)(cartStore, uiStore, {}, () => warehouseChoice, addToWarehouse)(item, autoAdd);
		return { cartStore, uiStore, addToWarehouse };
	}

	it("a variant with one unit and one warehouse goes straight to the cart", () => {
		const { cartStore, uiStore } = tap(ROWS[0]);
		expect(cartStore.addItem).toHaveBeenCalledWith(ROWS[0], 1, false, undefined);
		expect(uiStore.showItemSelectionDialog).toBeUndefined();
	});

	it.each([
		["several units", { ...ROWS[0], item_uoms: [{ uom: "Box" }] }, {}],
		["several warehouses", ROWS[0], { warehouseChoice: true }],
	])("a variant with %s opens the unit popup, with no variant step", (_, item, options) => {
		const { cartStore, uiStore } = tap(item, options);
		expect(cartStore.setPendingItem).toHaveBeenCalledWith(item, 1, "uom");
		expect(uiStore.showItemSelectionDialog).toBe(true);
		expect(cartStore.addItem).not.toHaveBeenCalled();
	});

	const LUAR = { ...ROWS[0], outside_qty: 50 };

	it("SPG scan of an item only another branch has opens the warehouse picker", () => {
		const { cartStore, uiStore, addToWarehouse } = tap(LUAR, {
			autoAdd: true,
			warehouseChoice: true,
			problem: "Pilih gudang UTAMA (stok 50).",
		});
		expect(cartStore.setPendingItem).toHaveBeenCalledWith(LUAR, 1, "uom");
		expect(uiStore.showItemSelectionDialog).toBe(true);
		expect(addToWarehouse).not.toHaveBeenCalled();
	});

	// supplyProblem is "" for an item the branch has, and always for the cashier
	it("any other scan goes straight to the cart", () => {
		const { uiStore, addToWarehouse } = tap(LUAR, { autoAdd: true, warehouseChoice: true });
		expect(addToWarehouse).toHaveBeenCalledWith(LUAR, 1, true);
		expect(uiStore.showItemSelectionDialog).toBeUndefined();
	});
});
