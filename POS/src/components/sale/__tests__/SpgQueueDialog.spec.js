// @vitest-environment jsdom
import { flushPromises, mount } from "@vue/test-utils";
import { beforeEach, describe, expect, it, vi } from "vitest";

const call = vi.fn();
vi.mock("@/utils/apiWrapper", () => ({ call: (...args) => call(...args) }));
vi.mock("@/utils/currency", () => ({
	DEFAULT_CURRENCY: "IDR",
	formatCurrency: (value) => `Rp ${Number(value || 0).toLocaleString("id-ID")}`,
}));
vi.mock("@/composables/useToast", () => ({
	useToast: () => ({ showError: vi.fn(), showSuccess: vi.fn() }),
}));
vi.mock("@/composables/useConfirm", () => ({ confirmAction: vi.fn(async () => true) }));
vi.mock("frappe-ui", () => ({
	Dialog: { template: "<div><slot name='body-content' /></div>" },
	FeatherIcon: { template: "<i />" },
	Button: {
		template: '<button @click="$emit(\'click\')"><slot /></button>',
		emits: ["click"],
	},
}));
globalThis.__ = (s, args = []) => String(s).replace(/\{(\d+)\}/g, (_, i) => args[i]);

import SpgQueueDialog from "@/components/sale/SpgQueueDialog.vue";

const order = (name, extra = {}) => ({
	name,
	spg_name: "Rina",
	customer: "CUST-1",
	customer_name: "Toko Maju",
	total_qty: 3,
	grand_total: 150000,
	creation: "2026-12-14 09:05:00",
	dikirim: 0,
	...extra,
});

async function mountDialog() {
	call.mockImplementation(async (method) => {
		if (method === "nextend.pos_order.get_queue_orders")
			return {
				orders: [
					order("SPO-000001-1"),
					order("SPO-000002-1", {
						customer_name: "Bu Sari",
						spg_name: "Dewi",
						dikirim: 1,
					}),
				],
			};
		if (method === "nextend.pos_order.get_order")
			return { items: [{ name: "r1", item_code: "A", item_name: "Cat A", qty: 1, uom: "Nos", rate: 1000, amount: 1000, warehouse: "W" }] };
		return null;
	});
	const w = mount(SpgQueueDialog, {
		props: { modelValue: false, shiftName: "SHIFT-1" },
		global: { mocks: { __: globalThis.__ } },
	});
	await w.setProps({ modelValue: true });
	await flushPromises();
	return w;
}
const cards = (w) => w.findAll("[data-test='queue-card']");

describe("SpgQueueDialog (Ambil Pesanan SPG)", () => {
	beforeEach(() => call.mockReset());

	it("shows the scan hint and the order cards in the agreed copy", async () => {
		const w = await mountDialog();
		expect(w.find("[data-test='queue-hint']").text()).toContain(
			"Pelanggan bawa struk? Scan QR-nya saja"
		);
		expect(cards(w)).toHaveLength(2);
		expect(cards(w)[0].text()).toContain("Toko Maju");
		expect(cards(w)[0].text()).toContain("SPG Rina · 3 barang");
		expect(cards(w)[0].text()).toContain("SPO-000001-1 · dibuat 09.05");
		expect(cards(w)[1].text()).toContain("Dikirim");
	});

	it("filters by customer, SPG name and order number", async () => {
		const w = await mountDialog();
		const search = w.find("[data-test='queue-search']");

		await search.setValue("sari");
		expect(cards(w)).toHaveLength(1);
		expect(cards(w)[0].text()).toContain("Bu Sari");

		await search.setValue("rina");
		expect(cards(w).map((c) => c.text())[0]).toContain("Toko Maju");
		expect(cards(w)).toHaveLength(1);

		await search.setValue("000002");
		expect(cards(w)).toHaveLength(1);
		expect(cards(w)[0].text()).toContain("Bu Sari");

		await search.setValue("tidak ada");
		expect(cards(w)).toHaveLength(0);
		expect(w.text()).toContain("Tidak ada pesanan yang cocok");
	});

	it("keeps Batal inside Detail and Proses on the card", async () => {
		const w = await mountDialog();
		const first = cards(w)[0];
		expect(first.find("[data-test='queue-batal']").exists()).toBe(false);

		const detail = first.findAll("button").find((b) => b.text() === "Detail");
		await detail.trigger("click");
		await flushPromises();
		expect(first.find("[data-test='queue-batal']").exists()).toBe(true);
		expect(first.text()).toContain("Cat A");

		await first.find("[data-test='queue-proses']").trigger("click");
		expect(w.emitted("load-order")[0]).toEqual(["SPO-000001-1"]);
	});
});

describe("SpgQueueDialog: QR scanned into the search box", () => {
	beforeEach(() => call.mockReset());

	it("loads the order after the scan, also one that is not in this cashier's list", async () => {
		const w = await mountDialog();
		const search = w.find("[data-test='queue-search']");
		await search.setValue("SPG-261229-0001");
		await new Promise((done) => setTimeout(done, 300));
		expect(w.emitted("load-order")).toEqual([["SPG-261229-0001"]]);
		expect(search.element.value).toBe("");
	});

	it("loads once when the scanner sends Enter", async () => {
		const w = await mountDialog();
		const search = w.find("[data-test='queue-search']");
		await search.setValue("SPG-261229-0001");
		await search.trigger("keydown", { key: "Enter" });
		await new Promise((done) => setTimeout(done, 300));
		expect(w.emitted("load-order")).toHaveLength(1);
	});

	it("only filters on names and incomplete codes", async () => {
		const w = await mountDialog();
		const search = w.find("[data-test='queue-search']");
		await search.setValue("sari");
		await search.trigger("keydown", { key: "Enter" });
		await search.setValue("SPG-261229-00");
		await new Promise((done) => setTimeout(done, 300));
		expect(w.emitted("load-order")).toBeUndefined();
	});
});
