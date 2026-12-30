// @vitest-environment jsdom
import { flushPromises, mount } from "@vue/test-utils";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const call = vi.fn();
const toast = { showError: vi.fn(), showSuccess: vi.fn(), showWarning: vi.fn() };
vi.mock("@/utils/apiWrapper", () => ({ call: (...args) => call(...args) }));
vi.mock("@/composables/useToast", () => ({ useToast: () => toast }));
vi.mock("frappe-ui", () => ({
	FeatherIcon: { template: "<i />" },
	Dialog: { template: "<div><slot name='body' /></div>" },
	Button: {
		props: ["disabled", "loading"],
		template: "<button :disabled=\"disabled\" @click=\"$emit('click')\"><slot name='prefix' /><slot /></button>",
		emits: ["click"],
	},
}));
globalThis.__ = (s, args = []) => String(s).replace(/\{(\d+)\}/g, (_, i) => args[i]);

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
const DITOLAK = sale({ keadaan: "ditolak", cek: [cek({ status: "Ditolak", keadaan: "ditolak", alasan: "Dana belum masuk" })] });
const TERBIT = sale({ status: "terbit", menunggu_cek: undefined, keadaan: null, docstatus: 1, cek: [] });

let realtime;
beforeEach(() => {
	vi.useFakeTimers({ toFake: ["setInterval", "clearInterval", "Date"] });
	vi.setSystemTime(new Date("2026-12-08T10:12:00"));
	call.mockReset();
	Object.values(toast).forEach((fn) => fn.mockReset());
	const handlers = {};
	realtime = {
		handlers,
		on: vi.fn((event, fn) => {
			handlers[event] = fn;
		}),
		off: vi.fn((event) => delete handlers[event]),
	};
	window.frappe = { realtime };
});
afterEach(() => vi.useRealTimers());

async function open(info, props = {}) {
	const wrapper = mount(CekBayarDialog, {
		props: { modelValue: false, info, posProfile: "Kasir", perluCek: ["Transfer BCA"], ...props },
		global: { mocks: { __: globalThis.__ } },
	});
	await wrapper.setProps({ modelValue: true });
	await flushPromises();
	return wrapper;
}
const button = (wrapper, text) => wrapper.findAll("button").find((b) => b.text().trim() === text);

describe("CekBayarDialog", () => {
	it("shows amount, account, sender and waiting time while treasury checks", async () => {
		const wrapper = await open(sale());
		const text = wrapper.text();
		expect(text).toContain("Menunggu cek treasury");
		expect(text).toContain("SINV-0001");
		expect(text).toContain("Toko Sinar");
		expect(wrapper.find("[data-test='transfer-account-number']").text()).toBe("0011223344");
		expect(text).toContain("BCA");
		expect(text).toContain("PT Bumi Jaya");
		expect(text).toContain("Pengirim: Budi Santoso");
		expect(text).toContain("Sudah menunggu: 12 menit");
		expect(text).toContain("struk belum bisa dicetak");
		expect(button(wrapper, "Cetak nota")).toBeUndefined();
		expect(button(wrapper, "Cek status")).toBeTruthy();
	});

	it("turns into the print view when treasury accepts (realtime)", async () => {
		call.mockResolvedValue(TERBIT);
		const wrapper = await open(sale());
		realtime.handlers.nextend_transfer_diterima({ transfer: "TRF-0001", invoices: ["SINV-0001"], terbit: ["SINV-0001"] });
		await flushPromises();
		expect(call).toHaveBeenCalledWith("nextend.cek_bayar.status_cek", { invoice: "SINV-0001" });
		expect(wrapper.text()).toContain("Transfer diterima, nota terbit");
		await button(wrapper, "Cetak nota").trigger("click");
		expect(wrapper.emitted("print")[0]).toEqual([["SINV-0001"], "Sales Invoice"]);
		expect(wrapper.emitted("changed").at(-1)[0].status).toBe("terbit");
	});

	it("ignores events of another sale and polls as a fallback", async () => {
		call.mockResolvedValue(sale());
		await open(sale());
		realtime.handlers.nextend_transfer_diterima({ transfer: "TRF-9", invoices: ["SINV-9"] });
		await flushPromises();
		expect(call).not.toHaveBeenCalled();
		vi.advanceTimersByTime(30_000);
		await flushPromises();
		expect(call).toHaveBeenCalledTimes(1);
	});

	it("stops listening when closed", async () => {
		const wrapper = await open(sale());
		await wrapper.setProps({ modelValue: false });
		expect(realtime.off).toHaveBeenCalledWith("nextend_transfer_diterima", expect.any(Function));
		expect(realtime.handlers.nextend_transfer_diterima).toBeUndefined();
	});

	it("shows the rejection reason and replaces the payment", async () => {
		call.mockImplementation(async (method) => {
			if (method.endsWith("get_payment_methods"))
				return [{ mode_of_payment: "Transfer BCA", default: 1 }, { mode_of_payment: "Cash" }, { mode_of_payment: "QRIS" }];
			if (method.endsWith("ganti_cara_bayar")) return TERBIT;
		});
		const wrapper = await open(DITOLAK);
		expect(wrapper.text()).toContain("Transfer ditolak treasury");
		expect(wrapper.text()).toContain("Alasan: Dana belum masuk");

		await button(wrapper, "Ganti pembayaran").trigger("click");
		await flushPromises();
		const select = wrapper.find("select");
		// Starts on a mode that needs no check, for the full amount.
		expect(select.element.value).toBe("Cash");
		expect(wrapper.find("input[type=number]").element.value).toBe("1500000");

		await wrapper.find("input[type=number]").setValue(1000000);
		expect(wrapper.find("[data-test=ganti-reason]").text()).toContain("Kurang");
		expect(button(wrapper, "Simpan cara bayar baru").attributes("disabled")).toBeDefined();

		await wrapper.find("input[type=number]").setValue(1500000);
		await button(wrapper, "Simpan cara bayar baru").trigger("click");
		await flushPromises();
		const [, args] = call.mock.calls.find(([m]) => m.endsWith("ganti_cara_bayar"));
		expect(args.draft).toBe("SINV-0001");
		expect(JSON.parse(args.payments)).toEqual([{ mode_of_payment: "Cash", amount: 1500000 }]);
		expect(wrapper.text()).toContain("Transfer diterima, nota terbit");
		expect(toast.showSuccess).toHaveBeenCalled();
	});

	it("locks Ganti cara bayar while another transfer of the PT/CV sale is still pending", async () => {
		const sebagian = sale({
			keadaan: "ditolak",
			cek: [
				cek({ status: "Ditolak", keadaan: "ditolak", alasan: "Dana belum masuk" }),
				cek({ transfer: "TRF-0002", nominal: 400000 }),
			],
		});
		const wrapper = await open(sebagian, { startGanti: true });
		expect(wrapper.find("[data-test=ganti-form]").exists()).toBe(false);
		expect(button(wrapper, "Ganti pembayaran").attributes("disabled")).toBeDefined();
		expect(wrapper.find("[data-test=ganti-terkunci]").text()).toContain("belum ditolak treasury");
		// Cancelling stays possible: the customer may walk away.
		expect(button(wrapper, "Batalkan transaksi").attributes("disabled")).toBeUndefined();
	});

	it("warns that a new transfer goes back to treasury", async () => {
		call.mockResolvedValue([{ mode_of_payment: "Cash" }, { mode_of_payment: "Transfer BCA" }]);
		const wrapper = await open(DITOLAK, { startGanti: true });
		await flushPromises();
		expect(wrapper.find("[data-test=ganti-form]").exists()).toBe(true);
		await wrapper.find("select").setValue("Transfer BCA");
		expect(wrapper.text()).toContain("dicek treasury lagi");
	});

	it("cancels after confirmation", async () => {
		call.mockResolvedValue({ dibatalkan: true, invoices: ["SINV-0001"], transfers: ["TRF-0001"] });
		const wrapper = await open(sale());
		await button(wrapper, "Batalkan transaksi").trigger("click");
		expect(call).not.toHaveBeenCalled();
		expect(wrapper.find("[data-test=konfirmasi-batal]").exists()).toBe(true);
		expect(wrapper.find("[data-test=konfirmasi-batal]").text()).toContain("uangnya diurus treasury");
		await button(wrapper, "Ya, batalkan").trigger("click");
		await flushPromises();
		expect(call).toHaveBeenCalledWith("nextend.cek_bayar.batalkan", { draft: "SINV-0001" });
		expect(wrapper.emitted("cancelled")[0]).toEqual([["SINV-0001"]]);
		expect(wrapper.emitted("update:modelValue").at(-1)).toEqual([false]);
	});

	it("offers Terbitkan ulang and a cancel that explains the accepted money when the nota failed to issue", async () => {
		const gagal = sale({
			keadaan: "gagal_terbit",
			gagal_terbit: "Stok CAT-01 kurang 2",
			message: "Transfer sudah diterima, tetapi nota belum bisa terbit: Stok CAT-01 kurang 2.",
			cek: [cek({ status: "Diterima", keadaan: "gagal_terbit", alasan: "Stok CAT-01 kurang 2" })],
		});
		call.mockResolvedValue(gagal);
		const wrapper = await open(gagal);
		expect(wrapper.text()).toContain("Kepala Toko memilih dikembalikan atau dititip");
		await button(wrapper, "Batalkan transaksi").trigger("click");
		expect(wrapper.find('[data-test="batal-diterima"]').text()).toContain("dicatat sebagai uang muka customer");
		// Only the exact sentence about the accepted money, not the general "diurus treasury" one.
		expect(wrapper.find("[data-test=konfirmasi-batal]").text()).not.toContain("diurus treasury");
		expect(wrapper.find('[data-test="batal-diterima"]').text()).toContain("Rp 1.500.000");
		await button(wrapper, "Terbitkan ulang").trigger("click");
		await flushPromises();
		expect(call).toHaveBeenCalledWith("nextend.cek_bayar.terbitkan_ulang", { draft: "SINV-0001" });
		expect(wrapper.text()).toContain("Stok CAT-01 kurang 2");
	});

	it("keeps the dialog as it was when the server refuses, showing its reason", async () => {
		call.mockRejectedValue(new Error("Hanya kasir pemegang shift yang masih terbuka yang bisa mengurus transaksi ini."));
		const wrapper = await open(sale());
		await button(wrapper, "Cek status").trigger("click");
		await flushPromises();
		expect(toast.showError).toHaveBeenCalledWith(expect.stringContaining("pemegang shift"));
		expect(wrapper.text()).toContain("Menunggu cek treasury");
	});

	it("disables actions offline with the reason", async () => {
		const wrapper = await open(DITOLAK, { offline: true });
		expect(wrapper.text()).toContain("POS sedang offline");
		expect(button(wrapper, "Ganti pembayaran").attributes("disabled")).toBeDefined();
		expect(button(wrapper, "Batalkan transaksi").attributes("disabled")).toBeDefined();
	});

	// -- Fase 4: pesanan (Sales Order + DP) and pelunasan (Terima Transfer) ----

	const order = (extra = {}) =>
		sale({
			name: "SO-PT-1",
			doctype: "Sales Order",
			jenis: "pesanan",
			invoices: [
				{ name: "SO-PT-1", company: "PT", grand_total: 1000000, docstatus: 0 },
				{ name: "SO-CV-1", company: "CV", grand_total: 400000, docstatus: 0 },
			],
			grand_total: 1400000,
			dibayar: 1400000,
			dp_minimal: 1400000,
			kode_grup: "SOG5.2026.12.08.-.00001",
			cek: [cek({ nominal: 500000, dokumen: ["SO-PT-1"] }), cek({ transfer: "TRF-0002", nominal: 200000, dokumen: ["SO-CV-1"] })],
			...extra,
		});

	it("holds an order and its down payment: no receipt until treasury accepts", async () => {
		const wrapper = await open(order());
		const text = wrapper.text();
		expect(text).toContain("Pesanan");
		expect(text).toContain("SO-PT-1 + SO-CV-1");
		expect(text).toContain("Total pesanan");
		expect(wrapper.find("[data-test=cek-dibayar]").text()).toContain("Rp 1.400.000");
		expect(text).not.toContain("DP");
		expect(text).toContain("tanda terima pesanan belum bisa dicetak");
		expect(button(wrapper, "Cetak gabungan")).toBeUndefined();
	});

	it("prints the orders once issued and acts on them as Sales Order", async () => {
		const terbit = order({ status: "terbit", keadaan: null, docstatus: 1, cek: [] });
		call.mockResolvedValue(terbit);
		const wrapper = await open(order());
		await button(wrapper, "Cek status").trigger("click");
		await flushPromises();
		expect(call).toHaveBeenCalledWith("nextend.cek_bayar.status_cek", { invoice: "SO-PT-1", doctype: "Sales Order" });
		expect(wrapper.text()).toContain("Transfer diterima, pesanan terbit");
		await button(wrapper, "Cetak gabungan").trigger("click");
		await button(wrapper, "Cetak terpisah").trigger("click");
		expect(wrapper.emitted("print")).toEqual([
			[["SO-PT-1", "SO-CV-1"], "Sales Order", "gabungan"],
			[["SO-PT-1", "SO-CV-1"], "Sales Order", "terpisah"],
		]);
		await wrapper.setProps({ offline: true });
		expect(button(wrapper, "Cetak gabungan").attributes("disabled")).toBeDefined();
	});

	it("replaces a rejected order payment with one mode, paid in full", async () => {
		const ditolak = order({
			keadaan: "ditolak",
			cek: [
				cek({ status: "Ditolak", keadaan: "ditolak", alasan: "Dana belum masuk", nominal: 1000000 }),
				cek({ transfer: "TRF-0002", status: "Ditolak", keadaan: "ditolak", alasan: "Dana belum masuk", nominal: 400000 }),
			],
		});
		call.mockImplementation(async (method) => {
			if (method.endsWith("get_payment_methods")) return [{ mode_of_payment: "Cash", default: 1 }, { mode_of_payment: "QRIS" }];
			if (method.endsWith("ganti_cara_bayar")) return order({ status: "terbit", keadaan: null, docstatus: 1, cek: [] });
		});
		const wrapper = await open(ditolak, { startGanti: true });
		await flushPromises();
		expect(wrapper.find("[data-test=ganti-total]").text()).toContain("harus lunas Rp 1.400.000");
		expect(wrapper.text()).not.toContain("+ Tambah cara bayar");
		await wrapper.find("input[type=number]").setValue(1300000);
		expect(wrapper.find("[data-test=ganti-reason]").text()).toContain("wajib dibayar lunas");
		expect(button(wrapper, "Simpan cara bayar baru").attributes("disabled")).toBeDefined();

		await wrapper.find("input[type=number]").setValue(1400000);
		await button(wrapper, "Simpan cara bayar baru").trigger("click");
		await flushPromises();
		const [, args] = call.mock.calls.find(([m]) => m.endsWith("ganti_cara_bayar"));
		expect(args).toMatchObject({ draft: "SO-PT-1", doctype: "Sales Order" });
		expect(JSON.parse(args.payments)).toEqual([{ mode_of_payment: "Cash", amount: 1400000 }]);
	});

	it("shows a held payment of bills and prints the settled nota once recorded", async () => {
		const pelunasan = (extra = {}) =>
			sale({
				name: "ACC-PAY-0001",
				doctype: "Payment Entry",
				jenis: "pelunasan",
				invoices: [
					{ name: "ACC-PAY-0001", company: "PT", grand_total: 1000000, docstatus: 0 },
					{ name: "ACC-PAY-0002", company: "PT", grand_total: 500000, docstatus: 0 },
				],
				tagihan: [{ doctype: "Sales Invoice", name: "SINV-COD-1", allocated_amount: 1000000 }],
				...extra,
			});
		call.mockResolvedValue({ dibatalkan: true, invoices: ["ACC-PAY-0001"] });
		const wrapper = await open(pelunasan());
		expect(wrapper.text()).toContain("Pembayaran");
		expect(wrapper.find("[data-test=cek-tagihan]").text()).toContain("SINV-COD-1");
		expect(wrapper.text()).toContain("belum bisa dicetak ulang sebagai lunas");
		await button(wrapper, "Batalkan transaksi").trigger("click");
		await button(wrapper, "Ya, batalkan").trigger("click");
		await flushPromises();
		expect(call).toHaveBeenCalledWith("nextend.cek_bayar.batalkan", { draft: "ACC-PAY-0001", doctype: "Payment Entry" });

		const terbit = await open(pelunasan({ status: "terbit", keadaan: null, docstatus: 1, cek: [] }));
		await button(terbit, "Cetak nota").trigger("click");
		expect(terbit.emitted("print")[0]).toEqual([["SINV-COD-1"], "Sales Invoice"]);
	});
});
