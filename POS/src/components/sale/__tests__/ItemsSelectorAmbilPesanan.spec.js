// @vitest-environment jsdom
import { mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("frappe-ui", () => ({
	createResource: () => ({ data: null, loading: false, fetch: vi.fn(), reload: vi.fn() }),
	call: vi.fn(async () => ({})),
	Dialog: { template: "<div><slot name='body-content' /></div>" },
	Button: { template: "<button><slot /></button>" },
	FeatherIcon: { template: "<i />" },
}));
vi.mock("@/utils/offline/workerClient", () => ({
	offlineWorker: new Proxy({}, { get: () => vi.fn(async () => null) }),
}));
vi.mock("@/composables/useToast", () => ({
	useToast: () => ({ showWarning: vi.fn(), showInfo: vi.fn(), showError: vi.fn() }),
}));
globalThis.__ = (s, args = []) => String(s).replace(/\{(\d+)\}/g, (_, i) => args[i]);

import ItemsSelector from "@/components/sale/ItemsSelector.vue";

const mountSelector = (props = {}) =>
	mount(ItemsSelector, {
		props: { posProfile: "UJI", ...props },
		global: { mocks: { __: globalThis.__ }, stubs: { WarehouseAvailabilityDialog: true } },
	});
const button = (w) => w.find("[data-test='ambil-pesanan']");

describe("ItemsSelector - Ambil Pesanan button", () => {
	beforeEach(() => setActivePinia(createPinia()));

	it("shows for the cashier on desktop, with the badge only above 0", async () => {
		const w = mountSelector({ showQueue: true, queueCount: 0 });
		expect(button(w).exists()).toBe(true);
		expect(button(w).text()).toContain("Ambil Pesanan");
		expect(w.find("[data-test='ambil-pesanan-badge']").exists()).toBe(false);

		await w.setProps({ queueCount: 3 });
		expect(w.find("[data-test='ambil-pesanan-badge']").text()).toBe("3");
	});

	it("is hidden for the SPG (no showQueue) and on the phone layout", () => {
		expect(button(mountSelector({ showQueue: false })).exists()).toBe(false);
		expect(button(mountSelector({ showQueue: true, mobile: true })).exists()).toBe(false);
	});

	it("emits show-spg-queue on click", async () => {
		const w = mountSelector({ showQueue: true, queueCount: 1 });
		await button(w).trigger("click");
		expect(w.emitted("show-spg-queue")).toHaveLength(1);
	});
});
