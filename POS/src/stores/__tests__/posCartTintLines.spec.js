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
	usePOSShiftStore: () => ({ currentProfile: { selling_price_list: "Normal" } }),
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

const BASE = {
	item_code: "BASE-A",
	item_name: "Base A 2.5L",
	uom: "Nos",
	stock_uom: "Nos",
	rate: 150000,
	price_list_rate: 150000,
	warehouse: "W1",
	brand: "B",
	item_group: "Cat",
};
const PLAIN = {
	item_code: "PUTIH",
	item_name: "Base Putih",
	uom: "Nos",
	stock_uom: "Nos",
	rate: 90000,
	price_list_rate: 90000,
	warehouse: "W1",
};
const PROFILE = { warehouse: "W1" };
let cart;

/** Add a can and tint the line it went to, as the cashier does with "+ Tinta". */
function addTinted(job, hpp, rate, qty = 1, into) {
	const line = into
		? cart.addItem({ ...BASE }, qty, false, PROFILE, { into })
		: cart.addItem({ ...BASE }, qty, false, PROFILE);
	cart.setItemTinting(line.line_id, line.uom, { job, hpp_tinta: hpp });
	cart.updateItemDetails(
		line.line_id,
		{ rate, price_list_rate: 150000, is_rate_manually_edited: 1, original_rate: 150000 },
		line.uom
	);
	return line;
}

/** Let the cart's offer watcher run (it is debounced). */
async function settle() {
	await nextTick();
	await vi.advanceTimersByTimeAsync(500);
}

beforeEach(() => {
	vi.useFakeTimers();
	setActivePinia(createPinia());
	cart = usePOSCartStore();
	cart.posProfile = "POS";
	tintable.value = true;
	call.mockReset().mockResolvedValue([]);
	updateCartSnapshot.mockReset();
});
afterEach(() => {
	cart.$dispose();
	vi.useRealTimers();
});

describe("different colours of one base (scenario 1)", () => {
	it("keeps one line per colour, each with its own job, HPP and price", async () => {
		const cream = cart.addItem({ ...BASE }, 1, false, PROFILE);
		cart.setItemTinting(cream.line_id, "Nos", { job: "J1", hpp_tinta: 12000 });
		cart.updateItemDetails(
			cream.line_id,
			{ rate: 185000, price_list_rate: 150000, is_rate_manually_edited: 1, original_rate: 150000 },
			"Nos"
		);

		// Only a tinted line of the base is in the cart: the cashier is asked
		expect(cart.addItem({ ...BASE }, 1, false, PROFILE)).toBeNull();
		expect(cart.pendingTintChoice).toMatchObject({ qty: 1 });
		const grey = cart.resolveTintChoice("new");
		cart.setItemTinting(grey.line_id, "Nos", { job: "J2", hpp_tinta: 31000 });
		await cart.updateItemDetails(
			grey.line_id,
			{ rate: 210000, price_list_rate: 150000, is_rate_manually_edited: 1, original_rate: 150000 },
			"Nos"
		);

		expect(cart.invoiceItems).toHaveLength(2);
		expect(cart.invoiceItems[0].line_id).not.toBe(cart.invoiceItems[1].line_id);
		const rows = cart.formatItemsForSubmission(cart.invoiceItems);
		expect(
			rows.map((r) => [r.custom_tinting_job, r.custom_hpp_tinta, r.rate, r.qty])
		).toEqual([
			["J1", 12000, 185000, 1],
			["J2", 31000, 210000, 1],
		]);
		// both rows are tinted: neither is marked as a plain can
		expect(rows.some((r) => r.custom_tanpa_tinta)).toBe(false);
	});
});

describe("one job for several cans (scenario 2)", () => {
	it("is one line of qty 3 and a 4th can of the same colour joins it", () => {
		const line = addTinted("J1", 36000, 185000, 3);
		expect(cart.invoiceItems).toHaveLength(1);
		expect(cart.invoiceItems[0].quantity).toBe(3);

		cart.addItem({ ...BASE }, 1, false, PROFILE);
		expect(cart.pendingTintChoice).not.toBeNull();
		const joined = cart.resolveTintChoice(cart.invoiceItems.find((i) => i.tinting).line_id);

		expect(joined.line_id).toBe(line.line_id);
		expect(cart.invoiceItems).toHaveLength(1);
		expect(cart.invoiceItems[0].quantity).toBe(4);
		// the HPP stays the total typed, the price stays as typed
		expect(cart.invoiceItems[0].tinting).toEqual({ job: "J1", hpp_tinta: 36000 });
		const [row] = cart.formatItemsForSubmission(cart.invoiceItems);
		expect([row.qty, row.custom_hpp_tinta, row.rate]).toEqual([4, 36000, 185000]);
	});

	it("the cart total counts the added can at the typed price, not the list price", () => {
		addTinted("J1", 36000, 185000, 3);
		expect(cart.subtotal).toBe(555000);
		cart.addItem({ ...BASE }, 1, false, PROFILE);
		cart.resolveTintChoice(cart.invoiceItems.find((i) => i.tinting).line_id);
		expect(cart.subtotal).toBe(740000);
		expect(cart.grandTotal).toBe(740000);
	});

	it("a plain line without a typed price still totals at the list price", () => {
		tintable.value = false;
		cart.addItem({ ...BASE }, 1, false, PROFILE);
		cart.addItem({ ...BASE }, 2, false, PROFILE);
		expect(cart.invoiceItems[0].quantity).toBe(3);
		expect(cart.subtotal).toBe(450000);
	});

	it("removing the joined line brings the total back to zero", () => {
		const line = addTinted("J1", 36000, 185000, 3);
		cart.addItem({ ...BASE }, 1, false, PROFILE);
		cart.resolveTintChoice(cart.invoiceItems.find((i) => i.tinting).line_id);
		cart.removeItem(line.line_id, line.uom);
		expect(cart.subtotal).toBe(0);
	});

	it("cancelling the question adds nothing", () => {
		addTinted("J1", 12000, 185000);
		cart.addItem({ ...BASE }, 1, false, PROFILE);
		expect(cart.resolveTintChoice(null)).toBeNull();
		expect(cart.pendingTintChoice).toBeNull();
		expect(cart.invoiceItems).toHaveLength(1);
		expect(cart.invoiceItems[0].quantity).toBe(1);
	});
});

describe("plain and tinted can of one base (scenario 3)", () => {
	it("keeps the plain line free of job and HPP, and plain cans never join the tinted line", () => {
		const tinted = addTinted("J3", 15000, 185000);
		cart.addItem({ ...BASE }, 1, false, PROFILE);
		const plain = cart.resolveTintChoice("new");
		expect(plain.tinting).toBeUndefined();

		// another plain can: no question, it joins the plain line
		const again = cart.addItem({ ...BASE }, 1, false, PROFILE);
		expect(again.line_id).toBe(plain.line_id);
		expect(cart.pendingTintChoice).toBeNull();
		expect(plain.quantity).toBe(2);
		expect(tinted.quantity).toBe(1);

		const rows = cart.formatItemsForSubmission(cart.invoiceItems);
		expect(rows.map((r) => [r.qty, r.custom_tinting_job, r.custom_hpp_tinta])).toEqual([
			[1, "J3", 15000],
			[2, undefined, undefined],
		]);
		// the plain row is marked so the server does not take it for a split chunk of J3
		expect(rows.map((r) => r.custom_tanpa_tinta)).toEqual([undefined, 1]);
	});

	it("a base that is not tintable never asks and always merges", () => {
		tintable.value = false;
		const a = cart.addItem({ ...PLAIN }, 1, false, PROFILE);
		const b = cart.addItem({ ...PLAIN }, 1, false, PROFILE);
		expect(b.line_id).toBe(a.line_id);
		expect(cart.invoiceItems).toHaveLength(1);
		expect(cart.invoiceItems[0].quantity).toBe(2);
	});
});

describe("colour corrected (scenario 4)", () => {
	it("a second can re-tinted with another job is a second line", () => {
		addTinted("J4", 12000, 185000, 2);
		cart.addItem({ ...BASE }, 1, false, PROFILE);
		const second = cart.resolveTintChoice("new");
		cart.setItemTinting(second.line_id, "Nos", { job: "J5", hpp_tinta: 14500 });
		expect(cart.invoiceItems.map((l) => [l.quantity, l.tinting.job, l.tinting.hpp_tinta])).toEqual([
			[2, "J4", 12000],
			[1, "J5", 14500],
		]);
	});
});

describe("offers count the item over all its lines (scenario 5)", () => {
	it("the offer snapshot holds the summed qty of the item", async () => {
		addTinted("J1", 12000, 185000);
		cart.addItem({ ...BASE }, 1, false, PROFILE);
		const grey = cart.resolveTintChoice("new");
		cart.setItemTinting(grey.line_id, "Nos", { job: "J2", hpp_tinta: 31000 });
		await settle();
		const last = updateCartSnapshot.mock.calls.at(-1)?.[0];
		expect(last.itemQuantities).toEqual({ "BASE-A": 2 });
		expect(last.itemCodes).toEqual(["BASE-A", "BASE-A"]);
	});

	it("removing one of the lines drops the item back below the threshold", async () => {
		addTinted("J1", 12000, 185000);
		cart.addItem({ ...BASE }, 1, false, PROFILE);
		const grey = cart.resolveTintChoice("new");
		cart.removeItem(grey.line_id);
		await settle();
		expect(updateCartSnapshot.mock.calls.at(-1)[0].itemQuantities).toEqual({ "BASE-A": 1 });
	});
});

describe("line ids and errors (scenario 9)", () => {
	it("removing one of two lines of the same item removes only that line", () => {
		const first = addTinted("J1", 12000, 185000);
		cart.addItem({ ...BASE }, 1, false, PROFILE);
		const second = cart.resolveTintChoice("new");
		cart.removeItem(second.line_id, "Nos");
		expect(cart.invoiceItems.map((l) => l.line_id)).toEqual([first.line_id]);
	});

	it("quantity and rate changes reach only their own line", () => {
		const first = addTinted("J1", 12000, 185000);
		cart.addItem({ ...BASE }, 1, false, PROFILE);
		const second = cart.resolveTintChoice("new");
		cart.updateItemQuantity(second.line_id, 5, "Nos");
		expect([first.quantity, second.quantity]).toEqual([1, 5]);
	});

	it("a tinted line without job or HPP says why, in Indonesian", () => {
		const line = cart.addItem({ ...BASE }, 1, false, PROFILE);
		const result = cart.setItemTinting(line.line_id, "Nos", { job: "", hpp_tinta: 5000 });
		expect(result.ok).toBe(false);
		expect(result.reason).toMatch(/No\. job mesin dan HPP tinta/);
		expect(line.tinting).toBeNull();
	});

	it("an old draft without line ids gets one each and works", () => {
		cart.invoiceItems = [
			{ ...BASE, quantity: 1, tinting: { job: "J1", hpp_tinta: 12000 } },
			{ ...BASE, quantity: 2 },
		];
		cart.ensureLineIds();
		const ids = cart.invoiceItems.map((l) => l.line_id);
		expect(ids[0]).toBeTruthy();
		expect(new Set(ids).size).toBe(2);
		cart.removeItem(ids[1]);
		expect(cart.invoiceItems).toHaveLength(1);
		expect(cart.invoiceItems[0].tinting.job).toBe("J1");
	});
});

describe("a tinted line is not merged by a unit change", () => {
	it("changing the unit of a tinted line never folds it into another line", async () => {
		const tinted = addTinted("J1", 12000, 185000);
		const plain = cart.addItem({ ...BASE, uom: "Liter" }, 1, false, PROFILE);
		expect(cart.invoiceItems).toHaveLength(2);
		const other = cart.invoiceItems.find((l) => l.uom === "Liter");
		expect(other.line_id).toBe(plain.line_id);
		tinted.item_uoms = [{ uom: "Liter", conversion_factor: 1 }];
		await cart.changeItemUOM(tinted.line_id, "Liter", "Nos");
		expect(cart.invoiceItems).toHaveLength(2);
	});
});

describe("the colour question names the line", () => {
	const ask = () => {
		cart.addItem({ ...BASE }, 1, false, PROFILE);
		return cart.pendingTintChoice;
	};
	const state = () => cart.invoiceItems.map((l) => [l.tinting.job, l.quantity]);

	it("offers one, two, then three tinted lines and adds to the chosen one only", () => {
		const first = addTinted("1001", 12000, 185000);
		expect(ask().lines.map((l) => l.line_id)).toEqual([first.line_id]);
		cart.resolveTintChoice(first.line_id);
		expect(state()).toEqual([["1001", 2]]);

		const second = addTinted("1002", 31000, 210000, 1, "new");
		expect(ask().lines).toHaveLength(2);
		cart.resolveTintChoice(first.line_id);
		expect(state()).toEqual([["1001", 3], ["1002", 1]]);

		addTinted("1003", 9000, 200000, 1, "new");
		expect(ask().lines).toHaveLength(3);
		cart.resolveTintChoice(second.line_id);
		expect(state()).toEqual([["1001", 3], ["1002", 2], ["1003", 1]]);
		// each can at the price typed on its own line
		expect(cart.subtotal).toBe(3 * 185000 + 2 * 210000 + 200000);
		expect(cart.grandTotal).toBe(cart.subtotal);
	});

	it("cancel adds nothing", () => {
		addTinted("1001", 12000, 185000);
		addTinted("1002", 31000, 210000, 1, "new");
		ask();
		cart.resolveTintChoice(null);
		expect(state()).toEqual([["1001", 1], ["1002", 1]]);
		expect(cart.subtotal).toBe(395000);
	});

	it("adds nothing when the chosen line is gone", () => {
		const first = addTinted("1001", 12000, 185000);
		addTinted("1002", 31000, 210000, 1, "new");
		ask();
		cart.removeItem(first.line_id, "Nos");
		expect(cart.resolveTintChoice(first.line_id)).toBeNull();
		expect(state()).toEqual([["1002", 1]]);
	});
});

describe("variant rows in the cart", () => {
	const variant = (item_code) => ({ ...BASE, item_code, item_name: item_code, variant_of: "BASE-TPL" });
	beforeEach(() => {
		setActivePinia(createPinia());
		cart = usePOSCartStore();
		tintable.value = false;
	});
	afterEach(() => (tintable.value = true));

	it("two variants of one template are two lines, the same variant again adds quantity", () => {
		cart.addItem(variant("BASE-TPL-25"), 1, false, PROFILE);
		cart.addItem(variant("BASE-TPL-5"), 1, false, PROFILE);
		cart.addItem(variant("BASE-TPL-25"), 1, false, PROFILE);
		expect(cart.invoiceItems.map((i) => [i.item_code, i.quantity])).toEqual([
			["BASE-TPL-25", 2],
			["BASE-TPL-5", 1],
		]);
	});

	it("a tinted base that is a variant still asks which colour", () => {
		tintable.value = true;
		const line = cart.addItem(variant("BASE-TPL-25"), 1, false, PROFILE);
		cart.setItemTinting(line.line_id, line.uom, { job: "J1", hpp_tinta: 100 });
		expect(cart.addItem(variant("BASE-TPL-25"), 1, false, PROFILE)).toBeNull();
		expect(cart.pendingTintChoice.item.item_code).toBe("BASE-TPL-25");
	});
});
