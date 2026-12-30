import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createPinia, setActivePinia } from "pinia";
import { nextTick, reactive } from "vue";

const { call, worker, state } = vi.hoisted(() => ({
	call: vi.fn(),
	worker: {
		searchCachedItems: vi.fn(),
		findCachedItemByBarcode: vi.fn(),
		cacheItems: vi.fn(async () => {}),
		setShowVariantsAsItems: vi.fn(async () => {}),
		getCacheStats: vi.fn(async () => ({ items: 0, cacheReady: false })),
		isCacheReady: vi.fn(async () => true),
	},
	state: { offline: false, settings: null },
}));
vi.mock("@/utils/apiWrapper", () => ({ call }));
vi.mock("frappe-ui", () => ({
	createResource: () => ({ submit: vi.fn(), fetch: vi.fn(), reload: vi.fn() }),
}));
vi.mock("@/utils/offline", () => ({ isOffline: () => state.offline }));
vi.mock("@/utils/offline/workerClient", () => ({ offlineWorker: worker }));
vi.mock("@/utils/offline/items", () => ({ updateItemBatchSerialData: vi.fn() }));
vi.mock("@/utils/performanceConfig", () => ({
	performanceConfig: {
		get: (key) => ({ searchDebounce: 100, searchBatchSize: 500, itemsPerPage: 20 })[key],
		getRecommendedWorkerCount: () => 1,
	},
}));
vi.mock("@/stores/stock", () => ({
	useStockStore: () => ({
		init: vi.fn(),
		reserve: vi.fn(),
		getDisplayStock: () => 0,
		server: new Map(),
	}),
}));
vi.mock("@/stores/posSettings", () => ({ usePOSSettingsStore: () => state.settings }));
vi.mock("@/stores/posShift", () => ({ usePOSShiftStore: () => ({ profileWarehouse: null }) }));
vi.mock("@/composables/useRealtimePosProfile", () => ({
	useRealtimePosProfile: () => ({ onPosProfileUpdate: () => () => {} }),
}));

import { useItemSearchStore } from "@/stores/itemSearch";

const rows = (...codes) => codes.map((item_code) => ({ item_code, item_name: item_code }));
const codes = (store) => store.filteredItems.map((i) => i.item_code);

function deferred() {
	let resolve;
	const promise = new Promise((r) => (resolve = r));
	return { promise, resolve };
}

let store;
const wait = () => vi.advanceTimersByTimeAsync(150);

beforeEach(() => {
	vi.useFakeTimers();
	vi.clearAllMocks();
	state.offline = false;
	state.settings = reactive({ showVariantsAsItems: true });
	worker.searchCachedItems.mockResolvedValue([]);
	call.mockResolvedValue([]);
	setActivePinia(createPinia());
	store = useItemSearchStore();
});
afterEach(() => vi.useRealTimers());

describe("item search replies", () => {
	it("drops a late reply of an earlier search", async () => {
		const slow = deferred();
		call.mockImplementationOnce(() => slow.promise).mockResolvedValueOnce(rows("BARU"));
		store.setSearchTerm("lama");
		await wait();
		store.setSearchTerm("baru");
		await wait();
		slow.resolve(rows("LAMA"));
		await wait();
		expect(codes(store)).toEqual(["BARU"]);
	});

	it("drops a reply that arrives after clear", async () => {
		const slow = deferred();
		call.mockImplementationOnce(() => slow.promise);
		store.setSearchTerm("lama");
		await wait();
		store.clearSearch();
		slow.resolve(rows("LAMA"));
		await wait();
		expect(store.searchResults).toEqual([]);
	});

	it("drops a reply that arrives after a brand change", async () => {
		const slow = deferred();
		call.mockImplementationOnce(() => slow.promise);
		store.setSearchTerm("cat");
		await wait();
		store.setSelectedBrand("B");
		slow.resolve(rows("LAMA"));
		await wait();
		expect(store.searchResults).toEqual([]);
	});

	it("settles the promise of a replaced search", async () => {
		const first = store.setSearchTerm("a");
		const second = store.setSearchTerm("ab");
		await wait();
		await expect(first).resolves.toEqual([]);
		await expect(second).resolves.toEqual([]);
	});

	it("an empty server reply replaces cached rows", async () => {
		worker.searchCachedItems.mockResolvedValue(rows("BASI"));
		store.setSearchTerm("cat");
		await wait();
		expect(store.searchResults).toEqual([]);
	});

	it("a server error keeps the cached rows", async () => {
		worker.searchCachedItems.mockResolvedValue(rows("CACHE"));
		call.mockRejectedValue(new Error("down"));
		store.setSearchTerm("cat");
		await wait();
		expect(codes(store)).toEqual(["CACHE"]);
	});

	it("offline shows the cache only, also when it finds nothing", async () => {
		worker.searchCachedItems.mockResolvedValueOnce(rows("CACHE")).mockResolvedValueOnce([]);
		state.offline = true;
		store.setSearchTerm("cat");
		await wait();
		expect(codes(store)).toEqual(["CACHE"]);
		store.setSearchTerm("catx");
		await wait();
		expect(store.searchResults).toEqual([]);
		expect(call).not.toHaveBeenCalled();
	});

	it("offline a barcode is looked up on the device, also when it is unknown", async () => {
		state.offline = true;
		store.posProfile = "UJI";
		worker.findCachedItemByBarcode.mockResolvedValueOnce({ item_code: "V" }).mockResolvedValueOnce(null);
		expect(await store.searchByBarcode("555")).toEqual({ item_code: "V" });
		expect(await store.searchByBarcode("000")).toBeNull();
		expect(worker.findCachedItemByBarcode.mock.calls).toEqual([["555"], ["000"]]);
	});

	it("the search box asks the cache without the exact-code lookup", async () => {
		store.setSearchTerm("cat");
		await wait();
		expect(worker.searchCachedItems).toHaveBeenCalledWith("cat", 500, 0, {
			lookup: false,
			ready: true,
		});
		await store.getItem("A");
		expect(worker.searchCachedItems).toHaveBeenLastCalledWith("A", 1);
	});
});

describe("variant mode change", () => {
	it("fetches the cached items again with the new mode", async () => {
		call.mockImplementation(async (method) =>
			method.endsWith("get_items_count") ? 1 : method.endsWith("get_items") ? rows("A") : []
		);
		await store.loadAllItems("P");
		call.mockClear();

		state.settings.showVariantsAsItems = false;
		await nextTick();
		await vi.advanceTimersByTimeAsync(1000);

		const fetched = call.mock.calls.filter(([method]) => method.includes("get_items"));
		expect(fetched.length).toBeGreaterThan(0);
		expect(fetched.every(([, args]) => args.show_variants_as_items === 0)).toBe(true);
		expect(fetched.some(([method]) => method.endsWith("get_items_bulk"))).toBe(true);
	});

	it("does nothing before items were loaded", async () => {
		state.settings.showVariantsAsItems = false;
		await nextTick();
		expect(call).not.toHaveBeenCalled();
	});
});
