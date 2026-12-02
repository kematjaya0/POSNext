// @vitest-environment jsdom
import { flushPromises, mount } from "@vue/test-utils";
import { beforeEach, describe, expect, it, vi } from "vitest";

const call = vi.fn();
vi.mock("@/utils/apiWrapper", () => ({ call: (...args) => call(...args) }));
vi.mock("frappe-ui", () => ({
	FeatherIcon: { template: "<i />" },
	Dialog: { template: "<div><slot name='body-content' /></div>" },
	Button: {
		props: ["disabled", "loading"],
		template: "<button :disabled=\"disabled\" @click=\"$emit('click')\"><slot /></button>",
		emits: ["click"],
	},
}));
globalThis.__ = (s, args = []) => String(s).replace(/\{(\d+)\}/g, (_, i) => args[i]);

import PersetujuanDialog from "@/components/sale/PersetujuanDialog.vue";

const ITEM = {
	name: "TT-0001",
	brand: "PROPAN",
	cabang: "UTAMA",
	posting_date: "2026-12-01",
	posting_time: "09:15:00",
	status: "Baru",
	tinta: [{ item_code: "PRP-BLUE", item_name: "TINTA PROPAN  BLUE", qty_kemasan: 2, uom: "Liter" }],
	diajukan_oleh: "SPG UTAMA",
	bisa_setujui: true,
	bisa_batal: true,
	perlu_alasan: true,
};

let antrean;

function respond() {
	antrean = [ITEM];
	call.mockImplementation(async (method) => {
		if (method === "nextend.persetujuan.ringkasan")
			return { penyetuju: true, total: antrean.length, jenis: [{ key: "tuang_tinta", label: "Tuang Tinta", jumlah: antrean.length }] };
		if (method === "nextend.persetujuan.daftar") return antrean;
		if (method === "nextend.tuang_tinta.setujui") {
			antrean = [];
			return null;
		}
		return null;
	});
}

async function open() {
	const wrapper = mount(PersetujuanDialog, {
		props: { modelValue: false },
		global: { mocks: { __: globalThis.__ } },
	});
	await wrapper.setProps({ modelValue: true });
	await flushPromises();
	return wrapper;
}

describe("PersetujuanDialog", () => {
	beforeEach(() => call.mockReset());

	it("membuka jenis yang punya antrean dengan jumlah dan cabang", async () => {
		respond();
		const wrapper = await open();
		expect(wrapper.find('[data-test="jenis-tuang_tinta"]').text()).toContain("Tuang Tinta");
		expect(wrapper.find('[data-test="jenis-tuang_tinta"]').text()).toContain("1");
		expect(call).toHaveBeenCalledWith("nextend.persetujuan.daftar", { jenis: "tuang_tinta" });
		const row = wrapper.find('[data-test="tuang-TT-0001"]');
		expect(row.text()).toContain("UTAMA");
		expect(row.text()).toContain("SPG UTAMA");
	});

	it("menyetujui langsung dari kotak lalu memuat ulang ringkasan", async () => {
		respond();
		const wrapper = await open();
		await wrapper.find('[data-test="setujui"]').trigger("click");
		await flushPromises();
		expect(call).toHaveBeenCalledWith("nextend.tuang_tinta.setujui", { name: "TT-0001" });
		expect(wrapper.find('[data-test="kotak-notice"]').text()).toContain("TT-0001 disetujui");
		expect(wrapper.find('[data-test="kosong"]').text()).toContain("Tidak ada permohonan tuang");
		const changed = wrapper.emitted("changed");
		expect(changed.at(-1)[0].total).toBe(0);
	});
});

const PENJUALAN = {
	name: "SAR-0001",
	sales_docname: "ACC-PSINV-0009",
	cabang: "UTAMA",
	customer: "Toko Maju",
	creation: "2026-12-01T09:00:00+07:00",
	seconds_left: 540,
	max_discount_percent: 7.5,
	grand_total: 925000,
	item_count: 3,
	item_preview: [
		{ item_code: "CAT-01", item_name: "Cat Tembok 5kg", qty: 2, uom: "Pail" },
		{ item_code: "KUAS-2", item_name: "Kuas 2in", qty: 1, uom: "Pcs" },
	],
	requested_by_name: "Kasir UTAMA",
	requested_by_role: "Kasir",
};

function respondPenjualan() {
	antrean = [PENJUALAN];
	call.mockImplementation(async (method, args) => {
		if (method === "nextend.persetujuan.ringkasan")
			return {
				penyetuju: true,
				total: antrean.length,
				jenis: [
					{ key: "tuang_tinta", label: "Tuang Tinta", jumlah: 0 },
					{ key: "approval_penjualan", label: "Approval Penjualan", jumlah: antrean.length },
				],
			};
		if (method === "nextend.persetujuan.daftar") return args.jenis === "approval_penjualan" ? antrean : [];
		if (method === "nextend.sales_approval.api.get_request_detail")
			return { items: [{ name: "r1", item_name: "Cat Tembok 5kg", qty: 2, uom: "Pail", sell_price: 500000, rate: 462500, discount_percent: 7.5, price_list: "Khusus" }] };
		if (method === "nextend.sales_approval.api.approve" || method === "nextend.sales_approval.api.reject") {
			antrean = [];
			return { name: args.name, status: "Approved" };
		}
		return null;
	});
}

describe("PersetujuanDialog - Opname Kanister", () => {
	beforeEach(() => call.mockReset());

	it("merender daftar opname untuk jenis opname_kanister", async () => {
		const opname = {
			name: "OPN-0001",
			brand: "PROPAN",
			cabang: "UTAMA",
			posting_date: "2026-12-01",
			posting_time: "10:00:00",
			status: "Baru",
			diajukan_oleh: "SPG UTAMA",
			bisa_setujui: true,
			bisa_batal: true,
			tinta: [{ item_code: "PRP-BLUE", item_name: "TINTA PROPAN  BLUE", sisa_ml: 120 }],
		};
		call.mockImplementation(async (method, args) => {
			if (method === "nextend.persetujuan.ringkasan")
				return { penyetuju: true, total: 1, jenis: [{ key: "opname_kanister", label: "Opname Kanister", jumlah: 1 }] };
			if (method === "nextend.persetujuan.daftar") return args.jenis === "opname_kanister" ? [opname] : [];
			return null;
		});
		const wrapper = await open();
		expect(call).toHaveBeenCalledWith("nextend.persetujuan.daftar", { jenis: "opname_kanister" });
		expect(wrapper.find('[data-test="daftar-opname-persetujuan"]').exists()).toBe(true);
		expect(wrapper.find('[data-test="opname-OPN-0001"]').text()).toContain("UTAMA");
		expect(wrapper.find('[data-test="opname-OPN-0001"]').text()).toContain("SPG UTAMA");
	});
});

describe("PersetujuanDialog - Approval Penjualan", () => {
	beforeEach(() => call.mockReset());

	it("membuka jenis yang punya antrean dan menampilkan ringkasan nota", async () => {
		respondPenjualan();
		const wrapper = await open();
		expect(call).toHaveBeenCalledWith("nextend.persetujuan.daftar", { jenis: "approval_penjualan" });
		const row = wrapper.find('[data-test="approval-SAR-0001"]');
		expect(row.text()).toContain("ACC-PSINV-0009");
		expect(row.text()).toContain("UTAMA");
		expect(row.text()).toContain("Toko Maju");
		expect(row.text()).toContain("7.5%");
		expect(row.text()).toContain("+1 barang lain");
		expect(row.find('[data-test="sisa-waktu"]').text()).toContain("9 menit");
	});

	it("membuka rincian barang di dalam kotak", async () => {
		respondPenjualan();
		const wrapper = await open();
		await wrapper.find('[data-test="rincian"]').trigger("click");
		await flushPromises();
		expect(call).toHaveBeenCalledWith("nextend.sales_approval.api.get_request_detail", { name: "SAR-0001" });
		const rincian = wrapper.find('[data-test="rincian-barang"]');
		expect(rincian.text()).toContain("Cat Tembok 5kg");
		expect(rincian.text()).toContain("Khusus");
	});

	it("menyetujui lewat endpoint approval penjualan", async () => {
		respondPenjualan();
		const wrapper = await open();
		await wrapper.find('[data-test="setujui"]').trigger("click");
		await flushPromises();
		expect(call).toHaveBeenCalledWith("nextend.sales_approval.api.approve", { name: "SAR-0001" });
		expect(wrapper.find('[data-test="kotak-notice"]').text()).toContain("ACC-PSINV-0009 disetujui");
		expect(wrapper.emitted("changed").at(-1)[0].total).toBe(0);
	});

	it("menolak hanya dengan alasan", async () => {
		respondPenjualan();
		const wrapper = await open();
		await wrapper.find('[data-test="tolak"]').trigger("click");
		const konfirmasi = wrapper.find('[data-test="konfirmasi-tolak"]');
		expect(konfirmasi.attributes("disabled")).toBeDefined();
		await wrapper.find('[data-test="alasan"]').setValue("  Diskon melebihi kebijakan  ");
		await wrapper.find('[data-test="konfirmasi-tolak"]').trigger("click");
		await flushPromises();
		expect(call).toHaveBeenCalledWith("nextend.sales_approval.api.reject", {
			name: "SAR-0001",
			reason: "Diskon melebihi kebijakan",
		});
		expect(wrapper.find('[data-test="kotak-notice"]').text()).toContain("ditolak");
	});

	it("menampilkan pesan server bila keputusan ditolak", async () => {
		respondPenjualan();
		call.mockImplementation(async (method, args) => {
			if (method === "nextend.sales_approval.api.approve") throw { messages: ["Request sudah kedaluwarsa."] };
			if (method === "nextend.persetujuan.ringkasan")
				return { penyetuju: true, total: 1, jenis: [{ key: "approval_penjualan", label: "Approval Penjualan", jumlah: 1 }] };
			if (method === "nextend.persetujuan.daftar") return [PENJUALAN];
			return null;
		});
		const wrapper = await open();
		await wrapper.find('[data-test="setujui"]').trigger("click");
		await flushPromises();
		expect(wrapper.find('[data-test="kotak-error"]').text()).toContain("kedaluwarsa");
	});
});
