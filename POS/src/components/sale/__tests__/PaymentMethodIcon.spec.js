// @vitest-environment jsdom
import { mount } from "@vue/test-utils";
import { describe, expect, it } from "vitest";
import PaymentMethodIcon from "@/components/sale/PaymentMethodIcon.vue";

describe("PaymentMethodIcon", () => {
	it("draws an inline svg for every method type, never an emoji", () => {
		for (const type of ["Cash", "Bank", "Card", "Phone", "Wallet", "gift", "receipt", "Whatever"]) {
			const w = mount(PaymentMethodIcon, { props: { type } });
			expect(w.element.tagName.toLowerCase()).toBe("svg");
			expect(w.element.innerHTML.length).toBeGreaterThan(20);
			expect(w.text()).toBe("");
		}
	});
	it("uses different drawings for cash and bank", () => {
		const cash = mount(PaymentMethodIcon, { props: { type: "Cash" } }).html();
		const bank = mount(PaymentMethodIcon, { props: { type: "Bank" } }).html();
		expect(cash).not.toBe(bank);
	});
});
