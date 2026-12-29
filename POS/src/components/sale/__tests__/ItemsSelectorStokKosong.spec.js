// @vitest-environment jsdom
import { flushPromises, mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { nextTick, ref } from "vue";

vi.mock("frappe-ui", () => ({
	createResource: () => ({ data: null, loading: false, fetch: vi.fn(), reload: vi.fn() }),
	call: vi.fn(async () => ({})),
	Dialog: { template: "<div><slot name='body-content' /></div>" },
	Button: { template: "<button><slot /></button>" },
	FeatherIcon: { template: "<i />" },
}));
vi.mock("@/utils/offline/workerClient", () => ({
	offlineWorker: new Proxy({}, { get: () => vi.fn(async () => null) }),
}));
const { showWarning } = vi.hoisted(() => ({ showWarning: vi.fn() }));
vi.mock("@/composables/useToast", () => ({
	useToast: () => ({ showWarning, showInfo: vi.fn(), showError: vi.fn() }),
}));
vi.hoisted(() => {
	globalThis.__ = (s, args = []) => String(s).replace(/\{(\d+)\}/g, (_, i) => args[i]);
});

import ItemsSelector from "@/components/sale/ItemsSelector.vue";
import { shiftState } from "@/composables/useShift";
import { useItemSearchStore } from "@/stores/itemSearch";
import { useStockStore } from "@/stores/stock";

const item = (code, qty, over = {}) => ({
	item_code: code,
	item_name: `Cat ${code}`,
	rate: 1000,
	uom: "Nos",
	stock_uom: "Nos",
	is_stock_item: 1,
	actual_qty: qty,
	outside_qty: 0,
	...over,
});
const ITEMS = [
	item("KOSONG", 0),
	item("ADA", 4),
	item("LUAR", 0, { outside_qty: 3 }),
	item("JASA", 0, { is_stock_item: 0 }),
];

async function mountSelector({ mobile = false, view = "grid", spg = true, kt = false } = {}) {
	shiftState.value.spgMode = spg;
	shiftState.value.kepalaToko = kt;
	useItemSearchStore().filteredItems = ref(ITEMS);
	const stock = useStockStore();
	stock.server.clear();
	stock.scope = { native: "T", company: "PT", companyByWarehouse: {} };
	const w = mount(ItemsSelector, {
		props: { posProfile: "UJI", mobile },
		global: { mocks: { __: globalThis.__ }, stubs: { WarehouseAvailabilityDialog: true } },
	});
	if (view === "list") w.vm.viewMode = "list";
	await nextTick();
	return w;
}

// The card / row that shows the item name
const holder = (w, code) =>
	w
		.findAll("[data-item-row]")
		.find((el) => el.attributes("data-item-row") === code);

// The card handlers run on the next animation frame
const frame = () => new Promise((resolve) => requestAnimationFrame(resolve));

beforeEach(() => {
	setActivePinia(createPinia());
	showWarning.mockReset();
});

describe.each([
	["phone", { mobile: true }],
	["desktop grid", {}],
	["desktop list", { view: "list" }],
])("ItemsSelector - stok kosong for the SPG (%s)", (name, options) => {
	it("marks the empty item and does not select it", async () => {
		const w = await mountSelector(options);
		const empty = holder(w, "KOSONG");
		expect(empty.text()).toContain("Stok kosong");
		expect(empty.attributes("aria-disabled")).toBe("true");
		await empty.trigger("click");
		await frame();
		expect(w.emitted("item-selected")).toBeUndefined();
		expect(showWarning.mock.calls[0][0]).toBe(
			"Stok Cat KOSONG kosong. Minta Kepala Toko membuat Sales Order."
		);
	});

	it("keeps stocked, outside-stocked and service items selectable", async () => {
		const w = await mountSelector(options);
		await holder(w, "ADA").trigger("click");
		await frame();
		expect(w.emitted("item-selected")[0][0].item_code).toBe("ADA");
		for (const code of ["ADA", "LUAR", "JASA"]) {
			expect(holder(w, code).text()).not.toContain("Stok kosong");
			expect(holder(w, code).attributes("aria-disabled")).toBeUndefined();
		}
	});

	it.each([
		["cashier", { spg: false }],
		["Kepala Toko", { kt: true }],
	])("does not mark anything for the %s", async (who, mode) => {
		const w = await mountSelector({ ...options, ...mode });
		expect(w.text()).not.toContain("Stok kosong");
	});
});

describe("ItemsSelector - stok kosong on a scan", () => {
	it("does not add a scanned empty item", async () => {
		const w = await mountSelector();
		useItemSearchStore().searchByBarcode = vi.fn().mockResolvedValue(ITEMS[0]);
		const input = w.find("input[type='text']");
		await input.setValue("8991234");
		await input.trigger("keydown", { key: "Enter" });
		await flushPromises();
		expect(useItemSearchStore().searchByBarcode).toHaveBeenCalled();
		expect(w.emitted("item-selected")).toBeUndefined();
		expect(showWarning).toHaveBeenCalled();
	});
});
