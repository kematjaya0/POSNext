// @vitest-environment jsdom
import { mount } from "@vue/test-utils";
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
import { useItemSearchStore } from "@/stores/itemSearch";
import { useStockStore } from "@/stores/stock";

const item = (code, stock_by_company) => ({
	item_code: code,
	item_name: `Cat ${code}`,
	rate: 1000,
	uom: "Nos",
	stock_by_company,
});
const ITEMS = [
	item("PT", { MJP: 3 }),
	item("CV", { BISC: 3 }),
	item("MIX", { MJP: 3, BISC: 3 }),
	item("KOSONG", { MJP: 0 }),
];
const EXPECTED = ["PPN", "NON PPN", "MIX", null];

async function mountSelector(mobile, view) {
	useStockStore().scope = {
		native: "T",
		company: "PT",
		companyByWarehouse: {
			T: { company: "PT", abbr: "MJP", is_pkp: 1 },
			G: { company: "CV", abbr: "BISC", is_pkp: 0 },
		},
	};
	useItemSearchStore().filteredItems = ref(ITEMS);
	const w = mount(ItemsSelector, {
		props: { posProfile: "UJI", mobile },
		global: { mocks: { __: globalThis.__ }, stubs: { WarehouseAvailabilityDialog: true } },
	});
	if (view === "list") w.vm.viewMode = "list";
	await nextTick();
	return w;
}

describe("ItemsSelector - label PPN / MIX / NON PPN", () => {
	beforeEach(() => setActivePinia(createPinia()));

	it.each([
		["mobile", true, "grid"],
		["desktop grid", false, "grid"],
		["desktop table", false, "list"],
	])("%s", async (name, mobile, view) => {
		const w = await mountSelector(mobile, view);
		const badges = ITEMS.map((entry, i) => {
			const holder = w
				.findAll("[data-test='ppn-badge']")
				.filter((b) => b.element.dataset.item === entry.item_code);
			return holder[0]?.text() ?? null;
		});
		expect(badges).toEqual(EXPECTED);
	});
});
