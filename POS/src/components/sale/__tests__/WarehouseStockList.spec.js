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

	it("covers the quantity from the picked branch and the store together", async () => {
		const wrapper = await open([row("LONTAR", "native", 1), row("UTAMA", "outside", 2)], {
			qty: 3,
			modelValue: "UTAMA",
			manual: true,
		});
		expect(wrapper.text()).toContain("Diambil dari: UTAMA 2 Dus + LONTAR 1 Dus");
		expect(wrapper.text()).not.toContain("Stok kurang");
	});

	it("asks a reason for another branch while this branch has enough", async () => {
		const wrapper = await open(
			[row("LONTAR", "native", 3), row("LONTAR CV", "branch", 2), row("UTAMA", "outside", 9)],
			{ qty: 5, modelValue: "LONTAR" }
		);
		expect(wrapper.find('[data-test="cabang-lain"]').exists()).toBe(false);
		expect(wrapper.emitted("needs-reason").at(-1)).toEqual([false]);

		await button(wrapper, "UTAMA").trigger("click");
		await wrapper.setProps({ modelValue: "UTAMA" });
		expect(wrapper.text()).toContain("Stok cabang ini masih cukup (5 Dus)");
		expect(wrapper.emitted("needs-reason").at(-1)).toEqual([true]);

		await wrapper.find('[data-test="alasan-cabang-lain"]').setValue("Dekat customer");
		expect(wrapper.emitted("update:reason").at(-1)).toEqual(["Dekat customer"]);
		await wrapper.setProps({ reason: "Dekat customer" });
		expect(wrapper.emitted("needs-reason").at(-1)).toEqual([false]);

		// Six no longer fit in this branch: free to take, no reason
		await wrapper.setProps({ qty: 6, reason: "" });
		expect(wrapper.find('[data-test="cabang-lain"]').exists()).toBe(false);
		expect(wrapper.emitted("needs-reason").at(-1)).toEqual([false]);
	});

	it("asks nothing for a Sales Order: its warehouse is chosen on delivery", async () => {
		const wrapper = await open([row("LONTAR", "native", 9), row("UTAMA", "outside", 9)], {
			qty: 5,
			modelValue: "UTAMA",
			manual: true,
			orderMode: true,
		});
		expect(wrapper.find('[data-test="cabang-lain"]').exists()).toBe(false);
		expect(wrapper.text()).toContain("gudang ditentukan saat barang dikirim");
		expect(wrapper.emitted("needs-reason").at(-1)).toEqual([false]);
	});

	it("tells whether another branch needs approval when whole units leave this branch short", async () => {
		const rows = (whole) => [
			row("LONTAR", "native", 1.5, whole),
			row("LONTAR CV", "branch", 2.5, whole),
			row("UTAMA", "outside", 5, whole),
		];
		const whole = await open(rows(1), { qty: 4, modelValue: "LONTAR" });
		expect(whole.text()).toContain("Stok kurang 1 Dus dari jumlah 4 yang diminta.");
		expect(whole.find('[data-test="outside-hint"]').text()).toContain("Branch stock is short");

		const split = await open(rows(0), { qty: 4, modelValue: "LONTAR" });
		expect(split.text()).not.toContain("Stok kurang");
		expect(split.find('[data-test="outside-hint"]').text()).toContain("persetujuan Kepala Toko");
		expect(button(split, "UTAMA").attributes("disabled")).toBeUndefined();
	});
});
