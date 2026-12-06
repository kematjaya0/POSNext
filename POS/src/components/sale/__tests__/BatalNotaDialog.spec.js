// @vitest-environment jsdom
import { flushPromises, mount } from "@vue/test-utils";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { lampirkanFoto, mockUpload } from "./fotoUpload";

const call = vi.fn();
vi.mock("@/utils/apiWrapper", () => ({ call: (...args) => call(...args) }));
vi.mock("frappe-ui", () => ({
	FeatherIcon: { template: "<i />" },
	Dialog: { template: "<div><slot name='body-content' /><slot name='actions' /></div>" },
	Button: {
		props: ["disabled", "loading"],
		template: "<button :disabled=\"disabled\" @click=\"$emit('click')\"><slot /></button>",
		emits: ["click"],
	},
}));
globalThis.__ = (s, args = []) => String(s).replace(/\{(\d+)\}/g, (_, i) => args[i]);

import BatalNotaDialog from "@/components/sale/BatalNotaDialog.vue";

const INFO = {
	bisa: true,
	alasan_tidak_bisa: null,
	alasan_pilihan: ["Stok fisik kosong", "Salah input barang atau harga", "Pelanggan membatalkan", "Barang rusak atau cacat", "Lainnya"],
	alasan_wajib_foto: "Barang rusak atau cacat",
	maks_foto: 5,
	permohonan: null,
	nota: [
		{ sales_invoice: "TXPOS-1", company: "MAJU JAYA PT", label_company: "PT · MJP", customer_name: "Pak Budi", grand_total: 300000 },
		{ sales_invoice: "POS-1", company: "CV", label_company: "CV · BISC", customer_name: "Pak Budi", grand_total: 300000 },
	],
	uang: { tunai: 400000, non_tunai: 200000, tempo: 0 },
};

let info;

function respond() {
	call.mockImplementation(async (method) => {
		if (method === "nextend.batal_nota.rincian") return info;
		if (method === "nextend.batal_nota.ajukan") return "BN-0001";
		if (method === "nextend.batal_nota.tarik") return null;
		return null;
	});
}

async function open(props = {}) {
	const wrapper = mount(BatalNotaDialog, {
		props: { modelValue: false, invoice: "TXPOS-1", ...props },
		global: { mocks: { __: globalThis.__ } },
	});
	await wrapper.setProps({ modelValue: true });
	await flushPromises();
	return wrapper;
}

const t = (wrapper, name) => wrapper.find(`[data-test="${name}"]`);

describe("BatalNotaDialog", () => {
	beforeEach(() => {
		call.mockReset();
		info = structuredClone(INFO);
		mockUpload();
	});

	it("menampilkan semua nota PT/CV dan ke mana uangnya dikembalikan", async () => {
		respond();
		const wrapper = await open();
		expect(wrapper.findAll('[data-test="baris-nota"]')).toHaveLength(2);
		expect(t(wrapper, "ringkasan-uang").text()).toContain("dikembalikan dari laci kasir");
		expect(t(wrapper, "ringkasan-uang").text()).toContain("bagian keuangan");
	});

	it("tombol Ajukan mati dengan alasan yang jelas sampai alasan dipilih", async () => {
		respond();
		const wrapper = await open();
		expect(t(wrapper, "ajukan").attributes("disabled")).toBeDefined();
		expect(t(wrapper, "kurang").text()).toContain("Pilih alasan");
		await t(wrapper, "alasan").setValue("Stok fisik kosong");
		expect(t(wrapper, "ajukan").attributes("disabled")).toBeUndefined();
	});

	it("alasan Lainnya wajib keterangan dan Barang rusak wajib foto", async () => {
		respond();
		const wrapper = await open();
		await t(wrapper, "alasan").setValue("Lainnya");
		expect(t(wrapper, "kurang").text()).toContain("keterangan");
		await t(wrapper, "keterangan").setValue("pelanggan berubah pikiran");
		expect(t(wrapper, "ajukan").attributes("disabled")).toBeUndefined();

		await t(wrapper, "alasan").setValue("Barang rusak atau cacat");
		expect(t(wrapper, "kurang").text()).toContain("foto");
		expect(t(wrapper, "ajukan").attributes("disabled")).toBeDefined();
		await lampirkanFoto(wrapper, 1);
		expect(t(wrapper, "ajukan").attributes("disabled")).toBeUndefined();
	});

	it("mengajukan dengan alasan, keterangan, foto dan ID permintaan lalu menampilkan status menunggu", async () => {
		respond();
		const wrapper = await open();
		await t(wrapper, "alasan").setValue("Barang rusak atau cacat");
		await lampirkanFoto(wrapper, 1);
		call.mockImplementation(async (method) => {
			if (method === "nextend.batal_nota.ajukan") return "BN-0001";
			if (method === "nextend.batal_nota.rincian") return { ...info, permohonan: { name: "BN-0001", status: "Baru" } };
			return null;
		});
		await t(wrapper, "ajukan").trigger("click");
		await flushPromises();
		const [, args] = call.mock.calls.find(([m]) => m === "nextend.batal_nota.ajukan");
		expect(args).toMatchObject({ invoice: "TXPOS-1", alasan: "Barang rusak atau cacat", foto: '["FILE-1"]' });
		expect(args.client_request_id).toBeTruthy();
		expect(t(wrapper, "batal-notice").text()).toContain("dikirim ke Kepala Toko");
		expect(t(wrapper, "menunggu").text()).toContain("BN-0001");
		expect(wrapper.emitted("changed")).toBeTruthy();
	});

	it("shift tutup: menampilkan alasan penolakan untuk pelanggan tanpa form", async () => {
		info = { ...INFO, bisa: false, alasan_tidak_bisa: "Shift kasir nota ini (S1) sudah ditutup.", nota: undefined, uang: undefined };
		respond();
		const wrapper = await open();
		expect(t(wrapper, "tidak-bisa").text()).toContain("sudah ditutup");
		expect(t(wrapper, "ajukan").exists()).toBe(false);
		expect(t(wrapper, "alasan").exists()).toBe(false);
	});

	it("menampilkan alasan penolakan Kepala Toko dan menarik permohonan yang menunggu", async () => {
		info.permohonan = { name: "BN-0009", status: "Ditolak", alasan_keputusan: "Barang masih ada di rak belakang" };
		respond();
		let wrapper = await open();
		expect(t(wrapper, "ditolak").text()).toContain("rak belakang");
		expect(t(wrapper, "ajukan").exists()).toBe(true);

		// Selama menunggu, rincian melapor "tidak bisa" (sudah diajukan): jangan ditampilkan sebagai error.
		info = { ...INFO, bisa: false, alasan_tidak_bisa: "Nota ini sudah diajukan.", permohonan: { name: "BN-0010", status: "Baru" } };
		wrapper = await open();
		expect(t(wrapper, "tidak-bisa").exists()).toBe(false);
		await t(wrapper, "tarik").trigger("click");
		await flushPromises();
		expect(call).toHaveBeenCalledWith("nextend.batal_nota.tarik", { name: "BN-0010" });
	});

	it("menampilkan pesan server bila pengajuan ditolak", async () => {
		respond();
		const wrapper = await open();
		await t(wrapper, "alasan").setValue("Stok fisik kosong");
		call.mockImplementation(async (method) => {
			if (method === "nextend.batal_nota.ajukan") throw { messages: ["Nota sudah diretur."] };
			return info;
		});
		await t(wrapper, "ajukan").trigger("click");
		await flushPromises();
		expect(t(wrapper, "batal-error").text()).toContain("sudah diretur");
	});
});
