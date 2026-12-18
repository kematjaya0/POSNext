// @vitest-environment jsdom
import { mount } from "@vue/test-utils";
import { describe, expect, it } from "vitest";
import PaymentStepBar from "@/components/sale/PaymentStepBar.vue";
import { buildSteps } from "@/utils/paymentSteps";

globalThis.__ = (s, args = []) => String(s).replace(/\{(\d+)\}/g, (_, i) => args[i]);

const base = {
	isSalesOrder: false,
	poNo: "",
	showSales: true,
	salesOk: true,
	salesCount: 1,
	showDelivery: true,
	deliveryOn: true,
	deliveryOk: false,
	showFaktur: true,
	fakturOn: true,
	fakturOk: true,
	walkIn: false,
	discount: 0,
	hasCoupon: false,
	bayar: { ok: false, summary: "Kurang Rp2.000.000" },
};

const mountBar = (steps, active = "bayar") =>
	mount(PaymentStepBar, { props: { steps, active }, global: { mocks: { __: globalThis.__ } } });

describe("PaymentStepBar", () => {
	it("shows the six steps in order, each as an arrow-shaped tab", () => {
		const w = mountBar(buildSteps(base));
		const tabs = w.findAll("[role='tab']");
		expect(tabs.map((t) => t.attributes("data-step"))).toEqual([
			"transaksi",
			"sales",
			"pengiriman",
			"faktur",
			"diskon",
			"bayar",
		]);
		expect(tabs[0].classes()).toContain("pay-step--first");
		expect(tabs[5].classes()).toContain("pay-step--last");
		expect(w.findAll("li")).toHaveLength(6);
	});

	it("says what is missing in red and what is done in green", () => {
		const w = mountBar(buildSteps(base));
		const delivery = w.find("[data-step='pengiriman']");
		expect(delivery.attributes("data-state")).toBe("need");
		expect(delivery.text()).toContain("Belum: Isi alamat pengiriman");
		const sales = w.find("[data-step='sales']");
		expect(sales.attributes("data-state")).toBe("done");
		expect(sales.text()).toContain("1 sales");
		expect(sales.find("svg").exists()).toBe(true);
		expect(w.find("[data-step='diskon']").text()).toContain("Opsional");
		expect(w.find("[data-step='bayar']").text()).toContain("Kurang Rp2.000.000");
	});

	it("marks the active step and reports a click", async () => {
		const w = mountBar(buildSteps(base), "pengiriman");
		expect(w.find("[aria-selected='true']").attributes("data-step")).toBe("pengiriman");
		await w.find("[data-step='faktur']").trigger("click");
		expect(w.emitted("go")[0]).toEqual(["faktur"]);
	});

	it("a walk-in sale has no Faktur pajak and no Diskon & kupon step", () => {
		const w = mountBar(buildSteps({ ...base, walkIn: true, showFaktur: false, showSales: false, showDelivery: false }));
		expect(w.findAll("[role='tab']").map((t) => t.attributes("data-step"))).toEqual(["transaksi", "bayar"]);
	});
});
