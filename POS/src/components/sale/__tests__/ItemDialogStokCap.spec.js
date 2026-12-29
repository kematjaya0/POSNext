// @vitest-environment jsdom
// SPG: the item dialogs cap the quantity at what the stock can supply (posCart.supplyProblem)
import { flushPromises, mount } from "@vue/test-utils";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { cart } = vi.hoisted(() => ({
	cart: { invoiceItems: [], saleSplit: { rows: new Map() }, spgStockOnly: true, supplyProblem: null },
}));
vi.mock("@/utils/apiWrapper", () => ({ call: vi.fn(async () => ({})) }));
vi.mock("@/utils/offline", () => ({ isOffline: () => false }));
vi.mock("@/utils/offline/offlineState", () => ({ offlineState: { isOffline: true } }));
vi.mock("@/utils/offline/items", () => ({
	getCachedVariants: vi.fn(async () => VARIANTS),
	cacheItems: vi.fn(),
}));
vi.mock("@/stores/posCart", () => ({ usePOSCartStore: () => cart }));
vi.mock("frappe-ui", () => ({
	createResource: () => ({ submit: vi.fn(), reload: vi.fn() }),
	Dialog: { template: "<div><slot name='body-content' /><slot name='actions' /></div>" },
	Button: {
		props: ["disabled"],
		template: "<button :disabled='disabled' @click=\"$emit('click')\"><slot /></button>",
	},
	FeatherIcon: { template: "<i />" },
}));
vi.hoisted(() => {
	globalThis.__ = (s, args = []) => String(s).replace(/\{(\d+)\}/g, (_, i) => args[i]);
});

import ItemSelectionDialog from "@/components/sale/ItemSelectionDialog.vue";

const variant = (code, warna, qty) => ({
	item_code: code,
	item_name: `Cat ${warna}`,
	stock_uom: "Nos",
	is_stock_item: 1,
	actual_qty: qty,
	outside_qty: 0,
	rate: 100,
	attributes: { Warna: warna },
});
const VARIANTS = [variant("V-M", "MERAH", 0), variant("V-B", "BIRU", 5)];
const ITEM = { item_code: "A", item_name: "Cat A", stock_uom: "Nos", uom: "Nos", is_stock_item: 1 };

async function open(props) {
	const wrapper = mount(ItemSelectionDialog, {
		props: { modelValue: false, item: ITEM, posProfile: "UJI", ...props },
		global: {
			mocks: { __: globalThis.__ },
			stubs: { WarehouseStockList: true, TranslatedHTML: true },
		},
	});
	await wrapper.setProps({ modelValue: true });
	await flushPromises();
	return wrapper;
}
const confirm = (w) => w.findAll("button").find((b) => b.text() === "Add to Cart");

beforeEach(() => {
	cart.spgStockOnly = true;
	cart.supplyProblem = vi.fn((item, { qty }) => (qty > 3 ? "Stok Cat A hanya 3 Nos." : ""));
});

describe("ItemSelectionDialog - quantity cap", () => {
	it("disables Add to Cart with the reason beyond the stock", async () => {
		const wrapper = await open({ mode: "uom" });
		expect(confirm(wrapper).attributes("disabled")).toBeUndefined();
		await wrapper.find("input[type='number']").setValue(4);
		expect(confirm(wrapper).attributes("disabled")).toBeDefined();
		expect(wrapper.find("[data-test='supply-problem']").text()).toBe("Stok Cat A hanya 3 Nos.");
		await wrapper.find("input[type='number']").trigger("keydown", { key: "Enter" });
		expect(wrapper.emitted("option-selected")).toBeUndefined();
	});

	it("an empty variant cannot be picked, a stocked one can", async () => {
		const wrapper = await open({ mode: "variant" });
		const value = (text) => wrapper.findAll("button").find((b) => b.text().startsWith(text));
		expect(value("MERAH").attributes("disabled")).toBeDefined();
		expect(value("MERAH").text()).toContain("kosong");
		await value("BIRU").trigger("click");
		expect(confirm(wrapper).attributes("disabled")).toBeUndefined();
	});

	it("leaves every variant open for the cashier and Kepala Toko", async () => {
		cart.spgStockOnly = false;
		const wrapper = await open({ mode: "variant" });
		const merah = wrapper.findAll("button").find((b) => b.text() === "MERAH");
		expect(merah.attributes("disabled")).toBeUndefined();
	});
});
