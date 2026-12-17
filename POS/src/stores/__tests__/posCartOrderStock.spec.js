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

describe("stock never blocks the cart; a short basket locks to a Sales Order", () => {
	it("takes a sale above the branch stock into the cart and locks it to Pesanan", () => {
		cart.addItem({ ...ITEM }, 20, false, PROFILE);
		expect(cart.invoiceItems[0].quantity).toBe(20);
		expect(cart.targetDoctype).toBe("Sales Order");
		expect(cart.lockedDoctype).toBe("Sales Order");
	});

	it("raising the quantity above the stock is allowed and locks", () => {
		cart.addItem({ ...ITEM }, 2, false, PROFILE);
		expect(cart.targetDoctype).toBe("Sales Invoice");
		cart.updateItemQuantity("PAIL", 25);
		expect(showWarning).not.toHaveBeenCalled();
		expect(cart.invoiceItems[0].quantity).toBe(25);
		expect(cart.targetDoctype).toBe("Sales Order");
	});
});
