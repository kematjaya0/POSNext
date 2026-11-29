// @vitest-environment jsdom
import { mount } from "@vue/test-utils";
import { describe, expect, it } from "vitest";

globalThis.__ = (s, args = []) => String(s).replace(/\{(\d+)\}/g, (_, i) => args[i]);

import DpSplitInput from "@/components/sale/DpSplitInput.vue";

const GROUPS = [
	{ company: "MAJU JAYA PT", abbr: "MJP", is_pkp: 1, sisa: 1_665_000 },
	{ company: "BUANA INDAH SENTOSA, CV", abbr: "BISC", is_pkp: 0, sisa: 500_000 },
];

// The parent owns the split through v-model, as PaymentDialog does.
function open(props = {}) {
	const Host = {
		components: { DpSplitInput },
		data: () => ({ split: {}, total: 1_000_000, ...props }),
		template: `<DpSplitInput v-model="split" :groups="groups" :total="total" :format="(n) => 'Rp ' + n" />`,
		computed: { groups: () => GROUPS },
	};
	return mount(Host, { global: { mocks: { __: globalThis.__ } } });
}

const input = (wrapper, abbr) => wrapper.find(`[data-test="dp-input-${abbr}"]`);

describe("DpSplitInput", () => {
	it("starts from the 50:50 proposal", async () => {
		const wrapper = open();
		await wrapper.vm.$nextTick();
		expect(input(wrapper, "MJP").element.value).toBe("500000");
		expect(input(wrapper, "BISC").element.value).toBe("500000");
		expect(wrapper.find('[data-test="dp-total-error"]').exists()).toBe(false);
	});

	it("says how much is left to split when the cashier changes one input", async () => {
		const wrapper = open();
		await wrapper.vm.$nextTick();
		await input(wrapper, "BISC").setValue("300000");
		expect(wrapper.vm.split).toEqual({
			"MAJU JAYA PT": 500_000,
			"BUANA INDAH SENTOSA, CV": 300_000,
		});
		expect(wrapper.find('[data-test="dp-total-error"]').text()).toContain("DP belum terbagi Rp 200000");
		await input(wrapper, "MJP").setValue("700000");
		expect(wrapper.find('[data-test="dp-total-error"]').exists()).toBe(false);
	});

	it("names the order a share does not fit", async () => {
		const wrapper = open();
		await wrapper.vm.$nextTick();
		await input(wrapper, "BISC").setValue("600000");
		expect(wrapper.find('[data-test="dp-row-error"]').text()).toContain(
			"melebihi sisa tagihan SO BISC Rp 500000"
		);
	});

	it("goes back to the proposal when the total changes or on request", async () => {
		const wrapper = open();
		await wrapper.vm.$nextTick();
		await input(wrapper, "BISC").setValue("0");
		wrapper.vm.total = 1_400_000;
		await wrapper.vm.$nextTick();
		// Half of 1.400.000 does not fit the CV order: the rest goes to the PT
		expect(wrapper.vm.split).toEqual({
			"MAJU JAYA PT": 900_000,
			"BUANA INDAH SENTOSA, CV": 500_000,
		});
		await input(wrapper, "MJP").setValue("1");
		await wrapper.find('[data-test="dp-reset"]').trigger("click");
		expect(wrapper.vm.split["MAJU JAYA PT"]).toBe(900_000);
	});
});
