// @vitest-environment jsdom
import { flushPromises, mount } from "@vue/test-utils";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { call, removeCachedInvoices, resource } = vi.hoisted(() => ({
	call: vi.fn(),
	removeCachedInvoices: vi.fn(),
	resource: { options: null, reload: vi.fn(), loading: false },
}));
vi.mock("frappe-ui", () => ({
	Dialog: { template: "<div><slot name='body-content' /><slot name='actions' /></div>" },
	Button: {
		props: ["disabled", "loading"],
		template: "<button :disabled=\"disabled\" @click=\"$emit('click')\"><slot /></button>",
		emits: ["click"],
	},
	Input: { template: "<input />" },
	call: (...args) => call(...args),
	createResource: (options) => {
		resource.options = options;
		return resource;
	},
}));
vi.mock("@/composables/useToast", () => ({
	useToast: () => ({ showError: vi.fn(), showSuccess: vi.fn(), showWarning: vi.fn() }),
}));
vi.mock("@/utils/offline/sync", () => ({ removeCachedInvoices: (...args) => removeCachedInvoices(...args) }));
globalThis.__ = (s, args = []) => String(s).replace(/\{(\d+)\}/g, (_, i) => args[i]);

import InvoiceHistoryDialog from "@/components/sale/InvoiceHistoryDialog.vue";

const SEHAT = {
	name: "SINV-1",
	customer_name: "Pak Budi",
	posting_date: "2026-12-08",
	posting_time: "09:00:00",
	grand_total: 100000,
	status: "Paid",
	docstatus: 1,
	company: "PT",
	payments: [],
};
const BATAL = { ...SEHAT, name: "SINV-2", status: "Cancelled", docstatus: 2 };
const KET = {
	"SINV-2": {
		alasan: "Stok fisik kosong",
		keterangan: "rak kosong",
		disetujui_oleh: "Kepala Toko A",
		disetujui_pada: "2026-12-08 10:15:00",
		uang: "Tunai Rp 100.000 dikembalikan dari laci",
	},
};
const t = (wrapper, name) => wrapper.find(`[data-test="${name}"]`);

async function mountRiwayat(rows = [SEHAT, BATAL]) {
	call.mockImplementation(async (method) => {
		if (method.endsWith("keterangan_nota")) return KET;
		if (method.endsWith("daftar_saya")) return [];
		return {};
	});
	const wrapper = mount(InvoiceHistoryDialog, {
		props: { modelValue: true, posProfile: "Kasir", posOpeningShift: "SHIFT-1" },
		global: { mocks: { __: globalThis.__ }, stubs: { BatalNotaDialog: true, ReturnInvoiceDialog: true } },
	});
	resource.options.onSuccess(rows);
	await flushPromises();
	return wrapper;
}

describe("InvoiceHistoryDialog: nota yang dibatalkan", () => {
	beforeEach(() => {
		call.mockReset();
		removeCachedInvoices.mockReset();
		resource.reload.mockReset();
	});

	it("meminta nota terbit dan dibatalkan, bukan draft", async () => {
		await mountRiwayat();
		expect(resource.options.makeParams().docstatus).toEqual([1, 2]);
	});

	it("menampilkan Dibatalkan berwarna merah, bukan Terbayar, lengkap dengan keterangannya", async () => {
		const wrapper = await mountRiwayat();
		const batal = wrapper.findAll(".rounded-lg.p-3")[1];
		expect(batal.text()).toContain("Dibatalkan");
		expect(batal.text()).not.toContain("Cancelled");
		expect(batal.text()).not.toContain("Paid");
		expect(t(wrapper, "badge-dibatalkan").classes()).toContain("bg-red-100");
		const ket = t(wrapper, "keterangan-batal").text();
		expect(ket).toContain("Stok fisik kosong: rak kosong");
		expect(ket).toContain("Kepala Toko A");
		expect(ket).toContain("dikembalikan dari laci");
		expect(call).toHaveBeenCalledWith("nextend.batal_nota.keterangan_nota", { names: JSON.stringify(["SINV-2"]) });
	});

	it("menyembunyikan semua tombol aksi di nota batal, tetapi tidak di nota biasa", async () => {
		const wrapper = await mountRiwayat();
		const kartu = wrapper.findAll(".rounded-lg.p-3");
		expect(kartu[0].findAll("button").length).toBeGreaterThan(0);
		expect(kartu[1].findAll("button")).toHaveLength(0);
	});

	it("membuang salinan offline nota batal", async () => {
		await mountRiwayat();
		expect(removeCachedInvoices).toHaveBeenCalledWith(["SINV-2"]);
	});

	it("tanpa keterangan dari server tetap berlabel Dibatalkan", async () => {
		call.mockReset();
		const wrapper = await mountRiwayat([BATAL]);
		call.mockImplementation(async () => {
			throw new Error("offline");
		});
		resource.options.onSuccess([{ ...BATAL, name: "SINV-9" }]);
		await flushPromises();
		expect(wrapper.text()).toContain("Dibatalkan");
	});

	it("memuat ulang riwayat saat refreshToken naik", async () => {
		const wrapper = await mountRiwayat();
		await wrapper.setProps({ refreshToken: 1 });
		expect(resource.reload).toHaveBeenCalled();
	});
});

describe("InvoiceHistoryDialog: Kepala Toko hanya melihat", () => {
	const nota = { ...SEHAT, posa_pos_opening_shift: "SHIFT-1" };

	it("kasir punya Batalkan Nota dan retur, Kepala Toko tidak", async () => {
		const wrapper = await mountRiwayat([nota]);
		const retur = () => wrapper.findAll("button").filter((b) => b.attributes("title") === "Create Return");
		expect(t(wrapper, "batalkan-nota").exists()).toBe(true);
		expect(retur()).toHaveLength(1);
		await wrapper.setProps({ hanyaLihat: true });
		expect(t(wrapper, "batalkan-nota").exists()).toBe(false);
		expect(retur()).toHaveLength(0);
		expect(wrapper.text()).toContain("SINV-1");
	});
});
