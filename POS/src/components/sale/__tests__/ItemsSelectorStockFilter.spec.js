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
vi.mock("@/composables/useToast", () => ({
	useToast: () => ({ showWarning: vi.fn(), showInfo: vi.fn(), showError: vi.fn() }),
}));
vi.hoisted(() => {
	globalThis.__ = (s, args = []) => String(s).replace(/\{(\d+)\}/g, (_, i) => args[i]);
});

import ItemsSelector from "@/components/sale/ItemsSelector.vue";
import { shiftState } from "@/composables/useShift";
import { useItemSearchStore } from "@/stores/itemSearch";

async function mountSelector({ mobile = false, spg = false, kt = false, items = [] } = {}) {
	shiftState.value.spgMode = spg;
	shiftState.value.kepalaToko = kt;
	const store = useItemSearchStore();
	store.filteredItems = ref(items);
	const setStockFilter = vi.fn(async (value) => {
		store.stockFilter = value;
	});
	store.setStockFilter = setStockFilter;
	const w = mount(ItemsSelector, {
		props: { posProfile: "UJI", mobile },
		global: { mocks: { __: globalThis.__ }, stubs: { WarehouseAvailabilityDialog: true } },
	});
	await flushPromises();
	store.loading = false;
	await nextTick();
	return { w, store, setStockFilter };
}

const button = (w, value) => w.get(`[data-test='stock-filter-${value}']`);
const pressed = (w, value) => button(w, value).attributes("aria-pressed");

beforeEach(() => setActivePinia(createPinia()));

describe.each([
	["phone SPG", { mobile: true, spg: true }],
	["phone Kepala Toko", { mobile: true, spg: true, kt: true }],
	["desktop cashier", {}],
	["desktop SPG", { spg: true }],
])("Ready / Semua (%s)", (name, options) => {
	it("has one two-button control with Ready pressed", async () => {
		const { w } = await mountSelector(options);
		const groups = w.findAll("[data-test='stock-filter']");
		expect(groups).toHaveLength(1);
		expect(groups[0].attributes("role")).toBe("group");
		expect(groups[0].findAll("button").map((b) => b.text())).toEqual(["Ready", "Semua"]);
		expect([pressed(w, "ready"), pressed(w, "semua")]).toEqual(["true", "false"]);
	});

	it("switches to Semua and back", async () => {
		const { w, setStockFilter } = await mountSelector(options);
		await button(w, "semua").trigger("click");
		expect(setStockFilter).toHaveBeenLastCalledWith("semua");
		expect([pressed(w, "ready"), pressed(w, "semua")]).toEqual(["false", "true"]);
		await button(w, "ready").trigger("click");
		expect(setStockFilter).toHaveBeenLastCalledWith("ready");
	});

	it("explains an empty Ready list and offers all items, keeping the term", async () => {
		const { w, store, setStockFilter } = await mountSelector(options);
		expect(w.text()).toContain("Tidak ada barang ready.");
		store.searchTerm = "xyz";
		await nextTick();
		expect(w.text()).toContain('Tidak ada barang ready untuk "xyz".');
		await w.get("[data-test='show-all-items']").trigger("click");
		expect(setStockFilter).toHaveBeenCalledWith("semua");
		expect(store.searchTerm).toBe("xyz");
		expect(w.find("[data-test='show-all-items']").exists()).toBe(false);
	});

	it("shows loading, not the empty message, while switching", async () => {
		const { w, store } = await mountSelector(options);
		store.switching = true;
		await nextTick();
		expect(w.text()).not.toContain("Tidak ada barang ready");
		expect(w.find("[data-test='show-all-items']").exists()).toBe(false);
	});

	it("does not offer the button when there are items", async () => {
		const items = [
			{ item_code: "A", item_name: "A", is_stock_item: 1, actual_qty: 1, uom: "u" },
		];
		const { w } = await mountSelector({ ...options, items });
		expect(w.find("[data-test='show-all-items']").exists()).toBe(false);
	});
});
