// @vitest-environment jsdom
import { flushPromises, mount } from "@vue/test-utils";
import { beforeEach, describe, expect, it, vi } from "vitest";

const call = vi.fn();
vi.mock("@/utils/apiWrapper", () => ({ call: (...args) => call(...args) }));
vi.mock("@/composables/useToast", () => ({
	useToast: () => ({ showError: vi.fn(), showSuccess: vi.fn() }),
}));
vi.mock("frappe-ui", () => ({
	Dialog: { template: "<div><slot name='body-content' /></div>" },
	Button: {
		props: ["disabled", "loading"],
		template: "<button :disabled=\"disabled\" @click=\"$emit('click')\"><slot /></button>",
		emits: ["click"],
	},
}));
globalThis.__ = (s, args = []) => String(s).replace(/\{(\d+)\}/g, (_, i) => args[i]);

import TerimaTransferDialog from "@/components/sale/TerimaTransferDialog.vue";

const BILLS = [
	{ doctype: "Sales Invoice", name: "SINV-PT-00401", company: "PT", tanggal: "2026-10-15", total: 3600000, sisa: 3600000 },
	{ doctype: "Sales Order", name: "SO-PT-00068", company: "PT", tanggal: "2026-10-16", total: 15000000, dp: 0, sisa: 15000000 },
	{ doctype: "Sales Invoice", name: "SINV-CV-00077", company: "CV", tanggal: "2026-10-16", total: 500000, sisa: 500000 },
];

beforeEach(() => {
	call.mockReset();
	call.mockImplementation(async (method) => {
		if (method.endsWith("get_kasir_setup"))
			return {
				modes: ["Transfer BCA", "Transfer Mandiri"],
				rekening_mode: {
					"Transfer BCA": {
						PT: { name: "BCA", bank: "BCA", nomor: "1234567890", company: "PT" },
						CV: { name: "BCA-CV", bank: "BCA", nomor: "9876543210", company: "CV" },
					},
					"Transfer Mandiri": {
						PT: { name: "MDR", bank: "Mandiri", nomor: "2222", company: "PT" },
						CV: null,
					},
				},
				today: "2026-10-19",
			};
		if (method.endsWith("get_open_bills")) return { bills: BILLS, customer_name: "Toko Sinar" };
		if (method.endsWith("receive_transfer")) return { transfer: "TRF-1", payment_entries: ["PE-1", "PE-2", "PE-3"], uang_muka: 400000 };
	});
});

async function open() {
	const wrapper = mount(TerimaTransferDialog, {
		props: { modelValue: false, posProfile: "Kasir", initialCustomer: { name: "CUST-1", customer_name: "Toko Sinar" } },
		global: { mocks: { __: globalThis.__ } },
	});
	await wrapper.setProps({ modelValue: true });
	await flushPromises();
	return wrapper;
}

const save = (wrapper) => wrapper.findAll("button").find((b) => b.text() === "Simpan pembayaran");

async function pickBoth(wrapper) {
	const boxes = wrapper.findAll("input[type=checkbox]");
	await boxes[0].setValue(true);
	await boxes[1].setValue(true);
	const amounts = wrapper.findAll("input[type=number]").filter((i) => i.attributes("max"));
	await amounts[1].setValue(6000000);
	await flushPromises();
}

describe("TerimaTransferDialog", () => {
	it("defaults the time on each opening and sends the cashier's edit", async () => {
		vi.useFakeTimers({ toFake: ["Date"] });
		let wrapper;
		try {
			vi.setSystemTime(new Date(2026, 11, 23, 9, 5));
			wrapper = await open();
			expect(wrapper.find("input[type=time]").element.value).toBe("09:05");
			await pickBoth(wrapper);
			await wrapper.find("input[type=time]").setValue("08:40");
			await save(wrapper).trigger("click");
			await flushPromises();
			const [, args] = call.mock.calls.find(([m]) => m.endsWith("receive_transfer"));
			expect(args.jam).toBe("08:40");
			await wrapper.setProps({ modelValue: false });
			vi.setSystemTime(new Date(2026, 11, 23, 10, 20));
			await wrapper.setProps({ modelValue: true });
			await flushPromises();
			expect(wrapper.find("input[type=time]").element.value).toBe("10:20");
		} finally {
			wrapper?.unmount();
			vi.useRealTimers();
		}
	});

	it("loads the cart customer's bills and fills the sender", async () => {
		const wrapper = await open();
		expect(call).toHaveBeenCalledWith("nextend.treasury.transfer.get_open_bills", { customer: "CUST-1", pos_profile: "Kasir" });
		expect(wrapper.text()).toContain("SINV-PT-00401");
		expect(wrapper.text()).toContain("SO-PT-00068");
		const sender = wrapper.findAll("input[type=text]")[0];
		expect(sender.element.value).toBe("Toko Sinar");
	});

	it("follows the picked bills until the cashier types the amount", async () => {
		const wrapper = await open();
		await pickBoth(wrapper);
		const nominal = wrapper.findAll("input[type=number]").find((i) => !i.attributes("max"));
		expect(Number(nominal.element.value)).toBe(9600000);
		expect(wrapper.text()).toContain("Pas");
	});

	it("keeps an overpayment as advance and sends one allocation per bill", async () => {
		const wrapper = await open();
		await pickBoth(wrapper);
		const nominal = wrapper.findAll("input[type=number]").find((i) => !i.attributes("max"));
		await nominal.setValue(10000000);
		await nominal.trigger("input");
		expect(wrapper.text()).toContain("uang muka customer");

		await save(wrapper).trigger("click");
		await flushPromises();
		const [, args] = call.mock.calls.find(([m]) => m.endsWith("receive_transfer"));
		expect(args.nominal).toBe(10000000);
		expect(args.allocations).toEqual([
			{ doctype: "Sales Invoice", name: "SINV-PT-00401", amount: 3600000 },
			{ doctype: "Sales Order", name: "SO-PT-00068", amount: 6000000 },
		]);
		expect(wrapper.text()).toContain("Cetak SINV-PT-00401");
	});

	it("shows the account of the chosen payment mode and of the bills' company", async () => {
		const wrapper = await open();
		expect(wrapper.text()).toContain("setelah memilih tagihan");
		await wrapper.findAll("input[type=checkbox]")[0].setValue(true);
		expect(wrapper.find("[data-test='transfer-account-number']").text()).toBe("1234567890");
		await wrapper.find("select").setValue("Transfer Mandiri");
		expect(wrapper.find("[data-test='transfer-account-number']").text()).toBe("2222");
		expect(wrapper.text()).not.toContain("BCA 1234567890");
	});

	it("pays bills of one company per transfer, to that company's account", async () => {
		const wrapper = await open();
		const boxes = wrapper.findAll("input[type=checkbox]");
		await boxes[2].setValue(true); // CV
		expect(boxes[0].attributes("disabled")).toBeDefined();
		expect(boxes[1].attributes("disabled")).toBeDefined();
		expect(wrapper.find("[data-test='transfer-account-number']").text()).toBe("9876543210");
		await wrapper.find("select").setValue("Transfer Mandiri");
		expect(wrapper.text()).toContain("belum diatur");
		expect(save(wrapper).attributes("disabled")).toBeDefined();
	});

	it("refuses a transfer smaller than the bills", async () => {
		const wrapper = await open();
		await pickBoth(wrapper);
		const nominal = wrapper.findAll("input[type=number]").find((i) => !i.attributes("max"));
		await nominal.setValue(9000000);
		await nominal.trigger("input");
		expect(wrapper.text()).toContain("Kurang");
		expect(save(wrapper).attributes("disabled")).toBeDefined();
	});

	it("hands a payment treasury must check to the parent instead of offering a print", async () => {
		const held = {
			transfer: "TRF-1",
			payment_entries: ["PE-1"],
			uang_muka: 0,
			status: "menunggu_cek",
			menunggu_cek: true,
			doctype: "Payment Entry",
			jenis: "pelunasan",
			name: "PE-1",
		};
		const base = call.getMockImplementation();
		call.mockImplementation(async (method, args) => (method.endsWith("receive_transfer") ? held : base(method, args)));
		const wrapper = await open();
		await wrapper.findAll("input[type=checkbox]")[0].setValue(true);
		await flushPromises();
		await save(wrapper).trigger("click");
		await flushPromises();
		expect(wrapper.emitted("menunggu")[0][0]).toEqual(held);
		expect(wrapper.text()).not.toContain("Cetak SINV-PT-00401");
	});

	it("says how much of a bill is already paid by a transfer still being checked", async () => {
		const base = call.getMockImplementation();
		call.mockImplementation(async (method, args) =>
			method.endsWith("get_open_bills")
				? { bills: [{ ...BILLS[1], sisa: 12000000, menunggu_cek: 3000000 }], customer_name: "Toko Sinar" }
				: base(method, args)
		);
		const wrapper = await open();
		expect(wrapper.find("[data-test=tagihan-menunggu]").text()).toContain("3,000,000");
	});

	it("warns about a reference number used before and only saves after confirmation", async () => {
		const pesan = "No. referensi 123456 sudah dipakai untuk pembayaran SINV-OLD tanggal 05-12-2026 (status: batal, uangnya sudah dikembalikan).";
		const base = call.getMockImplementation();
		call.mockImplementation(async (method, args) => {
			if (method.endsWith("cek_referensi")) return { dobel: true, pesan, transfer: "TRF-OLD" };
			return base(method, args);
		});
		const wrapper = await open();
		await pickBoth(wrapper);
		const nominal = wrapper.findAll("input[type=number]").find((i) => !i.attributes("max"));
		await nominal.setValue(9600000);
		await nominal.trigger("input");
		await wrapper.findAll("input[type=text]").find((i) => i.element.value === "").setValue("12 34-56");

		await save(wrapper).trigger("click");
		await flushPromises();
		expect(call.mock.calls.some(([m]) => m.endsWith("receive_transfer"))).toBe(false);
		expect(wrapper.find('[data-test="referensi-dobel-pesan"]').text()).toContain("SINV-OLD");

		await wrapper.find('[data-test="referensi-dobel-catatan"]').setValue("customer transfer lagi");
		await wrapper.find('[data-test="referensi-dobel-lanjut"]').trigger("click");
		await flushPromises();
		const [, args] = call.mock.calls.find(([m]) => m.endsWith("receive_transfer"));
		expect(args.konfirmasi_dobel).toBe(1);
		expect(args.catatan_dobel).toBe("customer transfer lagi");
	});

	it("lets the cashier change the reference instead of continuing", async () => {
		const base = call.getMockImplementation();
		call.mockImplementation(async (method, args) =>
			method.endsWith("cek_referensi") ? { dobel: true, pesan: "dobel" } : base(method, args)
		);
		const wrapper = await open();
		await pickBoth(wrapper);
		await wrapper.findAll("input[type=text]").find((i) => i.element.value === "").setValue("ABC1");
		await save(wrapper).trigger("click");
		await flushPromises();
		await wrapper.find('[data-test="referensi-dobel-ganti"]').trigger("click");
		expect(wrapper.find('[data-test="referensi-dobel"]').exists()).toBe(false);
		expect(call.mock.calls.some(([m]) => m.endsWith("receive_transfer"))).toBe(false);
	});

	it("does not check an empty reference", async () => {
		const wrapper = await open();
		await pickBoth(wrapper);
		await save(wrapper).trigger("click");
		await flushPromises();
		expect(call.mock.calls.some(([m]) => m.endsWith("cek_referensi"))).toBe(false);
		const [, args] = call.mock.calls.find(([m]) => m.endsWith("receive_transfer"));
		expect(args.konfirmasi_dobel).toBe(0);
	});
});
