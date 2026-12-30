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
vi.mock("@/stores/posShift", async () => {
	const { reactive } = await import("vue");
	const shift = reactive({
		currentProfile: { selling_price_list: "Normal" },
		isSpgMode: false,
		isKepalaToko: false,
	});
	return { __shift: shift, usePOSShiftStore: () => shift };
});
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
const { showWarning } = vi.hoisted(() => ({ showWarning: vi.fn() }));
vi.mock("@/composables/useToast", () => ({
	useToast: () => ({
		showSuccess: vi.fn(),
		showCartSuccess: vi.fn(),
		showError: vi.fn(),
		showWarning,
	}),
}));
globalThis.__ = (s) => s;
import { usePOSCartStore } from "@/stores/posCart";
import { offlineState } from "@/utils/offline/offlineState";
import { __server as stock } from "@/stores/stock";
import { __shift as shift } from "@/stores/posShift";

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
	showWarning.mockReset();
	shift.isSpgMode = false;
	shift.isKepalaToko = false;
	offlineState.set(false);
});
afterEach(() => cart.$dispose());

// Stock store entry: branch quantity plus warehouses elsewhere in the territory
const entry = (qty, outside = {}) => ({
	qty,
	byWarehouse: { "WH PT": qty },
	outside: Object.values(outside).reduce((sum, n) => sum + n, 0),
	outsideByWarehouse: outside,
});
const asSpg = () => {
	shift.isSpgMode = true;
};
const asKepalaToko = () => {
	shift.isSpgMode = true;
	shift.isKepalaToko = true;
};

describe("cashier: a basket above the stock cannot be paid", () => {
	it("stock 10, asking 2: a Sales Invoice with nothing short", () => {
		cart.addItem(item("A"), 2, false, PROFILE);
		expect(cart.targetDoctype).toBe("Sales Invoice");
		expect(cart.shortReason).toBe("");
	});

	it("the basket never turns into a Sales Order", () => {
		cart.addItem(item("A", { actual_qty: 0 }), 1, false, PROFILE);
		expect(cart.targetDoctype).toBe("Sales Invoice");
		expect(cart.shortReason).toContain("Stok Barang A hanya");
		expect(cart.shortReason).toContain("minta Kepala Toko");
	});

	it("stock elsewhere counts only when the cashier picked that warehouse", () => {
		stock.set("A", entry(0, { "WH DKB": 5 }));
		cart.addItem(item("A"), 3, false, PROFILE);
		expect(cart.shortReason).toContain("Pilih gudang WH DKB (stok 5)");
		cart.invoiceItems[0].warehouse = "WH DKB";
		cart.invoiceItems[0].warehouse_manual = true;
		expect(cart.shortReason).toBe("");
	});

	it("3 in stock, asking 10 is short; lowered to 3 it clears", () => {
		cart.addItem(item("A", { actual_qty: 3 }), 10, false, PROFILE);
		expect(cart.shortItems).toHaveLength(1);
		cart.updateItemQuantity("A", 3);
		expect(cart.shortItems).toHaveLength(0);
	});

	it("one dus of 12 plus 5 pcs against 15 pcs is short", () => {
		cart.addItem(item("A", { actual_qty: 15, uom: "Dus", conversion_factor: 12 }), 1, false, PROFILE);
		expect(cart.shortItems).toHaveLength(0);
		cart.addItem(item("A", { actual_qty: 15, uom: "Nos", conversion_factor: 1 }), 5, false, PROFILE);
		expect(cart.invoiceItems).toHaveLength(2);
		expect(cart.shortItems[0]).toMatchObject({ requested: 17, available: 15 });
	});

	it("non-stock items and bundles never block", () => {
		cart.addItem(item("S", { is_stock_item: 0, actual_qty: 0 }), 5, false, PROFILE);
		cart.addItem(item("K", { is_bundle: true, actual_qty: 0 }), 5, false, PROFILE);
		expect(cart.shortItems).toHaveLength(0);
	});

	it("stock that runs out while the item sits in the cart (realtime) blocks", () => {
		stock.set("A", entry(10));
		cart.addItem(item("A"), 4, false, PROFILE);
		expect(cart.shortItems).toHaveLength(0);
		stock.set("A", entry(1));
		expect(cart.shortItems).toHaveLength(1);
		stock.set("A", entry(6));
		expect(cart.shortItems).toHaveLength(0);
	});
});

describe("SPG: only what is in stock goes into the cart", () => {
	beforeEach(asSpg);

	it("refuses an empty item with the reason", () => {
		stock.set("A", entry(0));
		expect(cart.addItem(item("A", { actual_qty: 0 }), 1, false, PROFILE)).toBe(false);
		expect(cart.invoiceItems).toHaveLength(0);
		expect(showWarning.mock.calls[0][0]).toContain("Stok Barang A hanya 0 Nos");
	});

	it("caps the quantity over two lines of one item", () => {
		stock.set("A", entry(15));
		cart.addItem(item("A", { uom: "Dus", conversion_factor: 12 }), 1, false, PROFILE);
		expect(cart.addItem(item("A", { uom: "Nos", conversion_factor: 1 }), 4, false, PROFILE)).toBe(false);
		cart.addItem(item("A", { uom: "Nos", conversion_factor: 1 }), 3, false, PROFILE);
		expect(cart.invoiceItems).toHaveLength(2);
	});

	it("keeps the old quantity when it is raised beyond the stock, lowering is free", () => {
		stock.set("A", entry(5));
		cart.addItem(item("A"), 5, false, PROFILE);
		cart.updateItemQuantity("A", 6);
		expect(cart.invoiceItems[0].quantity).toBe(5);
		expect(showWarning.mock.calls.at(-1)[0]).toContain("diminta 6");
		cart.updateItemQuantity("A", 2);
		expect(cart.invoiceItems[0].quantity).toBe(2);
	});

	it("takes stock of a picked outside warehouse", () => {
		stock.set("A", entry(1, { "WH DKB": 5 }));
		const picked = item("A", { warehouse: "WH DKB", warehouse_manual: true });
		cart.addItem(picked, 6, false, PROFILE);
		expect(cart.invoiceItems[0].quantity).toBe(6);
		expect(cart.shortItems).toHaveLength(0);
	});

	it("lists the item when the stock runs out while the cart is open, also without Sales Orders", () => {
		stock.set("A", entry(4));
		cart.addItem(item("A"), 4, false, PROFILE);
		stock.set("A", entry(2));
		expect(cart.shortReason).toContain("hanya 2 Nos, diminta 4");
	});
});

describe("Kepala Toko: the stock decides between pesanan and Sales Order", () => {
	beforeEach(asKepalaToko);

	it("ready goods are a pesanan, an empty cart too", () => {
		expect(cart.ktRoute).toBe("pesanan");
		stock.set("A", entry(10));
		cart.addItem(item("A"), 10, false, PROFILE);
		expect(cart.ktRoute).toBe("pesanan");
		expect(cart.targetDoctype).toBe("Sales Invoice");
		expect(cart.ktNotes).toEqual([]);
		expect(cart.shortReason).toBe("");
	});

	it("takes an empty item as a Sales Order and picks the warehouse at delivery", () => {
		stock.set("A", entry(0));
		cart.addItem(item("A", { actual_qty: 0 }), 7, false, PROFILE);
		expect(cart.invoiceItems[0].quantity).toBe(7);
		expect(cart.ktRoute).toBe("so");
		expect(cart.targetDoctype).toBe("Sales Order");
		expect(cart.shipsLater).toBe(true);
		expect(cart.shortItems).toHaveLength(0);
		expect(cart.ktNotes[0]).toContain("Barang A (stok 0 Nos, diminta 7)");
		cart.updateItemQuantity("A", 30);
		expect(cart.invoiceItems[0].quantity).toBe(30);
		expect(showWarning).not.toHaveBeenCalled();
	});

	it("a mixed cart takes the empty item but cannot be saved, naming both groups", () => {
		stock.set("A", entry(10));
		stock.set("B", entry(2));
		cart.addItem(item("A"), 1, false, PROFILE);
		cart.addItem(item("B", { actual_qty: 2 }), 5, false, PROFILE);
		expect(cart.invoiceItems).toHaveLength(2);
		expect(cart.ktRoute).toBe("campuran");
		expect(cart.targetDoctype).toBe("Sales Invoice");
		expect(cart.shortReason).toContain("sebagai pesanan: Barang A.");
		expect(cart.shortReason).toContain("sebagai Sales Order: Barang B (stok 2 Nos, diminta 5).");
		cart.removeItem("B", "Nos");
		expect(cart.ktRoute).toBe("pesanan");
	});

	it("follows stock that runs out and comes back while the cart is open", () => {
		stock.set("A", entry(5));
		cart.addItem(item("A"), 4, false, PROFILE);
		expect(cart.ktRoute).toBe("pesanan");
		stock.set("A", entry(1));
		expect(cart.ktRoute).toBe("so");
		stock.set("A", entry(6));
		expect(cart.ktRoute).toBe("pesanan");
	});

	it("stock in another territory warehouse stays a pesanan and asks for the pick", () => {
		stock.set("A", entry(0, { "WH DKB": 5 }));
		cart.addItem(item("A"), 3, false, PROFILE);
		expect(cart.ktRoute).toBe("pesanan");
		expect(cart.shortReason).toContain("Pilih gudang WH DKB (stok 5)");
		cart.invoiceItems[0].warehouse = "WH DKB";
		cart.invoiceItems[0].warehouse_manual = true;
		expect(cart.shortReason).toBe("");
	});

	it("counts two lines of one item together, serial items too", () => {
		stock.set("A", entry(15));
		const serial = { has_serial_no: 1 };
		cart.addItem(item("A", { uom: "Dus", conversion_factor: 12, ...serial }), 1, false, PROFILE);
		expect(cart.ktRoute).toBe("pesanan");
		cart.addItem(item("A", { uom: "Nos", conversion_factor: 1, ...serial }), 4, false, PROFILE);
		expect(cart.ktRoute).toBe("so");
	});

	it("non-stock goods never make a Sales Order", () => {
		cart.addItem(item("S", { is_stock_item: 0, actual_qty: 0 }), 5, false, PROFILE);
		expect(cart.ktRoute).toBe("pesanan");
	});

	it("an emptied cart is a pesanan again", () => {
		cart.addItem(item("A", { actual_qty: 0 }), 1, false, PROFILE);
		cart.clearCart();
		expect(cart.targetDoctype).toBe("Sales Invoice");
		expect(cart.ktRoute).toBe("pesanan");
	});

	it("SPG and cashier have no route notes", () => {
		shift.isKepalaToko = false;
		cart.addItem(item("A", { actual_qty: 0 }), 1, false, PROFILE);
		expect(cart.ktRoute).toBe("pesanan");
		expect(cart.ktNotes).toEqual([]);
	});
});

describe("offline note", () => {
	it("offline with a cached 0 stock: short and the note shows", () => {
		offlineState.set(true);
		stock.set("A", entry(0));
		cart.addItem(item("A", { actual_qty: 0 }), 1, false, PROFILE);
		expect(cart.shortItems).toHaveLength(1);
		expect(cart.stockOfflineNote).toContain("Sedang offline");
	});

	it("online: no note", () => {
		cart.addItem(item("A", { actual_qty: 0 }), 1, false, PROFILE);
		expect(cart.stockOfflineNote).toBe("");
	});

	it("offline with an empty cart: no note", () => {
		offlineState.set(true);
		expect(cart.stockOfflineNote).toBe("");
	});
});
