import { beforeEach, describe, expect, it, vi } from "vitest";
import { createPinia, setActivePinia } from "pinia";
import { reactive } from "vue";

const { call, worker, state, stockEntries } = vi.hoisted(() => ({
	call: vi.fn(),
	worker: {
		searchCachedItems: vi.fn(),
		searchCachedItemsByGroup: vi.fn(),
		searchCachedItemsByBrand: vi.fn(),
		countCachedItemsByGroup: vi.fn(),
		cacheItems: vi.fn(async () => {}),
		setShowVariantsAsItems: vi.fn(async () => {}),
		getCacheStats: vi.fn(),
	},
	state: { offline: false },
	stockEntries: { map: null },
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
vi.mock("@/stores/stock", async () => {
	const { reactive: r } = await import("vue");
	const map = r(new Map());
	const reserved = r(new Map());
	stockEntries.map = map;
	stockEntries.reserved = reserved;
	return {
		useStockStore: () => ({
			server: map,
			init: (items) =>
				items.forEach((i) =>
					map.set(i.item_code, { qty: i.actual_qty ?? 0, outside: i.outside_qty || 0 })
				),
			reserve: (rows) =>
				rows.forEach((row) => reserved.set(row.item_code, Number(row.quantity) || 0)),
			getDisplayStock: (code) => (map.get(code)?.qty || 0) - (reserved.get(code) || 0),
		}),
	};
});
vi.mock("@/stores/posSettings", () => ({
	usePOSSettingsStore: () => reactive({ showVariantsAsItems: true }),
}));
vi.mock("@/stores/posShift", () => ({ usePOSShiftStore: () => ({ profileWarehouse: null }) }));
vi.mock("@/composables/useRealtimePosProfile", () => ({
	useRealtimePosProfile: () => ({ onPosProfileUpdate: () => () => {} }),
}));

import { useItemSearchStore } from "@/stores/itemSearch";

const row = (item_code, actual_qty = 5, over = {}) => ({
	item_code,
	item_name: item_code,
	item_group: "Cat",
	is_stock_item: 1,
	actual_qty,
	...over,
});
const codes = (store) => store.filteredItems.map((i) => i.item_code);

function deferred() {
	let resolve;
	const promise = new Promise((r) => (resolve = r));
	return { promise, resolve };
}

// Server: 3 items in the catalogue, 1 of them ready
const READY = [row("ADA")];
const ALL = [row("ADA"), row("KOSONG", 0), row("LAGI", 0)];
function server(method, args) {
	if (method.endsWith("get_items_count")) return args.only_ready ? READY.length : ALL.length;
	if (method.endsWith("get_items_bulk")) return Promise.resolve([]);
	if (method.endsWith("get_items")) return args.only_ready ? READY : ALL;
	return [];
}
const sent = (suffix) =>
	call.mock.calls.filter(([method]) => method.endsWith(suffix)).map(([, args]) => args);

let store;

beforeEach(() => {
	vi.clearAllMocks();
	stockEntries.map.clear();
	stockEntries.reserved.clear();
	state.offline = false;
	worker.searchCachedItems.mockResolvedValue([]);
	worker.searchCachedItemsByGroup.mockResolvedValue([]);
	worker.searchCachedItemsByBrand.mockResolvedValue([]);
	worker.countCachedItemsByGroup.mockResolvedValue(0);
	worker.getCacheStats.mockResolvedValue({ items: 0, cacheReady: false });
	call.mockImplementation(async (method, args) => server(method, args));
	setActivePinia(createPinia());
	store = useItemSearchStore();
});

describe("Ready is the default and is sent to the server", () => {
	it("starts with ready and loads only ready items, counting the whole catalogue apart", async () => {
		expect(store.stockFilter).toBe("ready");
		await store.loadAllItems("P");
		expect(codes(store)).toEqual(["ADA"]);
		expect(store.totalServerItems).toBe(1);
		expect(sent("get_items")[0].only_ready).toBe(1);
		expect(sent("get_items_count").map((a) => a.only_ready)).toEqual([0, 1]);
	});

	it("still syncs every item to the device, unfiltered and from the start", async () => {
		await store.loadAllItems("P");
		await vi.waitFor(() => expect(store.cacheSyncing).toBe(false));
		const bulk = sent("get_items_bulk");
		expect(bulk[0].start).toBe(0);
		expect(bulk.every((a) => a.only_ready === undefined)).toBe(true);
		// Progress is counted against the whole catalogue, not the ready items
		expect(store.cacheStats.totalServerItems).toBe(3);
	});

	it("sends the option on every list request", async () => {
		await store.setPosProfile(null);
		store.posProfile = "P";
		store.itemGroups = [{ item_group: "Cat", child_groups: ["Cat Anak"] }];
		await store.setSelectedItemGroup("Cat");
		await store.fetchPage(2);
		await store.setSelectedBrand("B");
		await store.loadMoreItems();
		await store.setSearchTerm("ca");
		await vi.waitFor(() => expect(sent("get_items").at(-1).search_term).toBe("ca"));
		for (const args of [...sent("get_items"), ...sent("get_items_count")]) {
			expect(args.only_ready).toBe(1);
		}
		// A group with children: the bulk endpoint cannot filter, get_items is used
		expect(sent("get_items_bulk")).toEqual([]);
	});
});

describe("switching", () => {
	beforeEach(async () => {
		await store.loadAllItems("P");
		call.mockClear();
	});

	it("reloads page 1 and keeps the search term and the group tab", async () => {
		await store.setSelectedItemGroup("Cat");
		await store.setSearchTerm("a");
		call.mockClear();

		await store.setStockFilter("semua");

		expect(store.stockFilter).toBe("semua");
		expect(store.selectedItemGroup).toBe("Cat");
		expect(store.searchTerm).toBe("a");
		expect(store.switching).toBe(false);
		expect(store.totalServerItems).toBe(3);
		expect(store.currentOffset).toBe(3);
		expect(sent("get_items").map((a) => [a.start, a.only_ready, a.item_group])).toEqual([
			[0, 0, "Cat"],
			[0, 0, "Cat"],
		]);
		expect(codes(store)).toEqual(["ADA", "KOSONG", "LAGI"]);
	});

	it("keeps the brand tab", async () => {
		await store.setSelectedBrand("B");
		call.mockClear();
		await store.setStockFilter("semua");
		expect(store.selectedBrand).toBe("B");
		expect(sent("get_items")[0].brand).toBe("B");
	});

	it("does nothing for the option already chosen", async () => {
		await store.setStockFilter("ready");
		expect(call).not.toHaveBeenCalled();
	});

	it("shows an empty list, not the old rows, when nothing is ready", async () => {
		await store.setStockFilter("semua");
		call.mockImplementation(async (method) => (method.endsWith("count") ? 0 : []));
		await store.setStockFilter("ready");
		expect(codes(store)).toEqual([]);
		expect(store.totalServerItems).toBe(0);
	});

	it("drops a reply of the option that was left", async () => {
		await store.setStockFilter("semua");
		const slow = deferred();
		call.mockImplementation(async (method, args) =>
			method.endsWith("get_items") && args.only_ready ? slow.promise : server(method, args)
		);
		const toReady = store.setStockFilter("ready");
		await store.setStockFilter("semua");
		slow.resolve([row("BASI")]);
		await toReady;
		expect(codes(store)).toEqual(["ADA", "KOSONG", "LAGI"]);
		expect(store.totalServerItems).toBe(3);
		expect(store.switching).toBe(false);
		expect(store.loading).toBe(false);
	});

	it("falls back to the ready items on the device when the request fails", async () => {
		await store.setStockFilter("semua");
		call.mockImplementation(async () => {
			throw new Error("offline");
		});
		worker.searchCachedItems.mockResolvedValue([row("SIMPANAN")]);
		worker.countCachedItemsByGroup.mockResolvedValue(1);
		await store.setStockFilter("ready");
		expect(codes(store)).toEqual(["SIMPANAN"]);
		expect(worker.searchCachedItems).toHaveBeenLastCalledWith("", 20, 0, { ready: true });
		expect(store.totalServerItems).toBe(1);
	});
});

describe("offline", () => {
	beforeEach(() => {
		state.offline = true;
		worker.getCacheStats.mockResolvedValue({ items: 3, cacheReady: true });
		worker.searchCachedItems.mockImplementation(async (term, limit, offset, options) =>
			options?.ready ? READY : ALL
		);
		worker.countCachedItemsByGroup.mockResolvedValue(1);
	});

	it("asks the device for ready items and counts them", async () => {
		await store.loadAllItems("P");
		expect(codes(store)).toEqual(["ADA"]);
		expect(store.totalServerItems).toBe(1);
		await store.setStockFilter("semua");
		expect(codes(store)).toEqual(["ADA", "KOSONG", "LAGI"]);
		expect(store.totalServerItems).toBe(3);
		expect(call).not.toHaveBeenCalled();
	});

	it("pages a brand tab from the device with the filter", async () => {
		store.posProfile = "P";
		worker.searchCachedItemsByBrand.mockResolvedValue([row("MEREK")]);
		await store.setSelectedBrand("B");
		await store.fetchPage(2);
		expect(worker.searchCachedItemsByBrand).toHaveBeenLastCalledWith("B", 20, 20, {
			ready: true,
		});
	});
});

describe("live stock", () => {
	beforeEach(async () => {
		call.mockImplementation(async (method) =>
			method.endsWith("count")
				? 4
				: method.endsWith("get_items")
					? [
							row("ADA", 2),
							row("LUAR", 0, { outside_qty: 3 }),
							row("JASA", 0, { is_stock_item: 0 }),
							{ item_code: "TANPA-DATA", item_name: "x", is_stock_item: 1 },
						]
					: []
		);
		await store.loadAllItems("P");
	});

	it("keeps an item the cart has taken all of", () => {
		store.setCartItems([{ item_code: "ADA", quantity: 2 }]);
		expect(codes(store)).toContain("ADA");
		expect(store.filteredItems.find((i) => i.item_code === "ADA").actual_qty).toBe(0);
	});

	it("hides an item that sells out while the page is open, and shows it under Semua", () => {
		stockEntries.map.set("ADA", { qty: 0, outside: 0 });
		expect(codes(store)).toEqual(["LUAR", "JASA", "TANPA-DATA"]);
		stockEntries.map.set("ADA", { qty: 1, outside: 0 });
		expect(codes(store)).toContain("ADA");
	});

	it("hides nothing that carries no stock data", () => {
		expect(codes(store)).toEqual(["ADA", "LUAR", "JASA", "TANPA-DATA"]);
	});

	it("changes the list version on a fetch only", () => {
		const version = store.listVersion;
		stockEntries.map.set("ADA", { qty: 0, outside: 0 });
		expect(store.listVersion).toBe(version);
	});
});
