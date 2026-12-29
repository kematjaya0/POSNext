// Goods from another branch of the territory. Uses the REAL stock store, fed with the payload
// of pos_next.api.items._apply_session_stock: a mocked store once hid that the server left
// out the stock per warehouse.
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
vi.mock("@/utils/offline/workerClient", () => ({ offlineWorker: { updateStockQuantities: vi.fn() } }));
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
import { useStockStore } from "@/stores/stock";
import { __shift as shift } from "@/stores/posShift";

const DKB = "DKB - PT";
const UTAMA = "UTAMA - PT";
const LONTAR = "LONTAR - PT";
const CODE = "AVIAN-5KG";

let cart;
let stock;

const payload = (branch, outside = {}) => ({
	item_code: CODE,
	item_name: "Avian Tembok 5 kg",
	uom: "Pcs",
	stock_uom: "Pcs",
	rate: 100000,
	price_list_rate: 100000,
	is_stock_item: 1,
	warehouse: DKB,
	actual_qty: branch,
	stock_by_warehouse: { [DKB]: branch },
	stock_by_company: { PT: branch },
	outside_qty: Object.values(outside).reduce((sum, n) => sum + n, 0),
	outside_by_warehouse: outside,
});
const load = (branch, outside) => stock.init([payload(branch, outside)]);
const add = (qty, warehouse = null, over = {}) =>
	cart.addItem(
		{
			...payload(0),
			...over,
			...(warehouse ? { warehouse, warehouse_manual: true } : {}),
		},
		qty
	);
const warning = () => showWarning.mock.calls.at(-1)?.[0];

beforeEach(() => {
	setActivePinia(createPinia());
	call.mockReset().mockResolvedValue([]);
	showWarning.mockReset();
	shift.isSpgMode = true;
	shift.isKepalaToko = false;
	stock = useStockStore();
	stock.scope = { native: DKB, company: "PT", companyByWarehouse: { [DKB]: { company: "PT", abbr: "PT" } } };
	cart = usePOSCartStore();
});
afterEach(() => cart.$dispose());

describe("SPG of DKB", () => {
	it("T1: takes an item DKB does not have from UTAMA", () => {
		load(0, { [UTAMA]: 50 });
		add(2, UTAMA);
		expect(cart.invoiceItems[0]).toMatchObject({ quantity: 2, warehouse: UTAMA });
		expect(cart.shortReason).toBe("");
		expect(showWarning).not.toHaveBeenCalled();
	});

	it("T3: names the warehouse to pick when none is picked", () => {
		load(0, { [UTAMA]: 50 });
		expect(add(1)).toBe(false);
		expect(warning()).toBe(
			`Stok Avian Tembok 5 kg di cabang ini 0 Pcs, diminta 1. Pilih gudang ${UTAMA} (stok 50).`
		);
	});

	it("T4: sells from its own branch without a pick", () => {
		load(10, { [UTAMA]: 50 });
		add(3);
		expect(cart.invoiceItems[0].quantity).toBe(3);
		expect(cart.shortReason).toBe("");
		expect(showWarning).not.toHaveBeenCalled();
	});

	it("T5: what the picked warehouse lacks comes from the branch, no further", () => {
		load(1, { [UTAMA]: 5 });
		add(6, UTAMA);
		expect(cart.invoiceItems[0].quantity).toBe(6);
		expect(cart.shortReason).toBe("");
		cart.updateItemQuantity(CODE, 7);
		expect(cart.invoiceItems[0].quantity).toBe(6);
		expect(warning()).toContain("minta Kepala Toko membuat Sales Order");
	});

	it("T6: asks for a Sales Order when the territory has none", () => {
		load(0);
		expect(add(1)).toBe(false);
		expect(warning()).toContain("hanya 0 Pcs, diminta 1");
		expect(warning()).toContain("minta Kepala Toko membuat Sales Order");
	});

	it("T7: asks for a Sales Order with the stock of the whole territory", () => {
		load(1, { [UTAMA]: 2, [LONTAR]: 1 });
		expect(add(10)).toBe(false);
		expect(warning()).toContain("hanya 4 Pcs, diminta 10");
		expect(warning()).toContain("minta Kepala Toko membuat Sales Order");
	});

	it("T8: names every warehouse needed, and takes one line from each", () => {
		load(0, { [LONTAR]: 2, [UTAMA]: 3 });
		expect(add(5)).toBe(false);
		expect(warning()).toBe(
			"Stok Avian Tembok 5 kg di cabang ini 0 Pcs, diminta 5. Ambil dari beberapa gudang, " +
				`satu baris per gudang: ${UTAMA} (stok 3), ${LONTAR} (stok 2).`
		);
		add(3, UTAMA);
		add(2, LONTAR);
		expect(cart.invoiceItems.map((row) => [row.warehouse, row.quantity]).sort()).toEqual([
			[LONTAR, 2],
			[UTAMA, 3],
		]);
		expect(cart.shortReason).toBe("");
	});

	it("T9: a second line without a pick does not ride on the first one's pick", () => {
		load(0, { [UTAMA]: 50 });
		add(1, UTAMA);
		expect(add(1)).toBe(false);
		expect(warning()).toContain(`Pilih gudang ${UTAMA}`);
		expect(cart.invoiceItems).toHaveLength(1);
	});

	it("T10: counts a Dus of 12 in pieces", () => {
		load(0, { [UTAMA]: 24 });
		const dus = { uom: "Dus", conversion_factor: 12 };
		expect(add(3, UTAMA, dus)).toBe(false);
		add(2, UTAMA, dus);
		expect(cart.invoiceItems[0].quantity).toBe(2);
		expect(cart.shortReason).toBe("");
	});

	it("T11: follows the stock while the cart is open", () => {
		load(0, { [UTAMA]: 5 });
		add(4, UTAMA);
		stock.update([payload(0, { [UTAMA]: 1 })]);
		expect(cart.shortReason).toContain("hanya 1 Pcs, diminta 4");
		stock.update([payload(0, { [UTAMA]: 6 })]);
		expect(cart.shortReason).toBe("");
	});
});

describe("other roles", () => {
	it("T2: the cashier can take payment for goods picked at UTAMA", () => {
		shift.isSpgMode = false;
		load(0, { [UTAMA]: 50 });
		add(2, UTAMA);
		expect(cart.shortReason).toBe("");
	});

	it("T12: the Kepala Toko may order what no warehouse has", () => {
		shift.isKepalaToko = true;
		load(0);
		add(7);
		expect(cart.invoiceItems[0].quantity).toBe(7);
		expect(cart.shortReason).toBe("");
	});
});
