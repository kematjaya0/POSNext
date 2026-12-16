import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createPinia, setActivePinia } from "pinia";
const { call } = vi.hoisted(() => ({ call: vi.fn() }));
vi.mock("@/utils/apiWrapper", () => ({ call }));
vi.mock("frappe-ui", () => ({ createResource: () => ({ submit: vi.fn(), fetch: vi.fn() }) }));
vi.mock("@/utils/offline", () => ({ isOffline: () => false, getCachedItem: vi.fn() }));
// Like the real offlineState: a plain object that reports changes through subscribe().
vi.mock("@/utils/offline/offlineState", () => {
	const listeners = new Set();
	return {
		offlineState: {
			isOffline: false,
			subscribe(fn) {
				listeners.add(fn);
				return () => listeners.delete(fn);
			},
			set(value) {
				this.isOffline = value;
				listeners.forEach((fn) => fn({ isOffline: value }));
			},
		},
	};
});
vi.mock("@/utils/offline/db", () => ({ db: {} }));
vi.mock("@/utils/offline/uuid", () => ({ generateUUID: () => "key" }));
vi.mock("@/utils/itemAddons", () => ({ getAddonCarrierItem: () => "ADDON" }));
vi.mock("@/stores/posOffers", () => ({
	usePOSOffersStore: () => ({
		updateCartSnapshot: vi.fn(),
		ensureOffersFetched: vi.fn(),
		clearOneTimeContext: vi.fn(),
	}),
}));
vi.mock("@/stores/posSettings", () => ({
	usePOSSettingsStore: () => ({ shouldEnforceStockValidation: () => true, allowSalesOrder: true }),
}));
vi.mock("@/stores/posShift", () => ({
	usePOSShiftStore: () => ({ currentProfile: { selling_price_list: "Normal" } }),
}));
vi.mock("@/stores/stock", async () => {
	const { reactive } = await import("vue");
	// item_code -> { qty (branch), outside }, as the real stock store keeps it
	const server = reactive(new Map());
	return {
		__server: server,
		useStockStore: () => ({
			server,
			scope: { native: "WH PT", company: "PT", companyByWarehouse: {} },
			ensureScope: vi.fn().mockResolvedValue(),
			getStockByWarehouse: () => ({}),
			getOrderCompany: () => null,
		}),
	};
});
vi.mock("@/composables/useToast", () => ({
	useToast: () => ({
		showSuccess: vi.fn(),
		showCartSuccess: vi.fn(),
		showError: vi.fn(),
		showWarning: vi.fn(),
	}),
}));
globalThis.__ = (s) => s;
import { usePOSCartStore } from "@/stores/posCart";
import { offlineState } from "@/utils/offline/offlineState";
import { __server as stock } from "@/stores/stock";

const item = (code, over = {}) => ({
	item_code: code,
	item_name: `Barang ${code}`,
	uom: "Nos",
	stock_uom: "Nos",
	rate: 100,
	price_list_rate: 100,
	actual_qty: 10,
	outside_qty: 0,
	is_stock_item: 1,
	warehouse: "WH PT",
	...over,
});
const PROFILE = { warehouse: "WH PT" };
let cart;

beforeEach(() => {
	setActivePinia(createPinia());
	cart = usePOSCartStore();
	cart.posProfile = "POS";
	call.mockReset().mockResolvedValue([]);
	stock.clear();
	offlineState.set(false);
});
afterEach(() => cart.$dispose());

describe("stock lock to Pesanan", () => {
	it("stock 10, asking 2: Nota stays, no lock", () => {
		cart.addItem(item("A"), 2, false, PROFILE);
		expect(cart.lockedDoctype).toBeNull();
		expect(cart.targetDoctype).toBe("Sales Invoice");
		cart.setTargetDoctype("Sales Order");
		expect(cart.targetDoctype).toBe("Sales Order");
	});

	it("branch 0 but 5 elsewhere in the territory, asking 3: no lock", () => {
		cart.addItem(item("A", { actual_qty: 0, outside_qty: 5 }), 3, false, PROFILE);
		expect(cart.lockedDoctype).toBeNull();
		expect(cart.targetDoctype).toBe("Sales Invoice");
	});

	it("no stock anywhere: locked to Pesanan, with a reason", () => {
		cart.addItem(item("A", { actual_qty: 0 }), 1, false, PROFILE);
		expect(cart.lockedDoctype).toBe("Sales Order");
		expect(cart.targetDoctype).toBe("Sales Order");
		expect(cart.orderOnlyReason).toContain("Barang A");
		expect(cart.orderOnlyReason).toContain("hanya bisa jadi Pesanan");
	});

	it("the cashier cannot switch back to Nota while locked", () => {
		cart.addItem(item("A", { actual_qty: 0 }), 1, false, PROFILE);
		cart.setTargetDoctype("Sales Invoice");
		expect(cart.targetDoctype).toBe("Sales Order");
	});

	it("3 in total, asking 10: locked; lowered to 3: Nota opens again", () => {
		cart.addItem(item("A", { actual_qty: 3 }), 10, false, PROFILE);
		expect(cart.targetDoctype).toBe("Sales Order");
		cart.updateItemQuantity("A", 3);
		expect(cart.lockedDoctype).toBeNull();
		expect(cart.targetDoctype).toBe("Sales Invoice");
	});

	it("one line of a dus of 12 plus 5 pcs against 15 pcs is short", () => {
		cart.addItem(item("A", { actual_qty: 15, uom: "Dus", conversion_factor: 12 }), 1, false, PROFILE);
		expect(cart.lockedDoctype).toBeNull();
		cart.addItem(item("A", { actual_qty: 15, uom: "Nos", conversion_factor: 1 }), 5, false, PROFILE);
		expect(cart.invoiceItems).toHaveLength(2);
		expect(cart.lockedDoctype).toBe("Sales Order");
	});

	it("mixed basket: one empty item locks the whole cart, removing it reopens Nota", () => {
		cart.addItem(item("A"), 1, false, PROFILE);
		cart.addItem(item("B", { actual_qty: 0 }), 1, false, PROFILE);
		expect(cart.targetDoctype).toBe("Sales Order");
		expect(cart.orderOnlyReason).toContain("Barang B");
		cart.removeItem("B");
		expect(cart.lockedDoctype).toBeNull();
		expect(cart.targetDoctype).toBe("Sales Invoice");
	});

	it("does not override the cashier's own Pesanan when the lock goes away", () => {
		cart.addItem(item("A"), 1, false, PROFILE);
		cart.setTargetDoctype("Sales Order");
		cart.addItem(item("B", { actual_qty: 0 }), 1, false, PROFILE);
		expect(cart.lockedDoctype).toBe("Sales Order");
		cart.removeItem("B");
		expect(cart.lockedDoctype).toBeNull();
		expect(cart.targetDoctype).toBe("Sales Order");
	});

	it("non-stock items and bundles do not lock", () => {
		cart.addItem(item("S", { is_stock_item: 0, actual_qty: 0 }), 5, false, PROFILE);
		cart.addItem(item("K", { is_bundle: true, actual_qty: 0 }), 5, false, PROFILE);
		expect(cart.lockedDoctype).toBeNull();
	});

	it("a variant with no stock can be added and locks", () => {
		cart.addItem(item("V-RED", { actual_qty: 0, variant_of: "V" }), 1, false, PROFILE);
		expect(cart.targetDoctype).toBe("Sales Order");
	});

	it("stock that runs out while the item sits in the cart (realtime) locks", () => {
		stock.set("A", { qty: 10, outside: 0 });
		cart.addItem(item("A"), 4, false, PROFILE);
		expect(cart.lockedDoctype).toBeNull();
		stock.set("A", { qty: 1, outside: 0 });
		expect(cart.lockedDoctype).toBe("Sales Order");
		stock.set("A", { qty: 6, outside: 0 });
		expect(cart.lockedDoctype).toBeNull();
		expect(cart.targetDoctype).toBe("Sales Invoice");
	});

	it("clearing the cart returns to Nota", () => {
		cart.addItem(item("A", { actual_qty: 0 }), 1, false, PROFILE);
		cart.clearCart();
		expect(cart.targetDoctype).toBe("Sales Invoice");
		expect(cart.lockedDoctype).toBeNull();
	});
});

describe("offline note", () => {
	it("offline with a cached 0 stock: locked and the note shows", () => {
		offlineState.set(true);
		stock.set("A", { qty: 0, outside: 0 });
		cart.addItem(item("A", { actual_qty: 0 }), 1, false, PROFILE);
		expect(cart.lockedDoctype).toBe("Sales Order");
		expect(cart.stockLockOfflineNote).toContain("Sedang offline");
	});

	it("online: no note", () => {
		cart.addItem(item("A", { actual_qty: 0 }), 1, false, PROFILE);
		expect(cart.stockLockOfflineNote).toBe("");
	});

	it("offline with an empty cart: no note", () => {
		offlineState.set(true);
		expect(cart.stockLockOfflineNote).toBe("");
	});
});
