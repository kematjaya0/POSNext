// @vitest-environment jsdom
import { flushPromises, mount } from "@vue/test-utils";
import { beforeEach, describe, expect, it, vi } from "vitest";

const call = vi.fn();
const showError = vi.fn();
const showSuccess = vi.fn();

vi.mock("@/utils/apiWrapper", () => ({ call: (...args) => call(...args) }));
vi.mock("@/utils/currency", () => ({
	formatCurrency: (value) => `Rp ${Number(value || 0).toLocaleString("id-ID")}`,
}));
vi.mock("@/composables/useToast", () => ({
	useToast: () => ({ showError, showSuccess }),
}));
vi.mock("frappe-ui", () => ({
	FeatherIcon: { template: "<span />" },
	Dialog: { template: "<div><slot name='body-content' /></div>" },
	Button: {
		props: ["disabled", "loading"],
		template: '<button :disabled="disabled" @click="$emit(\'click\')"><slot /></button>',
		emits: ["click"],
	},
}));
const PAYMENT = {
	payments: [
		{ mode_of_payment: "Tunai", amount: 500000 },
		{ mode_of_payment: "Transfer BCA", amount: 1500000 },
	],
	change_amount: 0,
	transfer: { nextend_transfer_per_tujuan: '[{"company":"PT Contoh"}]' },
};
vi.mock("@/components/sale/PaymentDialog.vue", () => ({
	default: {
		name: "PaymentDialog",
		props: ["modelValue", "grandTotal", "saleGroups", "fixedOrder", "targetDoctype", "company"],
		emits: ["payment-completed", "update:modelValue"],
		template: `<div v-if="modelValue" class="stub-payment" :data-doctype="targetDoctype" />`,
	},
}));
globalThis.__ = (s, args = []) => String(s).replace(/\{(\d+)\}/g, (_, i) => args[i]);

import AmbilPesananDialog from "@/components/sale/AmbilPesananDialog.vue";

const RINGKAS = {
	kode_grup: "SOG5-DRAFT",
	customer: "CUST-1",
	customer_name: "Toko Sinar",
	dibuat_oleh: "kt@uji.id",
	dibuat_oleh_nama: "Kepala Toko",
	transaction_date: "2026-12-28",
	delivery_date: "2026-12-30",
	po_no: "PO-9",
	total: 2000000,
	approval_status: null,
	alasan: null,
	boleh_batal: true,
};
const order = (name, company, abbr, total) => ({
	name,
	company,
	abbr,
	is_pkp: abbr === "PT" ? 1 : 0,
	discount_amount: 0,
	total_taxes_and_charges: 0,
	total,
	items: [{ item_code: "PAIL", item_name: "Pail", qty: 1, uom: "Nos", rate: total, amount: total }],
});
const DETAIL = {
	...RINGKAS,
	boleh_bayar: true,
	orders: [order("TXSO-1", "PT Contoh", "PT", 1665000), order("PJR-1", "CV Contoh", "CV", 335000)],
};

let jawaban;
function serve({ drafts = [RINGKAS], detail = DETAIL } = {}) {
	call.mockImplementation(async (method) => {
		if (method.endsWith("daftar_draft")) return drafts;
		if (method.endsWith("get_draft")) return detail;
		if (method.endsWith("daftar_pesanan_aktif")) return [];
		if (method.endsWith("bayar_draft")) {
			if (jawaban instanceof Error) throw jawaban;
			return jawaban;
		}
		if (method.endsWith("get_pesanan_grup")) return { kode_grup: "SOG5-DRAFT", orders: [] };
		return {};
	});
}
const t = (w, name) => w.find(`[data-test="${name}"]`);
const calls = (suffix) => call.mock.calls.filter(([method]) => method.endsWith(suffix));

async function open(props = {}) {
	const w = mount(AmbilPesananDialog, {
		props: { modelValue: false, posProfile: "Kasir", currency: "IDR", ...props },
		global: { mocks: { __: globalThis.__ } },
	});
	await w.setProps({ modelValue: true });
	await flushPromises();
	return w;
}
async function startPay(w) {
	await t(w, "dso-row").trigger("click");
	await flushPromises();
	await t(w, "dso-pay").trigger("click");
	await flushPromises();
	return w.findAllComponents({ name: "PaymentDialog" }).find((c) => c.props("fixedOrder"));
}
async function pay(w, data = PAYMENT) {
	const dialog = await startPay(w);
	dialog.vm.$emit("payment-completed", data);
	await flushPromises();
	return dialog;
}

beforeEach(() => {
	call.mockReset();
	showError.mockReset();
	showSuccess.mockReset();
	jawaban = {
		docstatus: 1,
		kode_grup: "SOG5-DRAFT",
		grand_total: 2000000,
		dibayar: 2000000,
		kembalian: 0,
		orders: [],
	};
	serve();
});

describe("Sales Order dialog: belum dibayar", () => {
	it("is titled Sales Order and opens on the unpaid tab with its count", async () => {
		const w = await open();
		expect(t(w, "tab-belum").text()).toContain("Belum dibayar (1)");
		expect(t(w, "tab-belum").attributes("aria-selected")).toBe("true");
		expect(t(w, "tab-siap").text()).toBe("Siap dibuat nota");
		expect(t(w, "dso-row").text()).toContain("Toko Sinar");
	});

	it("nothing unpaid: opens on the list that can be made into a nota", async () => {
		serve({ drafts: [] });
		const w = await open();
		expect(t(w, "tab-siap").attributes("aria-selected")).toBe("true");
	});

	it("opened on a code (kirim): shows the nota tab", async () => {
		await open({ initialKode: "SOG5-X" });
		expect(calls("get_pesanan_grup")).toHaveLength(1);
		expect(calls("daftar_draft")).toHaveLength(0);
	});

	it("an SPG has no unpaid tab and never asks for it", async () => {
		const w = await open({ drafts: false, tanpaBayar: true });
		expect(t(w, "tab-belum").exists()).toBe(false);
		expect(calls("daftar_draft")).toHaveLength(0);
	});

	it("Kepala Toko sees the unpaid tab but cannot take money", async () => {
		const w = await open({ tanpaBayar: true });
		await t(w, "dso-row").trigger("click");
		await flushPromises();
		expect(t(w, "dso-pay").exists()).toBe(false);
	});

	it("Bayar opens the payment with the saved PT and CV totals, date and PO", async () => {
		const w = await open();
		const dialog = await startPay(w);
		expect(dialog.props("targetDoctype")).toBe("Sales Order");
		expect(dialog.props("grandTotal")).toBe(2000000);
		expect(dialog.props("company")).toBe("PT Contoh");
		expect(dialog.props("saleGroups").map((g) => [g.company, g.amount])).toEqual([
			["PT Contoh", 1665000],
			["CV Contoh", 335000],
		]);
		expect(dialog.props("fixedOrder")).toEqual({ deliveryDate: "2026-12-30", poNo: "PO-9" });
	});

	it("sends one mixed payment with its transfer list, then offers the nota", async () => {
		const w = await open();
		const dialog = await pay(w);
		dialog.vm.$emit("payment-completed", PAYMENT);
		await flushPromises();
		expect(calls("bayar_draft")).toHaveLength(1);
		expect(calls("bayar_draft")[0][1]).toEqual({
			kode_grup: "SOG5-DRAFT",
			pos_profile: "Kasir",
			payments: PAYMENT.payments,
			transfer: JSON.stringify(PAYMENT.transfer),
			change_amount: 0,
		});
		expect(t(w, "draft-lunas").text()).toContain("SOG5-DRAFT sudah dibayar");
		await t(w, "draft-buat-nota").trigger("click");
		await flushPromises();
		expect(t(w, "tab-siap").exists()).toBe(false);
		expect(calls("get_pesanan_grup")[0][1]).toEqual({ kode_grup: "SOG5-DRAFT" });
	});

	it("shows the change to hand back", async () => {
		jawaban = { ...jawaban, dibayar: 2100000, kembalian: 100000 };
		const w = await open();
		await pay(w);
		expect(t(w, "draft-lunas").text()).toContain("Kembalian ke pelanggan");
		expect(t(w, "draft-lunas").text()).toContain("Rp 100.000");
	});

	it("a double click while saving sends one payment", async () => {
		const w = await open();
		const dialog = await startPay(w);
		dialog.vm.$emit("payment-completed", PAYMENT);
		dialog.vm.$emit("payment-completed", PAYMENT);
		await flushPromises();
		expect(calls("bayar_draft")).toHaveLength(1);
	});

	it("price needs approval again: no money recorded, message shown, no nota", async () => {
		jawaban = {
			requires_approval: true,
			docstatus: 0,
			message: "Uang belum dicatat, kembalikan ke pelanggan. Harga perlu disetujui.",
		};
		const w = await open();
		await pay(w);
		expect(t(w, "draft-ditahan").text()).toContain("Uang belum dicatat");
		expect(t(w, "draft-lunas").exists()).toBe(false);
		expect(t(w, "draft-buat-nota").exists()).toBe(false);
		expect(showSuccess).not.toHaveBeenCalled();
		expect(w.emitted("approval")).toBeUndefined();
	});

	it("waiting for treasury: handed to the held-payment screen", async () => {
		jawaban = { status: "menunggu_cek", docstatus: 0, kode_grup: "SOG5-DRAFT" };
		const w = await open();
		await pay(w);
		expect(w.emitted("menunggu")[0][0].status).toBe("menunggu_cek");
		expect(t(w, "draft-lunas").exists()).toBe(false);
	});

	it("a refusal is shown in full, without HTML", async () => {
		jawaban = Object.assign(new Error("x"), {
			messages: ["Stok <b>Pail</b> hanya 1, diminta 5."],
		});
		const w = await open();
		await pay(w);
		expect(t(w, "draft-gagal").text()).toBe("Stok Pail hanya 1, diminta 5.");
		expect(t(w, "draft-lunas").exists()).toBe(false);
	});
});

describe("Sales Order dialog: tanda terima", () => {
	const soLunas = (companies) =>
		companies.map((company, i) => ({ name: `SO-${i}`, company, docstatus: 1 }));
	const button = (w, label) => w.findAll("button").find((b) => b.text() === label);

	it("PT+CV: two choices, the panel stays open, and the sale is reported for auto print", async () => {
		jawaban = { ...jawaban, orders: soLunas(["PT Contoh", "CV Contoh"]) };
		const w = await open();
		await pay(w);
		expect(w.emitted("order-paid")[0]).toEqual([["SO-0", "SO-1"]]);
		expect(button(w, "Cetak tanda terima")).toBeUndefined();
		await button(w, "Cetak gabungan").trigger("click");
		await button(w, "Cetak terpisah").trigger("click");
		expect(w.emitted("print-order")).toEqual([
			[["SO-0", "SO-1"], "gabungan"],
			[["SO-0", "SO-1"], "terpisah"],
		]);
		expect(t(w, "draft-lunas").exists()).toBe(true);
	});

	it("one company: a single button", async () => {
		jawaban = { ...jawaban, orders: soLunas(["PT Contoh"]) };
		const w = await open();
		await pay(w);
		expect(button(w, "Cetak gabungan")).toBeUndefined();
		await button(w, "Cetak tanda terima").trigger("click");
		expect(w.emitted("print-order")[0]).toEqual([["SO-0"], "gabungan"]);
	});

	it("offline or printing: disabled, with the reason beside the buttons", async () => {
		jawaban = { ...jawaban, orders: soLunas(["PT Contoh"]) };
		const w = await open();
		await pay(w);
		await w.setProps({ offline: true });
		expect(button(w, "Cetak tanda terima").attributes("disabled")).toBeDefined();
		expect(t(w, "tanda-terima-alasan").text()).toContain("offline");
		await w.setProps({ offline: false, printing: true });
		expect(button(w, "Cetak tanda terima").attributes("disabled")).toBeDefined();
		expect(t(w, "tanda-terima-alasan").text()).toContain("Sedang menyiapkan");
	});

	it("an unissued result is not reported for auto print", async () => {
		jawaban = { ...jawaban, orders: [{ name: "SO-0", company: "PT Contoh", docstatus: 0 }] };
		const w = await open();
		await pay(w);
		expect(w.emitted("order-paid")).toBeUndefined();
	});

	it("reprint from the order detail, only once money was taken", async () => {
		const grup = (uang_muka) => ({
			kode_grup: "SOG5",
			orders: [
				{ name: "SO-PT", company: "PT Contoh", total: 100, uang_muka, sisa: 100 - uang_muka, items: [] },
				{ name: "SO-CV", company: "CV Contoh", total: 100, uang_muka, sisa: 100 - uang_muka, items: [] },
			],
		});
		let data = grup(50);
		call.mockImplementation(async (method) => (method.endsWith("get_pesanan_grup") ? data : []));
		const w = await open({ initialKode: "SOG5" });
		await button(w, "Cetak terpisah").trigger("click");
		expect(w.emitted("print-order")[0]).toEqual([["SO-PT", "SO-CV"], "terpisah"]);

		data = grup(0);
		const belum = await open({ initialKode: "SOG5" });
		expect(button(belum, "Cetak gabungan")).toBeUndefined();

		data = grup(50);
		const spg = await open({ initialKode: "SOG5", drafts: false, tanpaBayar: true });
		expect(button(spg, "Cetak gabungan")).toBeUndefined();
	});
});
