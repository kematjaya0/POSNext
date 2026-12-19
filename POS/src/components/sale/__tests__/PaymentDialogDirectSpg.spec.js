// @vitest-environment jsdom
import { flushPromises, mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { usePOSSettingsStore } from "@/stores/posSettings";

const METHODS = [
	{ mode_of_payment: "Tunai", type: "Cash", default: 1 },
	{ mode_of_payment: "Transfer BCA", type: "Bank" },
];
const { call } = vi.hoisted(() => ({ call: vi.fn(async () => ({})) }));
vi.mock("frappe-ui", () => ({
	Dialog: { template: "<div><slot name='body-content' /><slot name='body' /></div>" },
	call: (...a) => call(...a),
	createResource: (options) => ({
		options,
		data: null,
		loading: false,
		fetch: async () => {
			if (options.url.endsWith("get_payment_methods")) options.onSuccess?.(METHODS);
		},
		submit: async () => ({}),
		reload: async () => ({}),
	}),
}));
vi.mock("@/utils/offline/workerClient", () => ({ offlineWorker: {} }));
vi.mock("@/composables/useToast", () => ({
	useToast: () => ({ showWarning: vi.fn(), showInfo: vi.fn(), showError: vi.fn() }),
}));
globalThis.__ = (s, args = []) => String(s).replace(/\{(\d+)\}/g, (_, i) => args[i]);

import PaymentDialog from "@/components/sale/PaymentDialog.vue";

const t = (w, name) => w.find(`[data-test="${name}"]`);

async function open({ phone, props = {}, mode = "Single" }) {
	setActivePinia(createPinia());
	usePOSSettingsStore().settings.enable_sales_persons = mode;
	window.innerWidth = phone ? 390 : 1366;
	document.body.classList.toggle("pos-mobile-ui", phone);
	const w = mount(PaymentDialog, {
		props: {
			modelValue: false,
			grandTotal: 87000,
			subtotal: 87000,
			posProfile: "UJI",
			currency: "IDR",
			items: [{ item_code: "A", qty: 1 }],
			...props,
		},
		global: { mocks: { __: globalThis.__ }, stubs: { DeliveryAddressFields: true } },
	});
	await flushPromises();
	await w.setProps({ modelValue: true });
	await flushPromises();
	return w;
}

afterEach(() => document.body.classList.remove("pos-mobile-ui"));

describe("PaymentDialog SPG on a direct sale (Single mode)", () => {
	beforeEach(() => call.mockClear());

	it("has no picker of its own: the cashier picks the SPG in the cart", async () => {
		const w = await open({ phone: false });
		expect(t(w, "dialog-sales-person").exists()).toBe(false);
	});

	it("still shows the locked SPG of a loaded order", async () => {
		const w = await open({ phone: false, props: { lockedSalesPerson: "Rina" } });
		expect(t(w, "dialog-sales-person").text()).toContain("dari pesanan SPG");
	});

	it("keeps a missing tax profile visible without blocking payment of a loaded order", async () => {
		const w = await open({
			phone: true,
			props: { customer: "Pembeli", orderFaktur: { customer: "Pembeli", kurang: ["Alamat"] } },
		});
		expect(t(w, "faktur-dari-spg").exists()).toBe(true);
		expect(w.text()).toContain("Data faktur customer belum lengkap: Alamat.");
		await t(w, "pay-pas").trigger("click");
		await flushPromises();
		await t(w, "pay-submit").trigger("click");
		expect(w.emitted("payment-completed")).toHaveLength(1);
		w.unmount();
	});

	it("marks the faktur step as requested when the SPG order asked for a tax invoice", async () => {
		const w = await open({
			phone: false,
			props: { customer: "Pembeli", orderFaktur: { customer: "Pembeli", kurang: [] } },
		});
		expect(w.find('[data-step="faktur"]').text()).toContain("Diminta");
		expect(w.find('[data-step="faktur"]').text()).not.toContain("Tidak diminta");
		w.unmount();
	});

	it("sends the cart's SPG as one row at 100%", async () => {
		const w = await open({
			phone: true,
			props: { directSalesPerson: { sales_person: "Rina", sales_person_name: "Rina" } },
		});
		await t(w, "pay-pas").trigger("click");
		await flushPromises();
		await t(w, "pay-submit").trigger("click");
		await flushPromises();
		const data = w.emitted("payment-completed")[0][0];
		expect(data.sales_team).toEqual([
			{ sales_person: "Rina", sales_person_name: "Rina", allocated_percentage: 100 },
		]);
	});

	it("sends no sales_team when no SPG was picked", async () => {
		const w = await open({ phone: true });
		await t(w, "pay-pas").trigger("click");
		await flushPromises();
		await t(w, "pay-submit").trigger("click");
		await flushPromises();
		expect(w.emitted("payment-completed")[0][0].sales_team).toBeNull();
	});
});

describe("PaymentDialog SPG on a direct sale (Multiple mode acts like Single)", () => {
	it("has no multi picker in the dialog", async () => {
		const w = await open({ phone: false, mode: "Multiple" });
		expect(t(w, "dialog-sales-person").exists()).toBe(false);
	});

	it("sends the cart's SPG as one row at 100%", async () => {
		const w = await open({
			phone: true,
			mode: "Multiple",
			props: { directSalesPerson: { sales_person: "Rina", sales_person_name: "Rina" } },
		});
		await t(w, "pay-pas").trigger("click");
		await flushPromises();
		await t(w, "pay-submit").trigger("click");
		await flushPromises();
		expect(w.emitted("payment-completed")[0][0].sales_team).toEqual([
			{ sales_person: "Rina", sales_person_name: "Rina", allocated_percentage: 100 },
		]);
	});

	it("store: Single and Multiple pick one SPG, Disabled none", () => {
		setActivePinia(createPinia());
		const store = usePOSSettingsStore();
		for (const [mode, expected] of [["Single", true], ["Multiple", true], ["Disabled", false]]) {
			store.settings.enable_sales_persons = mode;
			expect(store.isSingleSalesPerson).toBe(expected);
		}
	});
});
