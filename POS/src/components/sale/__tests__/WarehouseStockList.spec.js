// @vitest-environment jsdom
import { flushPromises, mount } from "@vue/test-utils";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { call } = vi.hoisted(() => ({ call: vi.fn() }));
vi.mock("@/utils/apiWrapper", () => ({ call }));
vi.mock("frappe-ui", () => ({ call: vi.fn() }));
vi.mock("@/stores/posSettings", () => ({
	usePOSSettingsStore: () => ({ storeStockFirst: true }),
}));
globalThis.__ = (text, args = []) => text.replace(/\{(\d)\}/g, (_, i) => args[i]);

import WarehouseStockList from "@/components/sale/WarehouseStockList.vue";

const row = (warehouse, tier, stock_qty, whole_uom = 0) => ({
	warehouse,
	warehouse_name: warehouse,
	tier,
	stock_qty,
	whole_uom,
	is_native_company: true,
});

async function open(rows, props) {
	call.mockResolvedValue(rows);
	const wrapper = mount(WarehouseStockList, {
		props: { itemCode: "A", uom: "Dus", posProfile: "Kasir", ...props },
		global: { mocks: { __: globalThis.__ } },
	});
	await flushPromises();
	return wrapper;
}

const button = (wrapper, name) => wrapper.findAll("button").find((b) => b.text().includes(name));

describe("WarehouseStockList", () => {
	beforeEach(() => {
		call.mockReset();
	});

	it("covers the quantity from the store and the picked branch together", async () => {
		const wrapper = await open([row("LONTAR", "native", 1), row("UTAMA", "outside", 2)], {
			qty: 3,
			modelValue: "UTAMA",
			manual: true,
		});
		expect(wrapper.text()).toContain("Diambil dari: LONTAR 1 Dus + UTAMA 2 Dus");
		expect(wrapper.text()).not.toContain("Stok kurang");
	});

	it("opens the other branches when whole units leave this branch short", async () => {
		const rows = (whole) => [
			row("LONTAR", "native", 1.5, whole),
			row("LONTAR CV", "branch", 2.5, whole),
			row("UTAMA", "outside", 5, whole),
		];
		const whole = await open(rows(1), { qty: 4, modelValue: "LONTAR" });
		expect(whole.text()).toContain("Stok kurang 1 Dus dari jumlah 4 yang diminta.");
		expect(button(whole, "UTAMA").attributes("disabled")).toBeUndefined();

		const split = await open(rows(0), { qty: 4, modelValue: "LONTAR" });
		expect(split.text()).not.toContain("Stok kurang");
		expect(button(split, "UTAMA").attributes("disabled")).toBeDefined();
	});
});
