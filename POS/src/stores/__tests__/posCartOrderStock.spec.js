import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createPinia, setActivePinia } from "pinia";
const { call } = vi.hoisted(() => ({ call: vi.fn() }));
vi.mock("@/utils/apiWrapper", () => ({ call }));
vi.mock("frappe-ui", () => ({ createResource: () => ({ submit: vi.fn(), fetch: vi.fn() }) }));
vi.mock("@/utils/offline", () => ({ isOffline: () => false, getCachedItem: vi.fn() }));
vi.mock("@/utils/offline/offlineState", () => ({
	offlineState: { isOffline: false, subscribe: () => () => {} },
}));
vi.mock("@/utils/offline/db", () => ({ db: {} }));
vi.mock("@/utils/offline/uuid", () => ({ generateUUID: () => "key" }));
vi.mock("@/utils/itemAddons", () => ({ getAddonCarrierItem: () => "ADDON" }));
vi.mock("@/stores/posOffers", () => ({
	usePOSOffersStore: () => ({ updateCartSnapshot: vi.fn(), ensureOffersFetched: vi.fn() }),
}));
// Stock validation on (no negative stock): a sale may not exceed the branch stock
vi.mock("@/stores/posSettings", () => ({
	usePOSSettingsStore: () => ({ shouldEnforceStockValidation: () => true, allowSalesOrder: true }),
}));
vi.mock("@/stores/posShift", () => ({
	usePOSShiftStore: () => ({ currentProfile: { selling_price_list: "Normal" } }),
}));
vi.mock("@/stores/stock", () => ({
	useStockStore: () => ({
		scope: { native: "WH PT", company: "PT", companyByWarehouse: {} },
		ensureScope: vi.fn().mockResolvedValue(),
		getStockByWarehouse: () => ({}),
		getOrderCompany: () => null,
	}),
}));
const showWarning = vi.fn();
vi.mock("@/composables/useToast", () => ({
	useToast: () => ({ showSuccess: vi.fn(), showCartSuccess: vi.fn(), showError: vi.fn(), showWarning }),
}));
globalThis.__ = (s) => s;
import { usePOSCartStore } from "@/stores/posCart";

// 13 in the branch: actual_qty is what checkStockAvailability reads
const ITEM = {
	item_code: "PAIL",
	item_name: "Pail",
	uom: "Nos",
	stock_uom: "Nos",
	rate: 100,
	price_list_rate: 100,
	actual_qty: 13,
	is_stock_item: 1,
	warehouse: "WH PT",
};
const PROFILE = { warehouse: "WH PT" };
let cart;

beforeEach(() => {
	setActivePinia(createPinia());
	cart = usePOSCartStore();
	cart.posProfile = "POS";
	call.mockReset().mockResolvedValue([]);
	showWarning.mockReset();
});
afterEach(() => cart.$dispose());

describe("a cashier basket above the branch stock is kept and blocks payment", () => {
	it("takes the quantity into the cart and says what is short", () => {
		cart.addItem({ ...ITEM }, 20, false, PROFILE);
		expect(cart.invoiceItems[0].quantity).toBe(20);
		expect(cart.targetDoctype).toBe("Sales Invoice");
		expect(cart.shortReason).toContain("Stok Pail hanya");
	});

	it("raising the quantity above the stock is kept and flagged", () => {
		cart.addItem({ ...ITEM }, 2, false, PROFILE);
		expect(cart.shortItems).toHaveLength(0);
		cart.updateItemQuantity("PAIL", 25);
		expect(showWarning).not.toHaveBeenCalled();
		expect(cart.invoiceItems[0].quantity).toBe(25);
		expect(cart.shortItems[0]).toMatchObject({ requested: 25, available: 13 });
	});
});
