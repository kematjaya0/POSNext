// @vitest-environment jsdom
import { flushPromises, mount } from "@vue/test-utils";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/utils/apiWrapper", () => ({ call: async () => [] }));
vi.mock("frappe-ui", () => ({
	Button: { template: '<button :disabled="disabled" @click="$emit(\'click\')"><slot /></button>', props: ["disabled"] },
	FeatherIcon: { template: "<i />" },
	Dialog: { template: '<div><slot name="body-content" /><slot name="actions" /></div>' },
}));
globalThis.__ = (s, args = []) => String(s).replace(/\{(\d+)\}/g, (_, i) => args[i]);

import { localIso } from "@/utils/tanggal";
import SpgSaveOrderDialog from "@/components/sale/SpgSaveOrderDialog.vue";

const global = { mocks: { __: globalThis.__ } };
const ROWS = [
	{ item_code: "CAT", item_name: "Cat Putih", quantity: 10, uom: "Nos", amount: 100000, tax_amount: 0 },
	{ item_code: "KUAS", item_name: "Kuas", quantity: 1, uom: "Nos", amount: 20000, tax_amount: 0 },
];
const SHORT = [{ item_code: "CAT", item_name: "Cat Putih", requested: 10, available: 3, uom: "Nos" }];

async function open(props = {}) {
	const wrapper = mount(SpgSaveOrderDialog, {
		props: { modelValue: false, items: ROWS, subtotal: 120000, grandTotal: 120000, ...props },
		global,
	});
	await wrapper.setProps({ modelValue: true });
	await flushPromises();
	return wrapper;
}

beforeEach(() => vi.clearAllMocks());

describe("SpgSaveOrderDialog", () => {
	it("opens on the confirmation when nothing is missing and saves with the customer", async () => {
		const wrapper = await open({ customer: "Andi", customerName: "Andi" });
		expect(wrapper.find("[data-test='step-konfirmasi']").exists()).toBe(true);
		const save = wrapper.findAll("button").find((b) => b.text() === "Simpan Pesanan");
		await save.trigger("click");
		expect(wrapper.emitted("save")[0]).toEqual([
			{ customer: "Andi", dikirim: 0, jalur_kirim: "", alamat_kirim: "", catatan_kirim: "" },
		]);
	});

	it("short stock blocks saving and lists the item with what to do", async () => {
		const wrapper = await open({ customer: "Andi", customerName: "Andi", shortItems: SHORT });
		expect(wrapper.find("[data-test='short-list']").text()).toContain(
			"Stok Cat Putih hanya 3 Nos, diminta 10"
		);
		expect(saveButton(wrapper).attributes("disabled")).toBeDefined();
		expect(wrapper.find("[data-test='save-blocker']").text()).toContain("Kurangi jumlahnya");
	});

	it("phone: the save button stays off while an item is short", async () => {
		const wrapper = await open({ mobile: true, shortItems: SHORT });
		expect(wrapper.find("[data-test='save-sheet-save']").attributes("disabled")).toBeDefined();
		expect(wrapper.find("[data-test='short-list']").exists()).toBe(true);
	});

	it("asks the parent to open the customer picker and hides while it is open", async () => {
		const wrapper = await open({ mobile: true, kt: true });
		await wrapper.find("[data-test='pick-customer']").trigger("click");
		expect(wrapper.emitted("pick-customer")).toHaveLength(1);
		await wrapper.setProps({ suspended: true });
		expect(wrapper.find("[data-test='step-customer']").exists()).toBe(false);
	});

	it("a delivered order needs an address, shown as 'Belum: alamat kirim'", async () => {
		const wrapper = await open({ customer: "Andi", customerName: "Andi" });
		await wrapper.find("[data-test='step-2']").trigger("click");
		await wrapper.find("[data-test='choice-kirim']").trigger("click");
		expect(wrapper.find("[data-test='step-2']").text()).toContain("Belum: alamat kirim");
		const next = wrapper.findAll("button").find((b) => b.text() === "Lanjut");
		expect(next.attributes("disabled")).toBeDefined();
		await wrapper.find("textarea").setValue(" Jl. Kenanga 14 ");
		await wrapper.find("input[type=text]").setValue("sore");
		await next.trigger("click");
		const save = wrapper.findAll("button").find((b) => b.text() === "Simpan Pesanan");
		await save.trigger("click");
		expect(wrapper.emitted("save")[0][0]).toMatchObject({
			dikirim: 1,
			alamat_kirim: "Jl. Kenanga 14",
			catatan_kirim: "sore",
		});
	});

	it("confirmation tags short rows, phone is a bottom sheet", async () => {
		const wrapper = await open({ mobile: true, customer: "Andi", customerName: "Andi", shortItems: SHORT });
		expect(wrapper.find("[data-test='save-sheet']").exists()).toBe(true);
		expect(wrapper.findAll("[data-test='chip-short']")).toHaveLength(1);
		expect(wrapper.findAll("[data-test='chip-ok']")).toHaveLength(1);
	});

	const SPLIT = () => ({
		company: "MAJU JAYA PT",
		rows: new Map([
			["CAT|Nos|0", [{ qty: 10, company: "MAJU JAYA PT", abbr: "MJP" }]],
			["KUAS|Nos|0", [{ qty: 1, company: "BUANA, CV", abbr: "BISC" }]],
		]),
	});

	it("highlights the total of each company (PT / CV) on the confirmation, after the discount", async () => {
		const wrapper = await open({
			customer: "Andi",
			customerName: "Andi",
			split: SPLIT(),
			discount: 12000,
			grandTotal: 108000,
		});
		const cards = wrapper.findAll("[data-test='company-total']").map((c) => c.text());
		expect(cards).toHaveLength(2);
		expect(cards[0]).toContain("PT");
		expect(cards[0]).toContain("90,000");
		expect(cards[1]).toContain("CV");
		expect(cards[1]).toContain("18,000");
		const box = wrapper.find("[data-test='company-totals']").text();
		expect(box).toContain("Dibayar terpisah per nota");
		expect(box).toContain("108,000");
	});

	it("shows no company cards for a single-company cart", async () => {
		const wrapper = await open({ customer: "Andi", customerName: "Andi" });
		expect(wrapper.find("[data-test='company-totals']").exists()).toBe(false);
	});

	it("puts Penawaran and Kupon on the confirmation and asks the parent to open them", async () => {
		const wrapper = await open({ customer: "Andi", customerName: "Andi", offerCount: 2, couponCode: "HEMAT" });
		const offers = wrapper.find("[data-test='promo-offers']");
		const coupon = wrapper.find("[data-test='promo-coupon']");
		expect(offers.text()).toContain("(2)");
		expect(coupon.text()).toContain("HEMAT");
		expect(offers.attributes("disabled")).toBeUndefined();
		await offers.trigger("click");
		await coupon.trigger("click");
		expect(wrapper.emitted("show-offers")).toHaveLength(1);
		expect(wrapper.emitted("show-coupon")).toHaveLength(1);
		expect(wrapper.find("[data-test='promo-reason']").exists()).toBe(false);
	});

	it("a walk-in customer cannot use them and the reason is shown next to the buttons", async () => {
		const wrapper = await open({});
		expect(wrapper.find("[data-test='promo-offers']").attributes("disabled")).toBeDefined();
		expect(wrapper.find("[data-test='promo-coupon']").attributes("disabled")).toBeDefined();
		expect(wrapper.find("[data-test='promo-reason']").text()).toContain(
			"Customer Umum tidak bisa memakai penawaran atau kupon"
		);
		await wrapper.find("[data-test='promo-offers']").trigger("click");
		expect(wrapper.emitted("show-offers")).toBeUndefined();
	});

	it("hides while the offers or coupon dialog is open over it", async () => {
		const wrapper = await open({ mobile: true, customer: "Andi", customerName: "Andi" });
		await wrapper.setProps({ suspended: true });
		expect(wrapper.find("[data-test='step-konfirmasi']").exists()).toBe(false);
	});

	const saveButton = (w) => w.findAll("button").find((b) => b.text() === "Simpan Pesanan");

	it("walk-in with a discount: Simpan is off and the reason names the amount", async () => {
		const wrapper = await open({ discount: 25000, grandTotal: 95000 });
		expect(saveButton(wrapper).attributes("disabled")).toBeDefined();
		const reason = wrapper.find("[data-test='save-blocker']").text();
		expect(reason).toContain("Customer Umum tidak bisa memakai diskon atau promo");
		expect(reason).toContain("25,000");
		expect(wrapper.find("[data-test='step-1']").text()).toContain("Belum: lepas diskon");
	});

	it("walk-in with a row discount or free item is blocked too", async () => {
		const rowDiscount = [{ ...ROWS[0], discount_amount: 1000 }, ROWS[1]];
		let wrapper = await open({ items: rowDiscount });
		expect(saveButton(wrapper).attributes("disabled")).toBeDefined();
		expect(wrapper.find("[data-test='save-blocker']").text()).toContain("10,000");
		wrapper = await open({ items: [...ROWS, { ...ROWS[1], is_free_item: 1 }] });
		expect(saveButton(wrapper).attributes("disabled")).toBeDefined();
	});

	it("Lepas diskon asks the parent; once the discount is gone Simpan works again", async () => {
		const wrapper = await open({ discount: 25000, grandTotal: 95000 });
		await wrapper.find("[data-test='release-discounts']").trigger("click");
		expect(wrapper.emitted("release-discounts")).toHaveLength(1);
		await wrapper.setProps({ discount: 0, grandTotal: 120000 });
		expect(saveButton(wrapper).attributes("disabled")).toBeUndefined();
		expect(wrapper.find("[data-test='release-discounts']").exists()).toBe(false);
	});

	it("a named customer keeps the discount and Simpan stays on", async () => {
		const wrapper = await open({ customer: "Andi", customerName: "Andi", discount: 25000 });
		expect(saveButton(wrapper).attributes("disabled")).toBeUndefined();
		expect(wrapper.find("[data-test='release-discounts']").exists()).toBe(false);
	});
});

describe("SpgSaveOrderDialog - Kepala Toko (Sales Order)", () => {
	const create = (w) => w.findAll("button").find((b) => b.text() === "Buat Sales Order");
	const today = localIso();
	const kt = (props) => open({ kt: true, customer: "Andi", customerName: "Andi", ...props });

	it("needs a named customer", async () => {
		const wrapper = await open({ kt: true });
		expect(wrapper.find("[data-test='step-customer']").exists()).toBe(true);
		expect(wrapper.find("[data-test='customer-required']").text()).toContain("Sales Order");
		const next = wrapper.findAll("button").find((b) => b.text() === "Lanjut");
		expect(next.attributes("disabled")).toBeDefined();
	});

	it("has no Kirim/Ambil or short chips and saves date and PO number", async () => {
		const wrapper = await kt({});
		expect(wrapper.find("[data-test='step-konfirmasi']").exists()).toBe(true);
		expect(wrapper.find("[data-test='chip-ok']").exists()).toBe(false);
		await wrapper.find("[data-test='step-2']").trigger("click");
		expect(wrapper.find("[data-test='choice-kirim']").exists()).toBe(false);
		await wrapper.find("[data-test='so-po-no']").setValue(" PO-7 ");
		await wrapper.find("[data-test='step-3']").trigger("click");
		await create(wrapper).trigger("click");
		expect(wrapper.emitted("save")[0]).toEqual([
			{ customer: "Andi", delivery_date: today, po_no: "PO-7" },
		]);
	});

	it("a past delivery date is refused with the reason", async () => {
		const wrapper = await kt({});
		await wrapper.find("[data-test='step-2']").trigger("click");
		await wrapper.find("[data-test='so-date']").setValue("2020-01-01");
		const next = wrapper.findAll("button").find((b) => b.text() === "Lanjut");
		expect(next.attributes("disabled")).toBeDefined();
		expect(wrapper.text()).toContain("sudah lewat");
	});

	it("offline: the button is off and says why", async () => {
		const wrapper = await kt({ offline: true });
		expect(create(wrapper).attributes("disabled")).toBeDefined();
		expect(wrapper.find("[data-test='save-blocker']").text()).toBe(
			"Sambungkan POS ke internet untuk membuat Sales Order."
		);
	});
});

describe("SpgSaveOrderDialog - Kepala Toko, cara menyimpan mengikuti stok", () => {
	const SO_NOTE = ["Stok tidak cukup: Cat Putih (stok 3 Nos, diminta 10)."];
	const base = { route: "pesanan", customer: "Andi", customerName: "Andi" };
	const button = (w, text) => w.findAll("button").find((b) => b.text() === text);

	it("pesanan untuk Umum seperti SPG", async () => {
		const wrapper = await open({ route: "pesanan" });
		await button(wrapper, "Simpan Pesanan").trigger("click");
		expect(wrapper.emitted("save")[0][0]).toMatchObject({ customer: null, dikirim: 0 });
		expect(wrapper.find("[data-test='route-note']").exists()).toBe(false);
	});

	it("stok habis saat dialog terbuka: kembali ke tanggal kirim dengan sebabnya", async () => {
		const wrapper = await open(base);
		await wrapper.setProps({ route: "so", kt: true, notes: SO_NOTE });
		expect(wrapper.find("[data-test='step-tanggal']").exists()).toBe(true);
		const note = wrapper.find("[data-test='route-note']").text();
		expect(note).toContain("sekarang menjadi Sales Order");
		expect(note).toContain("diminta 10");
		expect(wrapper.emitted("save")).toBeUndefined();
	});

	it("tanpa customer: kembali ke langkah customer", async () => {
		const wrapper = await open({ route: "pesanan" });
		await wrapper.setProps({ route: "so", kt: true, notes: SO_NOTE });
		expect(wrapper.find("[data-test='step-customer']").exists()).toBe(true);
	});

	it("stok datang: kembali ke Kirim/Ambil sebagai pesanan", async () => {
		const wrapper = await open({ ...base, route: "so", kt: true, notes: SO_NOTE });
		await wrapper.setProps({ route: "pesanan", kt: false, notes: [] });
		expect(wrapper.find("[data-test='step-kirim']").exists()).toBe(true);
		expect(wrapper.find("[data-test='route-note']").text()).toContain("sekarang menjadi pesanan");
	});

	it("jadi campuran: simpan mati dengan sebabnya", async () => {
		const wrapper = await open(base);
		await wrapper.setProps({ route: "campuran", notes: ["Keranjang berisi barang ready dan barang tanpa stok."] });
		expect(button(wrapper, "Simpan Pesanan").attributes("disabled")).toBeDefined();
		expect(wrapper.find("[data-test='save-blocker']").text()).toContain("barang tanpa stok");
		expect(wrapper.find("[data-test='chip-ok']").exists()).toBe(false);
	});
});
