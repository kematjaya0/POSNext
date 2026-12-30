// @vitest-environment jsdom
import { mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { nextTick, ref } from "vue";

const api = vi.hoisted(() => ({ call: null }));
vi.mock("frappe-ui", () => ({
	createResource: () => ({ data: null, loading: false, fetch: vi.fn(), reload: vi.fn(), submit: vi.fn() }),
	call: (...args) => api.call(...args),
	Dialog: { template: "<div><slot name='body-content' /></div>" },
	Button: { template: "<button><slot /></button>" },
	FeatherIcon: { template: "<i />" },
}));
vi.mock("@/utils/offline/workerClient", () => ({
	offlineWorker: new Proxy({}, { get: () => vi.fn(async () => null) }),
}));
vi.mock("@/composables/useToast", () => ({
	useToast: () => ({ showWarning: vi.fn(), showInfo: vi.fn(), showError: vi.fn(), showSuccess: vi.fn() }),
}));
vi.hoisted(() => {
	globalThis.__ = (s, args = []) => String(s).replace(/\{(\d+)\}/g, (_, i) => args[i]);
});

import InvoiceCart from "@/components/sale/InvoiceCart.vue";
import { usePOSCartStore } from "@/stores/posCart";
import { useStockStore } from "@/stores/stock";
import { shiftState } from "@/composables/useShift";
import { groupPosOrderRows } from "@/utils/posOrderLines";

const PT = "MAJU PT";
const CV = "BUANA CV";
const TOKO = "Toko - MJP";
const GUDANG = "Gudang - BISC";
const WAREHOUSES = {
	[TOKO]: { company: PT, abbr: "MJP", is_pkp: 1 },
	[GUDANG]: { company: CV, abbr: "BISC", is_pkp: 0 },
};
const stock = ref({});
let cart;
let stockStore;

const row = (extra = {}) => ({
	item_code: "A",
	item_name: "Cat A",
	quantity: 1,
	rate: 10000,
	price_list_rate: 10000,
	uom: "Nos",
	stock_uom: "Nos",
	conversion_factor: 1,
	warehouse: TOKO,
	amount: 10000,
	...extra,
});

function setup({ warehouses = WAREHOUSES, native = TOKO, stocks = {}, rows = [row()] } = {}) {
	stockStore.scope = { native, company: PT, companyByWarehouse: warehouses };
	stock.value = stocks;
	cart.invoiceItems = rows;
	return mount(InvoiceCart, {
		props: { items: cart.invoiceItems, currency: "IDR" },
		global: { mocks: { __: globalThis.__ }, stubs: { EditItemDialog: true, Teleport: true } },
	});
}

const byName = (w) => w.findAll(".cart-item-name [data-test='ppn-badge']").map((b) => b.text());
const inPanel = (w) => w.findAll("[data-test='ppn-part'] [data-test='ppn-badge']").map((b) => b.text());

describe("InvoiceCart - label PPN / NON PPN", () => {
	beforeEach(() => {
		setActivePinia(createPinia());
		api.call = vi.fn(async () => ({}));
		cart = usePOSCartStore();
		stockStore = useStockStore();
		stockStore.getStockByWarehouse = (code) => stock.value[code] || {};
	});

	it("one PT warehouse: PPN beside the name, with its title", () => {
		const w = setup({ stocks: { A: { [TOKO]: 10 } } });
		expect(byName(w)).toEqual(["PPN"]);
		expect(w.find("[data-test='ppn-badge']").attributes("title")).toBe("Masuk Nota PPN");
		expect(inPanel(w)).toEqual([]);
	});

	it("one CV warehouse: NON PPN in the panel line", () => {
		const w = setup({ stocks: { A: { [GUDANG]: 10 } } });
		expect(inPanel(w)).toEqual(["NON PPN"]);
		expect(byName(w)).toEqual([]);
	});

	it("a split row: one badge per warehouse line, none by the name, never MIX", () => {
		const w = setup({ stocks: { A: { [TOKO]: 2, [GUDANG]: 9 } }, rows: [row({ quantity: 5 })] });
		expect(inPanel(w)).toEqual(["PPN", "NON PPN"]);
		expect(byName(w)).toEqual([]);
		expect(w.text()).not.toContain("MIX");
	});

	it("follows a quantity change that starts a split", async () => {
		const w = setup({ stocks: { A: { [TOKO]: 2, [GUDANG]: 9 } } });
		expect(byName(w)).toEqual(["PPN"]);
		cart.invoiceItems[0].quantity = 5;
		await nextTick();
		expect(inPanel(w)).toEqual(["PPN", "NON PPN"]);
		expect(byName(w)).toEqual([]);
	});

	it("single-warehouse branch without split rows: the warehouse's company", () => {
		const w = setup({ warehouses: { [GUDANG]: WAREHOUSES[GUDANG] }, native: GUDANG, rows: [row({ warehouse: undefined })] });
		expect(cart.saleSplit.rows.size).toBe(0);
		expect(byName(w)).toEqual(["NON PPN"]);
	});

	it("order shortfall on a company without a warehouse: no badge on that line", async () => {
		stockStore.getOrderCompany = () => "LAIN CV";
		// Only the Kepala Toko's cart is a Sales Order
		shiftState.value.kepalaToko = true;
		const w = setup({ stocks: { A: { [TOKO]: 2 } }, rows: [row({ quantity: 5, is_stock_item: 1, actual_qty: 2 })] });
		await nextTick();
		const parts = w.findAll("[data-test='ppn-part']");
		expect(parts).toHaveLength(2);
		expect(inPanel(w)).toEqual(["PPN"]);
		expect(parts[1].find("[data-test='ppn-badge']").exists()).toBe(false);
		shiftState.value.kepalaToko = false;
	});

	it("unknown company: no badge", () => {
		const w = setup({
			warehouses: { [TOKO]: { company: PT, abbr: "MJP" } },
			stocks: { A: { [TOKO]: 10 } },
		});
		expect(w.find("[data-test='ppn-badge']").exists()).toBe(false);
	});

	it("outside warehouse: no badge until the server names its company", async () => {
		api.call = vi.fn(async (method) => {
			if (method.endsWith("preview_allocation"))
				return [[{ warehouse: "Jauh - BISC", qty: 1, company: CV, abbr: "BISC" }]];
			// Setting the profile reloads the session scope
			if (method.endsWith("get_session_warehouses"))
				return { native: TOKO, company: PT, branch: [TOKO, GUDANG], company_by_warehouse: WAREHOUSES };
			return {};
		});
		const w = setup({
			stocks: { A: { "Jauh - BISC": 5 } },
			rows: [row({ warehouse: "Jauh - BISC", warehouse_manual: true })],
		});
		expect(w.findAll("[data-test='ppn-part']")).toHaveLength(1);
		expect(w.find("[data-test='ppn-badge']").exists()).toBe(false);

		cart.posProfile = "UJI";
		await vi.waitFor(() => expect(inPanel(w)).toEqual(["NON PPN"]));
	});
});

describe("InvoiceCart - gudang luar cabang tanpa jawaban server", () => {
	beforeEach(() => {
		setActivePinia(createPinia());
		api.call = vi.fn(async () => ({}));
		cart = usePOSCartStore();
		stockStore = useStockStore();
		stockStore.getStockByWarehouse = (code) => stock.value[code] || {};
	});

	it("shows the badge when the SPG order named the company", () => {
		const chunks = [{ warehouse: "Jauh - BISC", qty: 1, company: CV, abbr: "BISC" }];
		const w = setup({
			rows: [row({ warehouse: "Jauh - BISC", pos_order_row: true, pos_order_chunks: chunks })],
		});
		expect(w.find("[data-test='ppn-badge']").text()).toBe("NON PPN");
	});
});

describe("InvoiceCart - pesanan yang barisnya hanya membawa company", () => {
	beforeEach(() => {
		setActivePinia(createPinia());
		api.call = vi.fn(async () => ({}));
		cart = usePOSCartStore();
		stockStore = useStockStore();
		stockStore.getStockByWarehouse = (code) => stock.value[code] || {};
	});

	it("NON PPN dengan singkatan CV", () => {
		const [line] = groupPosOrderRows([
			{ item_code: "A", qty: 1, uom: "Sak", warehouse: "Jauh - BISC", company: CV },
		]);
		const w = setup({
			rows: [
				row({
					uom: "Sak",
					stock_uom: "Sak",
					warehouse: "Jauh - BISC",
					pos_order_row: true,
					pos_order_chunks: line.chunks,
				}),
			],
		});
		expect(inPanel(w)).toEqual(["NON PPN"]);
		const part = w.find("[data-test='ppn-part']").text().replace(/\s+/g, " ");
		expect(part).toMatch(/Jauh.*BISC/);
		expect(part).not.toContain("Jauh - BISC");
	});
});

describe("InvoiceCart - stok kurang", () => {
	beforeEach(() => {
		setActivePinia(createPinia());
		api.call = vi.fn(async () => ({}));
		cart = usePOSCartStore();
		stockStore = useStockStore();
		stockStore.getStockByWarehouse = (code) => stock.value[code] || {};
	});
	const buy = (quantity, stocks) =>
		setup({ stocks: { A: stocks }, rows: [row({ quantity, amount: 10000 * quantity })] });
	const lines = (w, name) => w.findAll(`[data-test='${name}']`).map((p) => p.text().replace(/\s+/g, " "));

	it("does not show the empty store as a source", () => {
		const w = buy(5, { [TOKO]: 0, [GUDANG]: 3 });
		expect(w.text()).toContain("Diambil dari 1 gudang");
		expect(lines(w, "ppn-part")).toHaveLength(1);
		expect(lines(w, "ppn-part")[0]).toMatch(/^Gudang.*3 Nos/);
		expect(lines(w, "short-part")).toHaveLength(1);
		expect(lines(w, "short-part")[0]).toMatch(/^Stok kurang.*2 Nos/);
		expect(lines(w, "short-part")[0]).not.toContain("TOKO");
	});

	it("splits the store's line into what it has and what is missing", () => {
		const w = buy(8, { [TOKO]: 1, [GUDANG]: 3 });
		expect(w.text()).toContain("Diambil dari 2 gudang");
		expect(lines(w, "ppn-part").map((t) => t.match(/\d+ Nos/)[0])).toEqual(["1 Nos", "3 Nos"]);
		expect(lines(w, "short-part")[0]).toContain("4 Nos");
	});

	it("says so when no warehouse has any", () => {
		const w = buy(2, { [TOKO]: 0, [GUDANG]: 0 });
		expect(w.text()).toContain("Stok belum ada di gudang");
		expect(w.text()).not.toContain("Diambil dari");
		expect(lines(w, "short-part")[0]).toContain("2 Nos");
	});

	it("shows no shortage when the stock is enough", () => {
		expect(lines(buy(5, { [TOKO]: 2, [GUDANG]: 3 }), "short-part")).toEqual([]);
		expect(lines(buy(1, { [TOKO]: 2, [GUDANG]: 3 }), "short-part")).toEqual([]);
	});
});
