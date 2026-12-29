// @vitest-environment jsdom
import { flushPromises, mount } from "@vue/test-utils";
import { beforeEach, describe, expect, it, vi } from "vitest";

const call = vi.fn();
const toast = { showError: vi.fn(), showSuccess: vi.fn(), showWarning: vi.fn() };
vi.mock("@/utils/apiWrapper", () => ({ call: (...args) => call(...args) }));
vi.mock("@/composables/useToast", () => ({ useToast: () => toast }));
vi.mock("frappe-ui", () => ({
	Dialog: { template: "<div><slot name='body-content' /></div>" },
	Button: {
		props: ["disabled", "loading"],
		template: "<button :disabled=\"disabled\" @click=\"$emit('click')\"><slot /></button>",
		emits: ["click"],
	},
}));
globalThis.__ = (s, args = []) => String(s).replace(/\{(\d+)\}/g, (_, i) => args[i]);

import TransaksiMenungguDialog from "@/components/sale/TransaksiMenungguDialog.vue";

const row = (name, keadaan, extra = {}) => ({
	status: "menunggu_cek",
	keadaan,
	name,
	invoices: [{ name }],
	grand_total: 500000,
	customer_name: `Customer ${name}`,
	cek: [
		{
			transfer: `TRF-${name}`,
			keadaan,
			status: { ditolak: "Ditolak", gagal_terbit: "Diterima", menunggu: "Belum dicek" }[keadaan],
			nominal: 500000,
			nama_pengirim: "Ani",
			alasan: keadaan === "ditolak" ? "Nominal tidak cocok" : null,
			sejak: "2026-12-08 10:00:00",
		},
	],
	gagal_terbit: keadaan === "gagal_terbit" ? "Stok habis" : null,
	...extra,
});

let rows;
beforeEach(() => {
	rows = [row("SINV-1", "ditolak"), row("SINV-2", "gagal_terbit"), row("SINV-3", "menunggu")];
	call.mockReset();
	Object.values(toast).forEach((fn) => fn.mockReset());
	call.mockImplementation(async (method, args) => {
		if (method.endsWith("daftar_menunggu")) return { shift: "SHIFT-1", jumlah: rows.length, rows };
		if (method.endsWith("batalkan")) {
			rows = rows.filter((r) => r.name !== args.draft);
			return { dibatalkan: true, invoices: [args.draft] };
		}
		if (method.endsWith("terbitkan_ulang")) {
			rows = rows.filter((r) => r.name !== args.draft);
			return { status: "terbit", name: args.draft };
		}
	});
});

async function open(props = {}) {
	const wrapper = mount(TransaksiMenungguDialog, {
		props: { modelValue: false, posProfile: "Kasir", ...props },
		global: { mocks: { __: globalThis.__ } },
	});
	await wrapper.setProps({ modelValue: true });
	await flushPromises();
	return wrapper;
}
const rowsOf = (wrapper) => wrapper.findAll("[data-test=menunggu-row]");
const button = (el, text) => el.findAll("button").find((b) => b.text().trim() === text);

describe("TransaksiMenungguDialog", () => {
	it("lists the shift's held sales with state and reason", async () => {
		const wrapper = await open();
		expect(call).toHaveBeenCalledWith("nextend.cek_bayar.daftar_menunggu", { pos_profile: "Kasir" });
		const [ditolak, gagal, menunggu] = rowsOf(wrapper);
		expect(ditolak.text()).toContain("Ditolak");
		expect(ditolak.text()).toContain("Alasan: Nominal tidak cocok");
		expect(gagal.text()).toContain("Gagal terbit");
		expect(gagal.text()).toContain("Alasan: Stok habis");
		expect(menunggu.text()).toContain("Menunggu");
		expect(menunggu.text()).toContain("dari Ani");
		expect(wrapper.emitted("changed")[0][0].jumlah).toBe(3);
	});

	it("offers the actions that fit each state", async () => {
		const [ditolak, gagal, menunggu] = rowsOf(await open());
		expect(button(ditolak, "Ganti pembayaran")).toBeTruthy();
		expect(button(ditolak, "Batalkan")).toBeTruthy();
		expect(button(gagal, "Terbitkan ulang")).toBeTruthy();
		expect(button(gagal, "Batalkan")).toBeTruthy();
		expect(button(menunggu, "Batalkan")).toBeTruthy();
		expect(button(menunggu, "Ganti pembayaran")).toBeUndefined();
	});

	it("opens the detail on the payment form for Ganti cara bayar", async () => {
		const wrapper = await open();
		await button(rowsOf(wrapper)[0], "Ganti pembayaran").trigger("click");
		const [info, opts] = wrapper.emitted("open")[0];
		expect(info.name).toBe("SINV-1");
		expect(opts).toEqual({ ganti: true });
	});

	it("cancels after confirmation and reloads", async () => {
		const wrapper = await open();
		await button(rowsOf(wrapper)[2], "Batalkan").trigger("click");
		expect(call).not.toHaveBeenCalledWith("nextend.cek_bayar.batalkan", expect.anything());
		await button(rowsOf(wrapper)[2], "Ya, batalkan").trigger("click");
		await flushPromises();
		expect(call).toHaveBeenCalledWith("nextend.cek_bayar.batalkan", { draft: "SINV-3" });
		expect(rowsOf(wrapper)).toHaveLength(2);
	});

	it("reissues a failed nota and reports it", async () => {
		const wrapper = await open();
		await button(rowsOf(wrapper)[1], "Terbitkan ulang").trigger("click");
		await flushPromises();
		expect(call).toHaveBeenCalledWith("nextend.cek_bayar.terbitkan_ulang", { draft: "SINV-2" });
		expect(wrapper.emitted("terbit")[0][0].name).toBe("SINV-2");
		expect(toast.showSuccess).toHaveBeenCalled();
		expect(rowsOf(wrapper)).toHaveLength(2);
	});

	it("says so when nothing is waiting", async () => {
		rows = [];
		const wrapper = await open();
		expect(wrapper.text()).toContain("Tidak ada transaksi yang menunggu");
	});

	it("does not call the server offline and says why", async () => {
		const wrapper = await open({ offline: true });
		expect(call).not.toHaveBeenCalled();
		expect(wrapper.text()).toContain("POS sedang offline");
	});

	it("reloads when the parent signals a treasury event", async () => {
		const wrapper = await open();
		call.mockClear();
		await wrapper.setProps({ reloadKey: 1 });
		await flushPromises();
		expect(call).toHaveBeenCalledWith("nextend.cek_bayar.daftar_menunggu", { pos_profile: "Kasir" });
	});

	it("lists held orders and payments of bills with their kind, acting on the right doctype", async () => {
		rows = [
			row("SO-PT-1", "menunggu", { doctype: "Sales Order", jenis: "pesanan", invoices: [{ name: "SO-PT-1" }, { name: "SO-CV-1" }] }),
			row("ACC-PAY-1", "gagal_terbit", { doctype: "Payment Entry", jenis: "pelunasan" }),
		];
		const wrapper = await open();
		const [order, payment] = rowsOf(wrapper);
		expect(order.find("[data-test=menunggu-jenis]").text()).toBe("Pesanan");
		expect(order.text()).toContain("SO-PT-1 + SO-CV-1");
		expect(payment.find("[data-test=menunggu-jenis]").text()).toBe("Pembayaran");

		await button(order, "Batalkan").trigger("click");
		expect(order.text()).toContain("Pesanan draftnya dihapus");
		await button(order, "Ya, batalkan").trigger("click");
		await flushPromises();
		expect(call).toHaveBeenCalledWith("nextend.cek_bayar.batalkan", { draft: "SO-PT-1", doctype: "Sales Order" });

		await button(rowsOf(wrapper)[0], "Terbitkan ulang").trigger("click");
		await flushPromises();
		expect(call).toHaveBeenCalledWith("nextend.cek_bayar.terbitkan_ulang", { draft: "ACC-PAY-1", doctype: "Payment Entry" });
	});

	it("cancelling a failed-to-issue sale explains what happens to the accepted money", async () => {
		const wrapper = await open();
		call.mockImplementationOnce(async () => ({
			dibatalkan: true,
			invoices: ["SINV-2"],
			message: "Transaksi dibatalkan. Uang transfer Rp 500.000 sudah diterima treasury.",
		}));
		const gagal = rowsOf(wrapper)[1];
		await button(gagal, "Batalkan").trigger("click");
		const info = wrapper.find('[data-test="batal-diterima"]');
		expect(info.text()).toContain("Kepala Toko memilih dikembalikan");
		await button(rowsOf(wrapper)[1], "Ya, batalkan").trigger("click");
		await flushPromises();
		expect(call).toHaveBeenCalledWith("nextend.cek_bayar.batalkan", { draft: "SINV-2" });
		expect(toast.showWarning).toHaveBeenCalledWith(expect.stringContaining("sudah diterima treasury"));
	});

	it("a Kepala Toko Sales Order goes back to unpaid: message shown, lists load again", async () => {
		const { draftSoTick } = await import("@/utils/draftSo");
		const wrapper = await open();
		const before = draftSoTick.value;
		call.mockImplementationOnce(async () => ({
			dibatalkan: true,
			belum_dibayar: true,
			invoices: ["SINV-3"],
			message: "Sales Order kembali belum dibayar. Kembalikan tunai Rp 500.000.",
		}));
		await button(rowsOf(wrapper)[2], "Batalkan").trigger("click");
		await button(rowsOf(wrapper)[2], "Ya, batalkan").trigger("click");
		await flushPromises();
		expect(toast.showWarning).toHaveBeenCalledWith(expect.stringContaining("belum dibayar"));
		expect(draftSoTick.value).toBe(before + 1);
	});
});
