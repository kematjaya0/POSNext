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
const { call, showWarning, settings } = vi.hoisted(() => ({
	call: vi.fn(async () => ({})),
	showWarning: vi.fn(),
	settings: { exact: false },
}));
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
	useToast: () => ({ showWarning, showInfo: vi.fn(), showError: vi.fn() }),
}));
globalThis.__ = (s, args = []) => String(s).replace(/\{(\d+)\}/g, (_, i) => args[i]);

vi.mock("@/stores/posSettings", async (original) => {
	const real = await original();
	return {
		...real,
		usePOSSettingsStore: () => {
			const store = real.usePOSSettingsStore();
			store.settings.use_exact_amount = settings.exact ? 1 : 0;
			return store;
		},
	};
});

import PaymentDialog from "@/components/sale/PaymentDialog.vue";
import { groupPosOrderRows } from "@/utils/posOrderLines";
import { previewSaleSplit } from "@/utils/saleSplit";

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

async function open({ named = true, props = {}, split = true, setup = SETUP, phone = false } = {}) {
	call.mockImplementation(async (method) => {
		if (method.endsWith("get_kasir_setup")) return setup;
		if (method.endsWith("info_faktur")) {
			return { pkp: true, pkp_companies: ["PT Contoh"], customer: { umum: !named } };
		}
		return {};
	});
	setActivePinia(createPinia());
	window.innerWidth = phone ? 390 : 1366;
	document.body.classList.toggle("pos-mobile-ui", phone);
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

// Only the CV has an account for QRIS / Transfer CV in these setups
const HANYA_CV = {
	...SETUP,
	rekening_mode: { "Transfer BCA": { "CV Contoh": SETUP.rekening_mode["Transfer BCA"]["CV Contoh"] } },
};
const SATU_PT = [{ company: "PT Contoh", abbr: "PT", amount: 2000000, is_pkp: 1 }];
const complete = (w) => t(w, "pay-complete");
const disabled = (w) => complete(w).attributes("disabled") !== undefined;
const sent = (w) => w.emitted("payment-completed")[0][0];
const tujuan = (w) => JSON.parse(sent(w).transfer.nextend_transfer_per_tujuan);

beforeEach(() => {
	settings.exact = false;
	showWarning.mockReset();
});

describe("an amount above the total", () => {
	it.each([false, true])("is accepted on a transfer (exact amount option %s)", async (exact) => {
		settings.exact = exact;
		const w = await open({ split: false });
		await add(w, "transfer");
		await typeAmount(w, 0, "2100000");
		expect(disabled(w)).toBe(false);
		expect(t(w, "pay-kembalian").text()).toContain("100.000");
		await complete(w).trigger("click");
		await flushPromises();
		expect(tujuan(w).map((e) => e.amount)).toEqual([2100000]);
	});
});

describe("where a non-cash payment may go", () => {
	it("says which nota a row pays, with PPN or not", async () => {
		const w = await open();
		await add(w, "transfer");
		const text = rows(w).map((r) => r.text());
		expect(text[0]).toContain("Untuk nota PT Contoh · dengan PPN");
		expect(text[0]).toContain("a.n. PT Contoh");
		expect(text[0]).toContain("BCA 111");
		expect(text[1]).toContain("Untuk nota CV Contoh · tanpa PPN");
	});

	it("a method without an account for any company in the sale is not added", async () => {
		const w = await open({ setup: HANYA_CV, split: false, props: { saleGroups: SATU_PT } });
		await add(w, "transfer");
		expect(rows(w)).toHaveLength(0);
		expect(w.text()).toContain("Transfer BCA belum punya rekening PT Contoh");
		expect(w.text()).toContain("minta admin");
		expect(disabled(w)).toBe(true);
	});

	it("in a PT + CV sale the one account there is takes both (approved)", async () => {
		const w = await open({ setup: HANYA_CV });
		await add(w, "transfer");
		expect(disabled(w)).toBe(false);
		await complete(w).trigger("click");
		await flushPromises();
		expect(new Set(tujuan(w).map((e) => e.company))).toEqual(new Set(["CV Contoh"]));
	});

	it("states where everything went when one account takes it all", async () => {
		const groups = [
			{ company: "PT Contoh", abbr: "PT", amount: 100000, is_pkp: 1 },
			{ company: "CV Contoh", abbr: "CV", amount: 50000, is_pkp: 0 },
		];
		const w = await open({ props: { saleGroups: groups, grandTotal: 150000, orderedTransferBills: null } });
		await add(w, "transfer");
		await w.findAll("[data-test='pay-remove']")[1].trigger("click");
		await flushPromises();
		await typeAmount(w, 0, "200000");
		expect(rows(w)[0].text()).toContain(
			"Transfer masuk ke rekening PT Rp200.000. Nota PT Rp100.000, nota CV Rp50.000 dibayar tunai dari laci, kembalian pelanggan Rp50.000."
		);
		expect(disabled(w)).toBe(false);
	});

	it("an account that is not there blocks saving with the reason", async () => {
		const w = await open({ setup: HANYA_CV, split: false, props: { saleGroups: SATU_PT } });
		w.vm.paymentEntries.push({ mode_of_payment: "Transfer BCA", amount: 2000000, type: "Bank" });
		await flushPromises();
		expect(disabled(w)).toBe(true);
		expect(w.text()).toContain("Transfer BCA belum punya rekening PT Contoh");
	});
});

describe("the accounts follow the notas of the sale", () => {
	const PT = "PT Contoh";
	const CV = "CV Contoh";
	const NOMOR = { [PT]: "111", [CV]: "222" };
	const group = (company, amount) => ({ company, abbr: company.slice(0, 2), amount, is_pkp: company === PT ? 1 : 0 });
	const jual = (company, saleGroups, extra = {}) =>
		open({
			split: false,
			setup: SETUP_RUTE,
			props: { company, saleGroups, grandTotal: 50000, subtotal: 50000 },
			...extra,
		});
	const only = (w, company) => {
		const other = company === PT ? CV : PT;
		expect(rows(w)).toHaveLength(1);
		expect(rows(w)[0].text()).toContain(company);
		expect(rows(w)[0].text()).not.toContain(other);
	};
	const pay = async (w) => {
		await complete(w).trigger("click");
		await flushPromises();
		return tujuan(w).map((e) => [e.company, e.amount]);
	};

	describe.each([
		[PT, PT],
		[PT, CV],
		[CV, PT],
		[CV, CV],
	])("cashier of %s, one nota of %s", (session, nota) => {
		it("transfer: only that company's account", async () => {
			const w = await jual(session, [group(nota, 50000)]);
			await add(w, "transfer");
			only(w, nota);
			expect(rows(w)[0].text()).toContain(`BCA ${NOMOR[nota]}`);
			expect(await pay(w)).toEqual([[nota, 50000]]);
		});

		it("debit: only that company's account", async () => {
			const w = await jual(session, [group(nota, 50000)]);
			await add(w, "debit");
			only(w, nota);
			expect(await pay(w)).toEqual([[nota, 50000]]);
		});

		it("phone: an amount typed on the keypad goes to that account only", async () => {
			const w = await jual(session, [group(nota, 50000)], { phone: true });
			w.vm.paymentEntries.push({ mode_of_payment: "Transfer BCA", amount: 50000, type: "Bank" });
			await flushPromises();
			const accounts = w.findAll("[data-test='transfer-row']").map((r) => r.text());
			expect(accounts).toHaveLength(1);
			expect(accounts[0]).toContain(NOMOR[nota]);
			expect(accounts[0]).not.toContain(NOMOR[nota === PT ? CV : PT]);
		});
	});

	it("both accounts only when the sale becomes a PT and a CV nota", async () => {
		const w = await jual(PT, [group(PT, 30000), group(CV, 20000)]);
		await add(w, "transfer");
		expect(rows(w).map((r) => r.text().match(/BCA (\d+)/)[1])).toEqual(["111", "222"]);
		expect(await pay(w)).toEqual([
			[PT, 30000],
			[CV, 20000],
		]);
	});

	it("SPG order of CV goods from outside the branch, cashier of the PT: the CV account only", async () => {
		const scope = {
			native: "Toko - PT",
			company: PT,
			companyByWarehouse: {
				"Toko - PT": { company: PT, abbr: "PT", is_pkp: 1 },
				"Toko - CV": { company: CV, abbr: "CV", is_pkp: 0 },
			},
		};
		const lines = groupPosOrderRows([
			{ line_id: "a", item_code: "COR", uom: "Sak", qty: 1, warehouse: "Jauh - CV", company: CV },
			{ line_id: "b", item_code: "KAIN", uom: "Sak", qty: 1, warehouse: "Toko - CV", company: CV },
		]).map((line, i) => ({
			...line,
			quantity: line.qty,
			amount: [38000, 12000][i],
			pos_order_row: true,
			pos_order_chunks: line.chunks,
		}));
		const w = await jual(PT, previewSaleSplit(lines, scope, () => ({})).groups);
		await add(w, "transfer");
		only(w, CV);
		expect(await pay(w)).toEqual([[CV, 50000]]);
	});
});

describe("on the phone", () => {
	it("says at once that the picked method has no account", async () => {
		const w = await open({ setup: HANYA_CV, split: false, props: { saleGroups: SATU_PT }, phone: true });
		const pill = w.findAll(".pay-pills > button")[1];
		await pill.trigger("pointerdown", { pointerId: 1 });
		await pill.trigger("pointerup", { pointerId: 1 });
		await flushPromises();
		expect(t(w, "pay-hint").text()).toContain("Transfer BCA belum punya rekening PT Contoh");
	});
});

describe("on a narrow cashier screen", () => {
	it("shows the reason under the method buttons", async () => {
		const w = await open({ setup: HANYA_CV, split: false, props: { saleGroups: SATU_PT } });
		window.innerWidth = 390;
		window.dispatchEvent(new Event("resize"));
		await flushPromises();
		const method = w.findAll("button").find((b) => b.text() === "Transfer BCA");
		if (method) {
			await method.trigger("pointerdown", { pointerId: 1 });
			await method.trigger("pointerup", { pointerId: 1 });
			await flushPromises();
			expect(t(w, "method-refusal").text()).toContain("belum punya rekening PT Contoh");
		}
		expect(method).toBeTruthy();
	});
});

describe("after a failed save", () => {
	it("the entered rows come back once", async () => {
		const w = await open({ split: false });
		await add(w, "transfer");
		await typeAmount(w, 0, "2100000");
		await complete(w).trigger("click");
		await flushPromises();
		w.vm.keepEntries();
		await w.setProps({ modelValue: false });
		await w.setProps({ modelValue: true });
		await flushPromises();
		expect(amounts(w)).toEqual(["2.100.000"]);
		await w.setProps({ modelValue: false });
		await w.setProps({ modelValue: true });
		await flushPromises();
		expect(rows(w)).toHaveLength(0);
	});
});
