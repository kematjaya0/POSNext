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
vi.mock("@/stores/posSettings", () => ({
	usePOSSettingsStore: () => ({ shouldEnforceStockValidation: () => false }),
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
// Branch: PT session warehouse (no stock of B) and CV warehouse (5 of B); B belongs to the CV.
vi.mock("@/stores/stock", () => ({
	useStockStore: () => ({
		scope: {
			native: "WH PT",
			company: "PT",
			companyByWarehouse: {
				"WH PT": { company: "PT", abbr: "PT" },
				"WH CV": { company: "CV", abbr: "CV" },
			},
		},
		ensureScope: vi.fn().mockResolvedValue(),
		getStockByWarehouse: () => ({ "WH PT": 0, "WH CV": 5 }),
		getOrderCompany: () => "CV",
	}),
}));
vi.mock("@/composables/useToast", () => ({
	useToast: () => ({ showSuccess: vi.fn(), showCartSuccess: vi.fn(), showError: vi.fn(), showWarning: vi.fn() }),
}));
globalThis.__ = (s) => s;
import { usePOSCartStore } from "@/stores/posCart";
import { __shift as shift } from "@/stores/posShift";
// Only the Kepala Toko's cart is a Sales Order, when the stock cannot supply it (5 of 8)
const asKepalaToko = () => {
	shift.isKepalaToko = true;
};

let cart;
const row = (values = {}) => ({
	item_code: "B",
	item_name: "B",
	uom: "Nos",
	stock_uom: "Nos",
	quantity: 8,
	rate: 100,
	price_list_rate: 100,
	amount: 800,
	warehouse: "WH PT",
	is_stock_item: 1,
	actual_qty: 5,
	...values,
});
const methods = () => call.mock.calls.map(([method]) => method).filter((m) => m.includes("allocation"));

beforeEach(() => {
	vi.useFakeTimers();
	setActivePinia(createPinia());
	cart = usePOSCartStore();
	cart.posProfile = "POS";
	call.mockReset().mockResolvedValue([]);
	shift.isKepalaToko = false;
});
afterEach(() => {
	cart.$dispose();
	vi.clearAllTimers();
	vi.useRealTimers();
});

describe("cart preview follows the mode", () => {
	it("asks the sale allocation for an invoice", async () => {
		cart.invoiceItems = [row()];
		await vi.advanceTimersByTimeAsync(400);
		expect(methods()).toEqual(["pos_next.api.split_invoice.preview_allocation"]);
	});

	it("asks the order allocation in Kepala Toko mode", async () => {
		cart.invoiceItems = [row()];
		await vi.advanceTimersByTimeAsync(400);
		asKepalaToko();
		await vi.advanceTimersByTimeAsync(400);
		expect(methods()).toEqual([
			"pos_next.api.split_invoice.preview_allocation",
			"pos_next.api.split_invoice.preview_order_allocation",
		]);
	});

	it("learns whole units from the sale preview: a Sales Order when no warehouse has them", async () => {
		call.mockImplementation(async (method) =>
			method.includes("allocation") ? [[{ warehouse: "WH PT", qty: 1, whole_uom: true }]] : []
		);
		asKepalaToko();
		// 30 pcs in one warehouse hold two dus of 12, three are asked
		cart.invoiceItems = [row({ uom: "Dus", conversion_factor: 12, quantity: 3, actual_qty: 36 })];
		expect(cart.ktRoute).toBe("pesanan");
		await vi.advanceTimersByTimeAsync(400);
		cart.invoiceItems[0].actual_qty = 35;
		expect(cart.ktRoute).toBe("so");
		await vi.advanceTimersByTimeAsync(2000);
		// Settled: one sale preview, one order preview, no loop
		expect(methods()).toEqual([
			"pos_next.api.split_invoice.preview_allocation",
			"pos_next.api.split_invoice.preview_order_allocation",
		]);
	});

	it("previews the order locally until the server answers", () => {
		cart.invoiceItems = [row()];
		asKepalaToko();
		// Shortfall of 3 goes to the CV (order company), not the PT session warehouse
		expect(cart.saleSplit.groups.map((g) => [g.abbr, g.amount])).toEqual([["CV", 800]]);
		shift.isKepalaToko = false;
		expect(cart.saleSplit.groups.map((g) => [g.abbr, g.amount])).toEqual([
			["PT", 300],
			["CV", 500],
		]);
	});

	it("shows the server's order allocation when it answers", async () => {
		call.mockResolvedValue([[{ warehouse: "WH CV", qty: 8, company: "CV", abbr: "CV" }]]);
		cart.invoiceItems = [row()];
		asKepalaToko();
		await vi.advanceTimersByTimeAsync(400);
		expect(cart.getExpectedAllocation()).toEqual([["B", "WH CV", 8]]);
	});
});
