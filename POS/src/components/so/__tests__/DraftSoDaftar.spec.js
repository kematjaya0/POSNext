// @vitest-environment jsdom
import { flushPromises, mount } from "@vue/test-utils";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { call } = vi.hoisted(() => ({ call: vi.fn() }));
vi.mock("@/utils/apiWrapper", () => ({ call }));
vi.mock("@/composables/useToast", () => ({ useToast: () => ({ showSuccess: vi.fn() }) }));
vi.hoisted(() => {
	globalThis.__ = (s, args = []) => String(s).replace(/\{(\d+)\}/g, (_, i) => args[i]);
});

import DraftSoDaftar from "@/components/so/DraftSoDaftar.vue";
import { draftInvoice, draftSoChanged, serverMessage } from "@/utils/draftSo";

const ROW = {
	kode_grup: "SOG-1",
	customer_name: "Andi",
	dibuat_oleh_nama: "Budi",
	delivery_date: "2026-12-30",
	total: 150000,
	approval_status: null,
	alasan: null,
	boleh_batal: true,
};
const DETAIL = {
	...ROW,
	boleh_bayar: true,
	orders: [
		{
			name: "SO-1",
			company: "PT",
			abbr: "MJP",
			total: 100000,
			items: [{ item_name: "Cat A", qty: 2, uom: "Nos", rate: 50000, amount: 100000 }],
		},
		{
			name: "SO-2",
			company: "CV",
			abbr: "BISC",
			total: 50000,
			items: [{ item_name: "Kuas", qty: 1, uom: "Nos", rate: 50000, amount: 50000 }],
		},
	],
};
let list;
let detail;
const answers = {
	daftar_draft: () => list,
	get_draft: () => detail,
	batalkan_draft: () => ({ dibatalkan: true }),
};
beforeEach(() => {
	list = [ROW];
	detail = DETAIL;
	call.mockReset().mockImplementation(async (method) => answers[method.split(".").at(-1)]());
});

async function mountList(props = {}) {
	const w = mount(DraftSoDaftar, {
		props: { posProfile: "POS", canPay: true, ...props },
		global: { mocks: { __: globalThis.__ } },
	});
	await flushPromises();
	return w;
}
const t = (w, name) => w.find(`[data-test="${name}"]`);
async function openDetail(w) {
	await t(w, "dso-row").trigger("click");
	await flushPromises();
}

describe("DraftSoDaftar", () => {
	it("lists the drafts, then one order per company with the total", async () => {
		const w = await mountList();
		expect(t(w, "dso-row").text()).toContain("Andi");
		expect(t(w, "dso-row").text()).toContain("30-12-2026");
		expect(w.emitted("count")[0]).toEqual([1]);
		await openDetail(w);
		expect(w.findAll('[data-test="dso-order"]')).toHaveLength(2);
		expect(t(w, "dso-total").text()).toContain("150,000");
		await t(w, "dso-pay").trigger("click");
		expect(w.emitted("bayar")[0][0].kode_grup).toBe("SOG-1");
	});

	it("says there is nothing to pay", async () => {
		list = [];
		const w = await mountList();
		expect(t(w, "dso-empty").exists()).toBe(true);
	});

	it.each(["Pending", "Rejected"])("%s approval: Bayar is off and says why", async (status) => {
		list = [{ ...ROW, approval_status: status }];
		detail = { ...DETAIL, approval_status: status, alasan: "Menunggu harga", boleh_bayar: false };
		const w = await mountList();
		expect(t(w, "dso-row").text()).toContain(
			status === "Pending" ? "Menunggu persetujuan" : "Ditolak"
		);
		await openDetail(w);
		expect(t(w, "dso-pay").attributes("disabled")).toBeDefined();
		expect(t(w, "dso-pay-reason").text()).toBe("Menunggu harga");
	});

	it("the Kepala Toko has no Bayar button", async () => {
		const w = await mountList({ canPay: false });
		await openDetail(w);
		expect(t(w, "dso-pay").exists()).toBe(false);
		expect(w.text()).toContain("Minta pelanggan membayar di kasir.");
	});

	it("cancelling needs a reason and is sent once", async () => {
		const w = await mountList();
		await openDetail(w);
		await t(w, "dso-cancel").trigger("click");
		expect(t(w, "dso-cancel-confirm").attributes("disabled")).toBeDefined();
		await w.find("textarea").setValue(" salah barang ");
		list = [];
		t(w, "dso-cancel-confirm").element.click();
		t(w, "dso-cancel-confirm").element.click();
		await flushPromises();
		const sent = call.mock.calls.filter(([m]) => m.endsWith("batalkan_draft"));
		expect(sent).toEqual([
			["nextend.penjualan_grup.draft_so.batalkan_draft", { kode_grup: "SOG-1", alasan: "salah barang" }],
		]);
		expect(t(w, "dso-empty").exists()).toBe(true);
	});

	it("someone who may not cancel sees why", async () => {
		detail = { ...DETAIL, boleh_batal: false };
		const w = await mountList();
		await openDetail(w);
		expect(t(w, "dso-cancel").attributes("disabled")).toBeDefined();
		expect(w.text()).toContain("Anda tidak bisa membatalkan Sales Order ini.");
	});

	it("shows the server's refusal in full, without HTML", async () => {
		const w = await mountList();
		call.mockRejectedValueOnce({ messages: ["Sales Order <b>SOG-1</b> sudah tidak ada."] });
		await openDetail(w);
		expect(t(w, "dso-error").text()).toBe("Sales Order SOG-1 sudah tidak ada.");
	});

	it("offline: no request, only the reason", async () => {
		const w = await mountList({ offline: true });
		expect(call).not.toHaveBeenCalled();
		expect(t(w, "dso-offline").exists()).toBe(true);
	});

	it("loads again after a change, closing an order that is gone", async () => {
		const w = await mountList();
		await openDetail(w);
		list = [];
		draftSoChanged();
		await flushPromises();
		expect(t(w, "dso-empty").exists()).toBe(true);
	});
});

describe("draftInvoice", () => {
	const cart = (expected) => ({
		invoiceItems: [{ item_code: "A" }],
		additionalDiscount: 5000,
		appliedCoupon: null,
		formatItemsForSubmission: (items) => items.map((i) => ({ ...i, qty: 2 })),
		getExpectedAllocation: () => expected,
	});

	it("is the cashier's Sales Order payload without shift or payments", () => {
		const invoice = draftInvoice({
			cart: cart([["A", "W", 2]]),
			posProfile: "POS",
			customer: "Andi",
			delivery: { delivery_date: "2026-12-30", po_no: "PO-1" },
		});
		expect(invoice).toMatchObject({
			doctype: "Sales Order",
			pos_profile: "POS",
			customer: "Andi",
			items: [{ item_code: "A", qty: 2 }],
			discount_amount: 5000,
			delivery_date: "2026-12-30",
			po_no: "PO-1",
			expected_allocation: [["A", "W", 2]],
		});
		expect(invoice).not.toHaveProperty("payments");
		expect(invoice).not.toHaveProperty("posa_pos_opening_shift");
	});

	it("serverMessage falls back when there is none", () => {
		expect(serverMessage({}, "Gagal")).toBe("Gagal");
	});
});
