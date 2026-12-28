import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createPinia, setActivePinia } from "pinia";
import { nextTick } from "vue";
const { call, updateCartSnapshot, tintable } = vi.hoisted(() => ({
	call: vi.fn(),
	updateCartSnapshot: vi.fn(),
	tintable: { value: true },
}));
vi.mock("@/utils/apiWrapper", () => ({ call }));
vi.mock("frappe-ui", () => ({ createResource: () => ({ submit: vi.fn(), fetch: vi.fn() }) }));
vi.mock("@/utils/offline", () => ({ isOffline: () => false, getCachedItem: vi.fn() }));
vi.mock("@/utils/offline/offlineState", () => ({
	offlineState: { isOffline: false, subscribe: () => () => {} },
}));
vi.mock("@/utils/offline/db", () => ({ db: {} }));
vi.mock("@/utils/offline/uuid", () => ({ generateUUID: () => "key" }));
vi.mock("@/utils/itemAddons", () => ({
	getAddonCarrierItem: () => "ADDON",
	isTintable: () => tintable.value,
}));
vi.mock("@/stores/posOffers", () => ({
	usePOSOffersStore: () => ({
		updateCartSnapshot,
		ensureOffersFetched: vi.fn(),
		loadOneTimeContextForCustomer: vi.fn(),
		hasFetched: true,
		clearOneTimeContext: vi.fn(),
	}),
}));
vi.mock("@/stores/posSettings", () => ({
	usePOSSettingsStore: () => ({ shouldEnforceStockValidation: () => false, allowSalesOrder: true }),
}));
vi.mock("@/stores/posShift", () => ({
	usePOSShiftStore: () => ({
		profileWarehouse: "W1",
		currentProfile: { selling_price_list: "Normal" },
	}),
}));
vi.mock("@/stores/stock", () => ({
	useStockStore: () => ({
		scope: { native: "W1", company: "PT", companyByWarehouse: {} },
		ensureScope: vi.fn().mockResolvedValue(),
		getStockByWarehouse: () => ({}),
		getOrderCompany: () => null,
	}),
}));
vi.mock("@/composables/useToast", () => ({
	useToast: () => ({
		showSuccess: vi.fn(),
		showCartSuccess: vi.fn(),
		showError: vi.fn(),
		showWarning: vi.fn(),
	}),
}));
globalThis.__ = (s, args = []) => String(s).replace(/\{(\d+)\}/g, (_, i) => args[i]);
import { usePOSCartStore } from "@/stores/posCart";

const ITEM = {
	item_code: "X",
	item_name: "Cat X",
	uom: "Nos",
	stock_uom: "Nos",
	rate: 1000,
	price_list_rate: 1000,
	item_uoms: [{ uom: "Dus", conversion_factor: 10 }],
};
/** As POSSale sends them: A is the session warehouse (never a pick), B is picked by hand. */
const AUTO = { ...ITEM, warehouse: "W1" };
const CLICK_A = { ...ITEM, warehouse: "W1", warehouse_manual: false };
const PICK_B = { ...ITEM, warehouse: "W2", warehouse_manual: true };
let cart;

beforeEach(() => {
	vi.useFakeTimers();
	setActivePinia(createPinia());
	cart = usePOSCartStore();
	cart.posProfile = "POS";
	tintable.value = false;
	call.mockReset().mockResolvedValue([]);
	updateCartSnapshot.mockReset();
});
afterEach(() => {
	cart.$dispose();
	vi.useRealTimers();
});

const add = (item, qty = 1) => cart.addItem({ ...item }, qty);
const lines = () =>
	cart.invoiceItems.map((r) => [r.warehouse_manual ? r.warehouse : "", r.uom, r.quantity]);

describe("one line per picked warehouse", () => {
	it("A then B gives A=1 and B=1", () => {
		add(CLICK_A);
		add(PICK_B);
		expect(lines()).toEqual([
			["", "Nos", 1],
			["W2", "Nos", 1],
		]);
		expect(cart.invoiceItems.map((r) => r.warehouse)).toEqual(["W1", "W2"]);
		expect(cart.subtotal).toBe(2000);
	});

	it("B then A gives B=1 and A=1", () => {
		add(PICK_B);
		add(CLICK_A);
		expect(lines()).toEqual([
			["W2", "Nos", 1],
			["", "Nos", 1],
		]);
		expect(cart.invoiceItems.map((r) => r.warehouse)).toEqual(["W2", "W1"]);
	});

	it("the same pick twice is one line of 2", () => {
		add(PICK_B);
		add(PICK_B);
		expect(lines()).toEqual([["W2", "Nos", 2]]);
	});

	it("an auto add never joins a line with a pick", () => {
		add(PICK_B);
		add(AUTO);
		add(AUTO);
		expect(lines()).toEqual([
			["W2", "Nos", 1],
			["", "Nos", 2],
		]);
	});

	it("a click on the session warehouse shares the auto line", () => {
		add(CLICK_A);
		add(AUTO);
		expect(lines()).toEqual([["", "Nos", 2]]);
	});

	it("another UOM of the same pick is its own line", () => {
		add(PICK_B);
		add({ ...PICK_B, uom: "Dus", conversion_factor: 10 });
		expect(lines()).toEqual([
			["W2", "Nos", 1],
			["W2", "Dus", 1],
		]);
	});

	it("a tinted line is not joined: the can of a pick asks which colour", () => {
		tintable.value = true;
		const tinted = add(PICK_B);
		cart.setItemTinting(tinted.line_id, "Nos", { job: "J1", hpp_tinta: 100 });
		expect(add(PICK_B)).toBeNull();
		const plain = cart.resolveTintChoice("new");
		expect(plain.line_id).not.toBe(tinted.line_id);
		expect(plain.warehouse).toBe("W2");
		expect(tinted.quantity).toBe(1);
	});

	it("a plain line of another pick does not answer the colour question", () => {
		tintable.value = true;
		const tinted = add(AUTO);
		cart.setItemTinting(tinted.line_id, "Nos", { job: "J1", hpp_tinta: 100 });
		expect(add(AUTO)).toBeNull();
		cart.resolveTintChoice("new");
		expect(add(PICK_B)).toBeNull();
	});
});

describe("editing the warehouse of a line", () => {
	it("B to A merges into the A line", async () => {
		add(CLICK_A);
		const b = add(PICK_B, 2);
		// EditItemDialog sends warehouse_manual true for a row clicked by hand
		await cart.updateItemDetails(
			b.line_id,
			{ warehouse: "W1", warehouse_manual: true, quantity: 2 },
			"Nos"
		);
		expect(lines()).toEqual([["", "Nos", 3]]);
		expect(cart.subtotal).toBe(3000);
	});

	it("A to B changes that line only, nothing is split", async () => {
		const a = add(CLICK_A, 2);
		await cart.updateItemDetails(a.line_id, { warehouse: "W2", warehouse_manual: true }, "Nos");
		expect(lines()).toEqual([["W2", "Nos", 2]]);
	});

	it("back to the session warehouse clears the pick even without another line", async () => {
		const b = add(PICK_B);
		await cart.updateItemDetails(b.line_id, { warehouse: "W1", warehouse_manual: true }, "Nos");
		expect(cart.invoiceItems[0].warehouse_manual).toBe(false);
	});

	it("A to B merges into the B line and its reason follows", async () => {
		const a = add(CLICK_A);
		add({ ...PICK_B, alasan_cabang_lain: "lama" });
		await cart.updateItemDetails(
			a.line_id,
			{ warehouse: "W2", warehouse_manual: true, alasan_cabang_lain: "Dekat customer" },
			"Nos"
		);
		expect(lines()).toEqual([["W2", "Nos", 2]]);
		expect(cart.invoiceItems[0].alasan_cabang_lain).toBe("Dekat customer");
	});

	it("an edit that keeps warehouse and UOM merges nothing", async () => {
		tintable.value = true;
		const first = add(AUTO);
		cart.setItemTinting(first.line_id, "Nos", { job: "J1", hpp_tinta: 100 });
		add(AUTO);
		const plain = cart.resolveTintChoice("new");
		cart.setItemTinting(first.line_id, "Nos", null);
		await cart.updateItemDetails(plain.line_id, { keterangan: "catatan" }, "Nos");
		expect(cart.invoiceItems).toHaveLength(2);
	});

	it("a UOM change merges only into a line of the same pick", async () => {
		add(CLICK_A);
		const b = add({ ...PICK_B, uom: "Dus", conversion_factor: 10 });
		await cart.updateItemDetails(b.line_id, { uom: "Nos" }, "Dus");
		expect(lines()).toEqual([
			["", "Nos", 1],
			["W2", "Nos", 1],
		]);
	});
});

describe("reason for another branch", () => {
	it("stays on the B line and only a new non-empty reason replaces it", () => {
		add({ ...PICK_B, alasan_cabang_lain: "Dekat customer" });
		add(CLICK_A);
		add(PICK_B);
		const [b, a] = cart.invoiceItems;
		expect(b.alasan_cabang_lain).toBe("Dekat customer");
		expect(a.alasan_cabang_lain).toBeUndefined();
		add({ ...PICK_B, alasan_cabang_lain: "Stok toko pajangan" });
		expect(b.alasan_cabang_lain).toBe("Stok toko pajangan");
		expect(b.quantity).toBe(3);
	});

	it("sends each line with its own warehouse and pick", () => {
		add(CLICK_A);
		add({ ...PICK_B, alasan_cabang_lain: "Dekat customer" });
		const rows = cart.formatItemsForSubmission(cart.invoiceItems);
		expect(
			rows.map((r) => [r.warehouse, r.warehouse_manual, r.qty, r.custom_alasan_cabang_lain])
		).toEqual([
			["W1", 0, 1, undefined],
			["W2", 1, 1, "Dekat customer"],
		]);
	});
});
