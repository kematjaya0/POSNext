// @vitest-environment jsdom
import { flushPromises, mount } from "@vue/test-utils";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const call = vi.fn();
const toast = { showError: vi.fn(), showSuccess: vi.fn(), showWarning: vi.fn() };
vi.mock("@/utils/apiWrapper", () => ({ call: (...args) => call(...args) }));
vi.mock("@/composables/useToast", () => ({ useToast: () => toast }));
vi.mock("frappe-ui", () => ({
	FeatherIcon: { template: "<i />" },
	Dialog: { props: ["options"], template: "<div><h2>{{ options.title }}</h2><slot name='body' /><slot name='body-content' /></div>" },
	Button: {
		props: ["disabled", "loading"],
		template: "<button :disabled=\"disabled\" @click=\"$emit('click')\"><slot name='prefix' /><slot /></button>",
		emits: ["click"],
	},
}));
globalThis.__ = (s, args = []) => String(s).replace(/\{(\d+)\}/g, (_, i) => args[i]);

const uploadTransferProof = vi.fn();
vi.mock("@/utils/transfer", async (asli) => ({
	...(await asli()),
	uploadTransferProof: (...args) => uploadTransferProof(...args),
}));

import CekBayarDialog from "@/components/sale/CekBayarDialog.vue";

const REKENING = { name: "BCA-PT", bank: "BCA", nomor: "0011223344", atas_nama: "PT Bumi Jaya", company: "PT" };
const cek = (extra = {}) => ({
	transfer: "TRF-0001",
	jenis: "Transfer",
	mode_of_payment: "Transfer BCA",
	status: "Belum dicek",
	keadaan: "menunggu",
	nominal: 1500000,
	total_transfer: 1500000,
	rekening: REKENING,
	nama_pengirim: "Budi Santoso",
	alasan: null,
	sejak: "2026-12-08 10:00:00",
	dokumen: ["SINV-0001"],
	...extra,
});
const sale = (extra = {}) => ({
	status: "menunggu_cek",
	menunggu_cek: true,
	keadaan: "menunggu",
	name: "SINV-0001",
	doctype: "Sales Invoice",
	docstatus: 0,
	invoices: [{ name: "SINV-0001", company: "PT", grand_total: 1500000, docstatus: 0 }],
	grand_total: 1500000,
	dibayar: 1500000,
	customer_name: "Toko Sinar",
	cek: [cek()],
	gagal_terbit: null,
	message: "Menunggu treasury mengecek transfer Rp 1.500.000.",
	...extra,
});
const _DITOLAK = sale({ keadaan: "ditolak", cek: [cek({ status: "Ditolak", keadaan: "ditolak", alasan: "Dana belum masuk" })] });
const _TERBIT = sale({ status: "terbit", menunggu_cek: undefined, keadaan: null, docstatus: 1, cek: [] });


let realtime;
beforeEach(() => {
	call.mockReset();
	Object.values(toast).forEach((fn) => fn.mockReset());
	window.frappe = { realtime: { on: vi.fn(), off: vi.fn() } };
});

async function open(info, extra = {}) {
	const wrapper = mount(CekBayarDialog, {
		props: { modelValue: false, info, posProfile: "Kasir", perluCek: ["Transfer BCA"], ...extra },
		global: { mocks: { __: globalThis.__ } },
	});
	await wrapper.setProps({ modelValue: true });
	await flushPromises();
	return wrapper;
}
const button = (wrapper, text) => wrapper.findAll("button").find((b) => b.text().trim() === text);

const DUA = sale({
	progres: { diterima: 1, total: 2, teks: "1 dari 2 transfer diterima" },
	message: "Transfer Rp32.500 ke BCA CV ditolak treasury: tidak ada di mutasi. Minta pelanggan transfer ulang atau bayar tunai.",
	keadaan: "ditolak",
	cek: [
		cek({ transfer: "TRF-1", urutan: 1, status: "Diterima", keadaan: "diterima", nominal: 50000 }),
		cek({ transfer: "TRF-2", urutan: 2, status: "Ditolak", keadaan: "ditolak", nominal: 32500, alasan: "tidak ada di mutasi" }),
	],
});

describe("CekBayarDialog per transfer row", () => {
	it("shows how many transfers are accepted and the state of each row", async () => {
		const wrapper = await open(DUA);
		expect(wrapper.find("[data-test=cek-progres]").text()).toBe("1 dari 2 transfer diterima");
		const rows = wrapper.findAll("[data-test=cek-row]");
		expect(rows[0].text()).toContain("Diterima");
		expect(rows[1].text()).toContain("Ditolak");
		// Only the rejected, numbered row can be replaced; the old whole-payment button is gone.
		expect(wrapper.findAll("[data-test=ganti-baris-btn]")).toHaveLength(1);
		expect(button(wrapper, "Ganti cara bayar")).toBeUndefined();
	});

	const SETUP = {
		modes: ["Transfer BCA"],
		rute_modes: ["QRIS", "Transfer BCA"],
		rute_company: { "Transfer BCA": ["PT", "CV"], QRIS: ["PT"] },
		rekening_mode: { "Transfer BCA": { PT: REKENING, CV: { ...REKENING, nomor: "99887766", company: "CV" } }, QRIS: { PT: null } },
		perlu_cek: ["Transfer BCA"],
		today: "2026-12-29",
	};
	const INFO = {
		transfer: "TRF-2", urutan: 2, nominal: 32500, company: "PT", mode: "Transfer BCA", alasan: "tidak ada di mutasi",
		kurang: 32500, per_company: [{ company: "PT", kurang: 32500, is_pkp: 1 }, { company: "CV", kurang: 0, is_pkp: 0 }],
	};
	const siapkan = (info = INFO, ganti = { ...DUA, status: "terbit", keadaan: null, cek: [] }) =>
		call.mockImplementation(async (method) => {
			if (method.endsWith("get_payment_methods"))
				return [{ mode_of_payment: "Cash", type: "Cash", default: 1 }, { mode_of_payment: "Transfer BCA" }, { mode_of_payment: "QRIS" }];
			if (method.endsWith("get_kasir_setup")) return SETUP;
			if (method.endsWith("info_ganti")) return info;
			return ganti;
		});
	const t = (w, name) => w.find(`[data-test=${name}]`);
	const terkirim = () => call.mock.calls.find(([m]) => m.endsWith("ganti_baris"))?.[1];

	it("opens the same payment screen as a sale, straight from the history", async () => {
		siapkan();
		const w = await open(DUA, { startGanti: true });
		expect(t(w, "pay-bayar").exists()).toBe(true);
		expect(t(w, "ganti-info").text()).toContain("Transfer Rp32.500 ditolak treasury");
		expect(t(w, "ganti-info").text()).toContain("tidak ada di mutasi");
		// Only what is still owed: the CV nota is covered, so it has no card
		expect(w.findAll("[data-test=pay-nota]")).toHaveLength(1);
		expect(t(w, "pay-nota").text()).toContain("dengan PPN");
		expect(t(w, "pay-total").text()).toBe("Rp32.500");
		expect(t(w, "pay-complete").attributes("disabled")).toBeDefined();
	});

	it("replaces with cash and sends only the replacement", async () => {
		siapkan();
		const w = await open(DUA, { startGanti: true });
		await w.find("[data-add=tunai]").trigger("click");
		expect(t(w, "pay-amount").element.value).toBe("32.500");
		await t(w, "pay-complete").trigger("click");
		await flushPromises();
		expect(terkirim()).toMatchObject({ draft: "SINV-0001", transfer: "TRF-2" });
		expect(JSON.parse(terkirim().payments)).toEqual([{ mode_of_payment: "Cash", amount: 32500 }]);
		expect(JSON.parse(terkirim().transfers)).toEqual([]);
		expect(toast.showSuccess).toHaveBeenCalled();
		// Back on the status dialog
		expect(t(w, "ganti-pembayaran").exists()).toBe(false);
	});

	it("a new transfer has the account, the time and the proof, and an excess is cash change", async () => {
		siapkan();
		uploadTransferProof.mockResolvedValue("/private/files/bukti.jpg");
		const w = await open(DUA, { startGanti: true });
		await w.find("[data-add=transfer]").trigger("click");
		expect(t(w, "pay-row").text()).toContain("BCA 0011223344");
		await t(w, "pay-jam").setValue("14:35");
		const file = new File(["x"], "bukti.jpg", { type: "image/jpeg" });
		const input = w.find("[data-test=pay-proof] input");
		Object.defineProperty(input.element, "files", { value: [file] });
		await input.trigger("change");
		await flushPromises();
		expect(t(w, "pay-proof").text()).toContain("Bukti ada");
		await t(w, "pay-amount").setValue("50000");
		expect(t(w, "pay-kembalian").text()).toBe("Rp17.500");
		expect(t(w, "pay-complete").text()).toBe("Simpan dan tunggu treasury");
		await t(w, "pay-complete").trigger("click");
		await flushPromises();
		expect(JSON.parse(terkirim().transfers)).toEqual([
			expect.objectContaining({
				company: "PT", mode: "Transfer BCA", amount: 50000, jam: "14:35",
				bukti: "/private/files/bukti.jpg", pengirim: "Toko Sinar", tanggal: "2026-12-29",
			}),
		]);
		expect(JSON.parse(terkirim().payments)).toEqual([]);
	});

	it("cash plus transfer over both companies, each to its own account", async () => {
		siapkan({ ...INFO, kurang: 50000, per_company: [{ company: "PT", kurang: 30000, is_pkp: 1 }, { company: "CV", kurang: 20000, is_pkp: 0 }] });
		const w = await open(DUA, { startGanti: true });
		await w.find("[data-add=transfer]").trigger("click");
		expect(w.findAll("[data-test=pay-row]").map((r) => r.text())).toEqual([
			expect.stringContaining("0011223344"),
			expect.stringContaining("99887766"),
		]);
		await w.findAll("[data-test=pay-amount]")[1].setValue("5000");
		await w.find("[data-add=tunai]").trigger("click");
		await t(w, "pay-complete").trigger("click");
		await flushPromises();
		expect(JSON.parse(terkirim().transfers).map((r) => [r.company, r.amount])).toEqual([["PT", 30000], ["CV", 5000]]);
		expect(JSON.parse(terkirim().payments)).toEqual([{ mode_of_payment: "Cash", amount: 15000 }]);
	});

	it("blocks a replacement that is short, with the reason", async () => {
		siapkan();
		const w = await open(DUA, { startGanti: true });
		await w.find("[data-add=tunai]").trigger("click");
		await t(w, "pay-amount").setValue("10000");
		expect(t(w, "pay-messages").text()).toContain("Masih kurang Rp22.500");
		expect(t(w, "pay-complete").attributes("disabled")).toBeDefined();
	});

	it("keeps what the cashier typed when the server refuses", async () => {
		siapkan(INFO, null);
		const w = await open(DUA, { startGanti: true });
		await w.find("[data-add=tunai]").trigger("click");
		await t(w, "pay-complete").trigger("click");
		await flushPromises();
		expect(t(w, "pay-amount").element.value).toBe("32.500");
		expect(toast.showSuccess).not.toHaveBeenCalled();
	});
});
