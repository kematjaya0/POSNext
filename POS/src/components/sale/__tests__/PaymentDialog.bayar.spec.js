// @vitest-environment jsdom
import { flushPromises, mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import { beforeEach, describe, expect, it, vi } from "vitest";

const METHODS = [
	{ mode_of_payment: "Tunai", type: "Cash", default: 1 },
	{ mode_of_payment: "Transfer BCA", type: "Bank" },
	{ mode_of_payment: "QRIS", type: "Bank" },
	{ mode_of_payment: "Kartu Debit", type: "Bank" },
	{ mode_of_payment: "Kartu Kredit", type: "Bank" },
	{ mode_of_payment: "Cheque", type: "Bank" },
];
const SETUP = {
	modes: ["Transfer BCA"],
	perlu_cek: ["Transfer BCA"],
	today: "2026-12-18",
	rekening_mode: {
		"Transfer BCA": {
			"PT Contoh": { name: "PT-BCA", bank: "BCA", nomor: "111", atas_nama: "PT Contoh" },
			"CV Contoh": { name: "CV-BCA", bank: "BCA", nomor: "222", atas_nama: "CV Contoh" },
		},
	},
};
// QRIS and debit have a company account too: they ride the same rows as a transfer.
const SETUP_RUTE = {
	...SETUP,
	rute_modes: ["QRIS", "Kartu Debit"],
	rute_company: { QRIS: ["CV Contoh"], "Kartu Debit": ["PT Contoh", "CV Contoh"] },
	rekening_mode: { ...SETUP.rekening_mode, QRIS: { "CV Contoh": null }, "Kartu Debit": {} },
};
const BILLS = [
	{ company: "PT Contoh", amount: 1665000 },
	{ company: "CV Contoh", amount: 335000 },
];
const { call } = vi.hoisted(() => ({ call: vi.fn(async () => ({})) }));
vi.mock("frappe-ui", () => ({
	Dialog: { template: "<div><slot name='body-content' /><slot name='body' /></div>" },
	FeatherIcon: { template: "<i />" },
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
const rows = (w) => w.findAll("[data-test='pay-row']");
const amounts = (w) => w.findAll("[data-test='pay-amount']").map((a) => a.element.value);
const add = async (w, key) => {
	await w.find(`[data-add='${key}']`).trigger("click");
	await flushPromises();
};
const typeAmount = async (w, index, value) => {
	await w.findAll("[data-test='pay-amount']")[index].setValue(value);
	await flushPromises();
};

async function open({ named = true, props = {}, split = true, setup = SETUP } = {}) {
	call.mockImplementation(async (method) => {
		if (method.endsWith("get_kasir_setup")) return setup;
		if (method.endsWith("info_faktur")) {
			return { pkp: true, pkp_companies: ["PT Contoh"], customer: { umum: !named } };
		}
		return {};
	});
	setActivePinia(createPinia());
	window.innerWidth = 1366;
	document.body.classList.remove("pos-mobile-ui");
	const w = mount(PaymentDialog, {
		props: {
			modelValue: false,
			grandTotal: 2000000,
			subtotal: 2000000,
			posProfile: "UJI",
			company: "PT Contoh",
			currency: "IDR",
			customer: named ? "Budi" : "",
			items: [{ item_code: "A", qty: 1 }],
			orderedTransferBills: split ? BILLS : null,
			allowCustomerCreditPayment: true,
			...props,
		},
		global: { mocks: { __: globalThis.__ }, stubs: { DeliveryAddressFields: true } },
		attachTo: document.body,
	});
	await flushPromises();
	await w.setProps({ modelValue: true });
	await flushPromises();
	return w;
}

beforeEach(() => {
	call.mockClear();
	localStorage.removeItem("nextend_transfer_setup");
});

describe("Bayar step: nota cards and method buttons", () => {
	it("shows a card per nota with PPN label, amount and what is owed", async () => {
		const w = await open();
		const cards = w.findAll("[data-test='pay-nota']");
		expect(cards).toHaveLength(2);
		expect(cards[0].text()).toContain("PT Contoh");
		expect(cards[0].text()).toContain("dengan PPN");
		expect(cards[0].text()).toContain("Rp1.665.000");
		expect(cards[0].text()).toContain("Kurang Rp1.665.000");
		expect(cards[1].text()).toContain("tanpa PPN");
		expect(t(w, "pay-kurang").text()).toBe("Rp2.000.000");
	});

	it("offers Tunai, Transfer, QRIS and Kartu debit; Cheque stays out; the rest is under Lainnya", async () => {
		const w = await open();
		const keys = w.findAll("[data-test='pay-methods'] [data-add]").map((b) => b.attributes("data-add"));
		expect(keys).toEqual(["tunai", "transfer", "qris", "debit"]);
		await t(w, "pay-lainnya").trigger("click");
		const more = t(w, "pay-more").text();
		expect(more).toContain("Kartu Kredit");
		expect(more).not.toContain("Cheque");
		expect(more).not.toContain("Bayar tempo");
	});

	it("offers Bayar tempo under Lainnya only when the profile allows credit", async () => {
		const w = await open({ props: { allowCreditSale: true } });
		await t(w, "pay-lainnya").trigger("click");
		expect(t(w, "pay-tempo").exists()).toBe(true);
	});

	it("a walk-in customer has no saldo button; a named customer with credit has", async () => {
		const named = await open();
		named.vm.customerCredit = [{ credit_origin: "RET-1", available_credit: 550000, company: "CV Contoh" }];
		await flushPromises();
		expect(named.find("[data-add='saldo']").text()).toContain("Rp550.000");
		const walkIn = await open({ named: false, split: false, props: { grandTotal: 87000 } });
		expect(walkIn.find("[data-add='saldo']").exists()).toBe(false);
	});
});

describe("Bayar step: rows", () => {
	it("+ Tunai adds one cash row with everything that is owed and the quick buttons", async () => {
		const w = await open();
		await add(w, "tunai");
		expect(rows(w)).toHaveLength(1);
		expect(amounts(w)).toEqual(["2.000.000"]);
		expect(t(w, "pay-cash-text").text()).toContain("Menutup");
		expect(w.findAll("[data-test='pay-quick']").map((b) => b.text())).toEqual([
			"Uang pas",
			"50rb",
			"100rb",
			"200rb",
		]);
		expect(t(w, "pay-kurang").exists()).toBe(false);
		expect(w.vm.paymentEntries.map((e) => [e.mode_of_payment, e.amount])).toEqual([["Tunai", 2000000]]);
	});

	it("+ Transfer adds one row per nota still owed, with the account and the shortfall", async () => {
		const w = await open();
		await add(w, "transfer");
		expect(rows(w)).toHaveLength(2);
		expect(amounts(w)).toEqual(["1.665.000", "335.000"]);
		const text = t(w, "pay-rows").text();
		expect(text).toContain("BCA 111");
		expect(text).toContain("BCA 222");
		expect(t(w, "pay-cek").text()).toContain("Dicek treasury (2 baris)");
		expect(t(w, "pay-complete").text()).toBe("Simpan dan tunggu treasury");
		expect(t(w, "pay-complete").attributes("disabled")).toBeUndefined();
	});

	it("typing an amount formats the thousands and updates the cards", async () => {
		const w = await open();
		await add(w, "tunai");
		await typeAmount(w, 0, "1000000");
		expect(amounts(w)).toEqual(["1.000.000"]);
		expect(t(w, "pay-kurang").text()).toBe("Rp1.000.000");
		expect(t(w, "pay-paid").text()).toBe("Rp1.000.000");
	});

	it("uses the transfer mode the profile has, not another global transfer mode", async () => {
		const original = METHODS.splice(0, METHODS.length);
		METHODS.push(
			{ mode_of_payment: "Tunai", type: "Cash", default: 1 },
			{ mode_of_payment: "Transfer Bank BCA (JB)", type: "Bank" },
			{ mode_of_payment: "QRIS", type: "Bank" }
		);
		try {
			const jb = { name: "PT-JB", bank: "BCA", nomor: "999", atas_nama: "PT Contoh (Jember)" };
			const setup = {
				modes: ["Transfer Bank BCA", "Transfer Bank BCA (JB)"],
				perlu_cek: ["Transfer Bank BCA", "Transfer Bank BCA (JB)"],
				today: "2026-12-18",
				rekening_mode: {
					"Transfer Bank BCA": {
						"PT Contoh": { name: "PT-BCA", bank: "BCA", nomor: "111", atas_nama: "PT Contoh" },
					},
					"Transfer Bank BCA (JB)": { "PT Contoh": jb },
				},
			};
			const w = await open({ split: false, setup });
			await add(w, "transfer");
			expect(w.vm.transferRows.map((r) => [r.company, r.mode, r.amount])).toEqual([
				["PT Contoh", "Transfer Bank BCA (JB)", 2000000],
			]);
			expect(w.vm.paymentEntries.map((e) => [e.mode_of_payment, e.amount])).toEqual([
				["Transfer Bank BCA (JB)", 2000000],
			]);
			expect(t(w, "pay-complete").text()).toBe("Simpan dan tunggu treasury");
			expect(t(w, "pay-complete").attributes("disabled")).toBeUndefined();
			await t(w, "pay-complete").trigger("click");
			await flushPromises();
			const sent = w.emitted("payment-completed")[0][0];
			expect(JSON.parse(sent.transfer.nextend_transfer_per_tujuan)).toMatchObject([
				{ company: "PT Contoh", mode: "Transfer Bank BCA (JB)", amount: 2000000 },
			]);
		} finally {
			METHODS.splice(0, METHODS.length, ...original);
		}
	});

	it("excess of the PT transfer: change out of the PT drawer is paid as cash into the CV nota", async () => {
		const w = await open();
		await add(w, "transfer");
		await w.findAll("[data-test='pay-remove']")[1].trigger("click");
		await flushPromises();
		expect(amounts(w)).toEqual(["2.000.000"]);
		expect(t(w, "pay-rows").text()).toContain(
			"Transfer masuk ke rekening PT Rp2.000.000. Nota PT Rp1.665.000, nota CV Rp335.000 dibayar tunai dari laci."
		);
		expect(t(w, "pay-rows").text()).not.toContain("hutang");
		expect(w.findAll("[data-test='pay-nota']")[1].text()).toContain("tunai dari kembalian rekening PT Contoh");
		expect(t(w, "pay-pindah").text()).toContain("tunai nota CV Contoh");
		expect(t(w, "pay-pindah").text()).toContain("Rp335.000");
	});

	it("C14 + C13: an excess on the PT transfer is always cash change, with no tick", async () => {
		const w = await open();
		await add(w, "transfer");
		await w.findAll("[data-test='pay-remove']")[1].trigger("click");
		await typeAmount(w, 0, "2050000");
		expect(t(w, "pay-kembali").exists()).toBe(false);
		expect(w.text()).toContain("kembalian pelanggan Rp50.000");
		expect(t(w, "pay-kembalian").text()).toBe("Rp50.000");
		await t(w, "pay-complete").trigger("click");
		await flushPromises();
		const [entry] = JSON.parse(w.emitted("payment-completed")[0][0].transfer.nextend_transfer_per_tujuan);
		expect(entry).toMatchObject({ company: "PT Contoh", amount: 2050000 });
		expect(entry).not.toHaveProperty("kembalian_tunai");
	});

	it("two transfers to the same account", async () => {
		const w = await open();
		await add(w, "transfer");
		await typeAmount(w, 0, "1000000");
		await add(w, "transfer");
		expect(amounts(w)).toEqual(["1.000.000", "335.000", "665.000"]);
		await t(w, "pay-complete").trigger("click");
		await flushPromises();
		const entries = JSON.parse(w.emitted("payment-completed")[0][0].transfer.nextend_transfer_per_tujuan);
		expect(entries.map((e) => [e.company, e.amount])).toEqual([
			["PT Contoh", 1000000],
			["CV Contoh", 335000],
			["PT Contoh", 665000],
		]);
	});

	it("customer credit pays first and shrinks the transfer", async () => {
		const w = await open();
		w.vm.customerCredit = [
			{ credit_origin: "RET-CV", available_credit: 500000, company: "CV Contoh" },
			{ credit_origin: "RET-PT", available_credit: 50000, company: "PT Contoh" },
		];
		await flushPromises();
		await add(w, "transfer");
		await add(w, "saldo");
		expect(w.find("[data-add='saldo']").exists()).toBe(false);
		expect(rows(w)[0].attributes("data-kind")).toBe("saldo");
		expect(amounts(w)[0]).toBe("550.000");
		expect(t(w, "pay-rows").text()).toContain("Dipakai untuk nota PT Contoh Rp215.000 + nota CV Contoh Rp335.000");
		expect(t(w, "pay-kurang").exists()).toBe(false);
		const credit = w.vm.paymentEntries.find((e) => e.is_customer_credit);
		expect(credit.amount).toBe(550000);
		expect(w.vm.totalPaid).toBe(2000000);
		await t(w, "pay-complete").trigger("click");
		await flushPromises();
		const sent = w.emitted("payment-completed")[0][0];
		expect(sent.payments.map((p) => [p.mode_of_payment, p.amount])).toEqual([
			["Customer Credit", 550000],
			["Transfer BCA", 1450000],
		]);
	});

	it("a Sales Order refuses a second mode of payment", async () => {
		const w = await open({ props: { targetDoctype: "Sales Order", singleModeOfPayment: true } });
		await add(w, "tunai");
		await typeAmount(w, 0, "1000000");
		await add(w, "transfer");
		expect(rows(w)).toHaveLength(1);
		expect(t(w, "pay-messages").text()).toContain("hanya satu metode bayar");
	});
});

describe("Bayar step: jam transfer", () => {
	it("shows Jam transfer pre-filled with the default time and sends the cashier's edit", async () => {
		vi.useFakeTimers({ toFake: ["Date"] });
		let w;
		try {
			vi.setSystemTime(new Date(2026, 11, 23, 9, 5));
			w = await open();
			vi.setSystemTime(new Date(2026, 11, 23, 9, 12));
			await add(w, "transfer");
			const jams = w.findAll("[data-test='pay-jam']");
			expect(jams).toHaveLength(2);
			expect(jams.map((input) => input.element.value)).toEqual(["09:12", "09:12"]);

			await jams[0].setValue("08:40");
			await t(w, "pay-complete").trigger("click");
			await flushPromises();
			const entries = JSON.parse(w.emitted("payment-completed")[0][0].transfer.nextend_transfer_per_tujuan);
			expect(entries.map((entry) => entry.jam)).toEqual(["08:40", "09:12"]);
		} finally {
			w?.unmount();
			vi.useRealTimers();
		}
	});

	it("shows pemilik rekening, tanggal transfer, jam, and proof, and sends the edits", async () => {
		const w = await open();
		await add(w, "transfer");
		const senders = w.findAll("[data-test='pay-sender']");
		const dates = w.findAll("[data-test='pay-date']");
		expect(senders).toHaveLength(2);
		expect(senders[0].attributes("placeholder")).toBe("Budi");
		expect(dates.map((input) => input.element.value)).toEqual(["2026-12-18", "2026-12-18"]);
		expect(w.findAll("[data-test='pay-jam']")).toHaveLength(2);
		const proofs = w.findAll("[data-test='pay-proof']");
		expect(proofs).toHaveLength(2);
		expect(proofs[0].text()).toBe("Foto bukti");

		await senders[0].setValue("Siti");
		await dates[0].setValue("2026-12-17");
		await w.findAll("[data-test='pay-jam']")[0].setValue("10:30");
		await t(w, "pay-complete").trigger("click");
		await flushPromises();
		const entries = JSON.parse(w.emitted("payment-completed")[0][0].transfer.nextend_transfer_per_tujuan);
		expect(entries[0]).toMatchObject({ pengirim: "Siti", tanggal: "2026-12-17", jam: "10:30" });
		expect(entries[1]).toMatchObject({ pengirim: "Budi", tanggal: "2026-12-18" });
	});

	it("plain QRIS / debit rows do not show transfer details", async () => {
		const w = await open({ setup: SETUP_RUTE });
		await add(w, "qris");
		expect(w.find("[data-test='pay-jam']").exists()).toBe(false);
		await typeAmount(w, 0, "100000");
		await add(w, "transfer");
		expect(w.find("[data-test='pay-plain-text']").exists()).toBe(true);
		expect(w.findAll("[data-test='pay-jam']").length).toBeGreaterThan(0);
		for (const row of w.findAll("[data-test='pay-row']")) {
			if (row.attributes("data-kind") !== "transfer") continue;
			const isPlain = row.find("[data-test='pay-plain-text']").exists();
			expect(row.find("[data-test='pay-jam']").exists()).toBe(!isPlain);
			expect(row.find("[data-test='pay-sender']").exists()).toBe(!isPlain);
			expect(row.find("[data-test='pay-date']").exists()).toBe(!isPlain);
		}
	});
});

describe("Bayar step: the pay button says why it waits", () => {
	it("while something is still owed", async () => {
		const w = await open();
		await add(w, "tunai");
		await typeAmount(w, 0, "1500000");
		expect(t(w, "pay-complete").attributes("disabled")).toBeDefined();
		expect(t(w, "pay-messages").text()).toContain("Masih kurang Rp500.000");
	});

	it("says Bayar dan cetak 2 struk when paid in cash", async () => {
		const w = await open();
		await add(w, "tunai");
		expect(t(w, "pay-complete").text()).toBe("Bayar dan cetak 2 struk");
		expect(t(w, "pay-complete").attributes("disabled")).toBeUndefined();
	});

	it("while an earlier step is incomplete, with a button that opens it", async () => {
		const w = await open({
			props: { allowDelivery: true, orderDelivery: { alamat: "", jalur: "Pusat", catatan: "" } },
		});
		expect(w.find("[role='tab'][aria-selected='true']").attributes("data-step")).toBe("pengiriman");
		await w.find("[data-step='bayar']").trigger("click");
		await add(w, "tunai");
		expect(t(w, "pay-complete").attributes("disabled")).toBeDefined();
		const fix = w.find("[data-test='pay-messages'] button");
		expect(fix.text()).toBe("Buka Pengiriman");
		await fix.trigger("click");
		expect(w.find("[role='tab'][aria-selected='true']").attributes("data-step")).toBe("pengiriman");
	});

	it("a walk-in sale in cash needs no proof and pays at once", async () => {
		const w = await open({ named: false, split: false, props: { grandTotal: 87000, subtotal: 87000 } });
		await add(w, "tunai");
		expect(t(w, "pay-complete").text()).toBe("Bayar dan cetak struk");
		await t(w, "pay-complete").trigger("click");
		await flushPromises();
		expect(w.emitted("payment-completed")[0][0].payments).toEqual([
			expect.objectContaining({ mode_of_payment: "Tunai", amount: 87000 }),
		]);
	});
});

describe("Bayar step: QRIS and debit rows tied to a company", () => {
	it("a QRIS row goes to the only company that has a QRIS account and pays everything owed", async () => {
		const w = await open({ setup: SETUP_RUTE });
		await add(w, "qris");
		expect(rows(w)).toHaveLength(1);
		expect(amounts(w)).toEqual(["2.000.000"]);
		expect(t(w, "pay-plain-text").text()).toContain("CV Contoh");
		expect(t(w, "pay-rows").text()).toContain("QRIS masuk ke rekening CV Rp2.000.000. Nota CV Rp335.000, nota PT Rp1.665.000");
		expect(t(w, "pay-proof").exists()).toBe(false);
	});

	it("QRIS is not held for treasury while a flagged transfer is", async () => {
		const w = await open({ setup: SETUP_RUTE });
		await add(w, "qris");
		await t(w, "pay-complete").trigger("click");
		await flushPromises();
		const [entry] = JSON.parse(w.emitted("payment-completed")[0][0].transfer.nextend_transfer_per_tujuan);
		expect(entry).toMatchObject({ company: "CV Contoh", mode: "QRIS", amount: 2000000 });
		expect(w.find("[data-test='pay-cek']").exists()).toBe(false);
	});

	it("a debit row is added per nota with its own company when the mode has an account in both", async () => {
		const w = await open({ setup: SETUP_RUTE });
		await add(w, "debit");
		expect(rows(w)).toHaveLength(2);
		expect(amounts(w)).toEqual(["1.665.000", "335.000"]);
	});

	it("an old cached setup without rute_modes keeps QRIS as a plain row", async () => {
		const w = await open();
		await add(w, "qris");
		expect(t(w, "pay-plain-text").exists()).toBe(false);
		expect(w.find("[data-test='pay-cash-text']").exists()).toBe(true);
	});
});
