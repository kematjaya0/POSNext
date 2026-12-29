// @vitest-environment jsdom
import { mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("frappe-ui", () => ({
	createResource: () => ({ data: null, loading: false, fetch: vi.fn(), reload: vi.fn(), submit: vi.fn() }),
	call: vi.fn(async () => ({})),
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

let cartStore;

function mountCart(props = {}) {
	return mount(InvoiceCart, {
		props: { items: [], currency: "IDR", ...props },
		global: {
			mocks: { __: globalThis.__ },
			stubs: { EditItemDialog: true, Teleport: true },
		},
	});
}
const t = (w, name) => w.find(`[data-test="${name}"]`);

describe("InvoiceCart - kartu Sales Order Aktif di keranjang kosong", () => {
	beforeEach(() => {
		setActivePinia(createPinia());
		cartStore = usePOSCartStore();
	});

	it("tampil untuk kasir dengan badge jumlah pesanan, dan membuka daftar saat diklik", async () => {
		const w = mountCart({ soAktifCount: 3 });
		const card = t(w, "so-aktif-card");
		expect(card.exists()).toBe(true);
		expect(card.text()).toContain("Sales Order");
		expect(card.text()).not.toContain("Aktif");
		expect(t(w, "so-aktif-badge").text()).toBe("3");
		await card.trigger("click");
		expect(w.emitted("show-so-aktif")).toHaveLength(1);
	});

	it("tanpa pesanan aktif kartu tetap ada tetapi tanpa badge", () => {
		const w = mountCart({ soAktifCount: 0 });
		expect(t(w, "so-aktif-card").exists()).toBe(true);
		expect(t(w, "so-aktif-badge").exists()).toBe(false);
	});

	it("tidak tampil untuk SPG", () => {
		const w = mountCart({ spgMode: true, soAktifCount: 2 });
		expect(t(w, "so-aktif-card").exists()).toBe(false);
	});

	it("tidak tampil bila POS tidak boleh memilih Sales Order", () => {
		const w = mountCart({ soAktifEnabled: false, soAktifCount: 2 });
		expect(t(w, "so-aktif-card").exists()).toBe(false);
	});

	it("hilang saat keranjang berisi barang", () => {
		const w = mountCart({
			soAktifCount: 2,
			items: [{ item_code: "A", item_name: "Cat A", quantity: 1, rate: 10000, uom: "Nos", warehouse: "W", amount: 10000 }],
		});
		expect(t(w, "so-aktif-card").exists()).toBe(false);
	});
});

describe("InvoiceCart - tombol Riwayat Sales Invoice", () => {
	beforeEach(() => {
		setActivePinia(createPinia());
	});

	it("badge merah dengan rincian bila ada yang ditolak, dan membuka riwayat saat diklik", async () => {
		const w = mountCart({ notaDitolak: 1, notaMenunggu: 2 });
		const card = t(w, "riwayat-card");
		expect(card.text()).toContain("Riwayat Sales Invoice");
		expect(t(w, "riwayat-badge").text()).toBe("3");
		expect(t(w, "riwayat-badge").classes()).toContain("bg-red-700");
		expect(t(w, "riwayat-rincian").text()).toBe("1 ditolak, 2 menunggu");
		expect(card.attributes("aria-label")).toBe("Riwayat Sales Invoice: 1 ditolak, 2 menunggu");
		await card.trigger("click");
		expect(w.emitted("show-history")).toHaveLength(1);
	});

	it("badge kuning bila hanya menunggu, hilang bila nol", () => {
		const menunggu = mountCart({ notaMenunggu: 2 });
		expect(t(menunggu, "riwayat-badge").classes()).toContain("bg-amber-700");
		expect(t(menunggu, "riwayat-rincian").text()).toBe("2 menunggu");
		const kosong = mountCart();
		expect(t(kosong, "riwayat-badge").exists()).toBe(false);
		expect(t(kosong, "riwayat-rincian").exists()).toBe(false);
		expect(t(kosong, "riwayat-card").attributes("aria-label")).toBe("Riwayat Sales Invoice");
	});

	it("mode SPG tidak berubah", () => {
		const w = mountCart({ spgMode: true, notaDitolak: 1 });
		expect(t(w, "riwayat-card").text()).toBe("Invoice History");
		expect(t(w, "riwayat-badge").exists()).toBe(false);
	});
});
