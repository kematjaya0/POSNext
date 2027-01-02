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
vi.mock("@/components/sale/PaymentDialog.vue", () => ({
	default: {
		props: [
			"modelValue",
			"grandTotal",
			"posProfile",
			"allowDoctypeSwitch",
			"lockedDoctype",
			"prepaidAmount",
			"orderTotal",
			"allowPartialPayment",
			"singleModeOfPayment",
			"codOrder",
		],
		emits: ["payment-completed", "update:modelValue"],
		template: `<div v-if="modelValue" class="stub-payment" :data-locked="lockedDoctype" :data-prepaid="prepaidAmount" :data-order-total="orderTotal" :data-grand-total="grandTotal" :data-partial="allowPartialPayment" :data-single="singleModeOfPayment" :data-cod-order="codOrder ? 'true' : 'false'">
			<button @click="$emit('payment-completed', { payments: grandTotal > 0 ? [{ mode_of_payment: 'Tunai', amount: 1500000 }] : [] })">
				Selesaikan pembayaran
			</button>
			<button @click="$emit('payment-completed', { payments: [{ mode_of_payment: 'Transfer BCA', amount: 1500000 }], transfer: { nextend_transfer_pengirim: 'Budi' } })">
				Bayar transfer
			</button>
		</div>`,
	},
}));
globalThis.__ = (s, args = []) => String(s).replace(/\{(\d+)\}/g, (_, i) => args[i]);

import AmbilPesananDialog from "@/components/sale/AmbilPesananDialog.vue";

const GRUP = {
	kode_grup: "SOG5",
	orders: [
		{
			name: "TXSO5-00001",
			company: "MAJU JAYA PT",
			customer: "CUST-1",
			shift: "_T-PG7-SHIFT",
			total: 1500000,
			uang_muka: 1000000,
			sisa: 500000,
			items: [
				{
					so_detail: "SOD-PT",
					item_code: "PAIL",
					item_name: "Pail",
					qty: 15,
					sisa_qty: 15,
					rate: 100000,
					warehouse: "UTAMA - MJP",
				},
			],
		},
		{
			name: "PJR5-00001",
			company: "BUANA INDAH SENTOSA, CV",
			customer: "CUST-1",
			shift: "_T-PG7-SHIFT",
			total: 500000,
			uang_muka: 0,
			sisa: 500000,
			ruang_dp: 500000,
			items: [
				{
					so_detail: "SOD-CV",
					item_code: "PAIL",
					item_name: "Pail",
					qty: 5,
					sisa_qty: 5,
					rate: 100000,
					warehouse: "UTAMA - BISC",
				},
			],
		},
	],
};

const NOTA = {
	name: "TXPJR5-00001",
	doctype: "Sales Invoice",
	docstatus: 1,
	kode_grup: "SOG5",
	posa_split_ref: "abc123",
	pos_profile: "Kasir",
	invoices: [
		{
			name: "TXPJR5-00001",
			company: "MAJU JAYA PT",
			grand_total: 1500000,
			total_advance: 1000000,
			outstanding_amount: 0,
		},
		{
			name: "PJR5-00001",
			company: "BUANA INDAH SENTOSA, CV",
			grand_total: 500000,
			total_advance: 0,
			outstanding_amount: 0,
		},
	],
};

// Server preview of a delivery (nextend pratinjau_pengiriman)
const pratinjau = (over = {}) => ({
	kode_grup: "SOG5",
	notas: [
		{ order: "TXSO5-00001", company: "MAJU JAYA PT", grand_total: 1500000, uang_muka: 1000000, tagihan: 500000 },
		{ order: "PJR5-00001", company: "BUANA INDAH SENTOSA, CV", grand_total: 500000, uang_muka: 0, tagihan: 500000 },
	],
	tagihan_baru: 1000000,
	tagihan_nota_lama: 0,
	total_tagihan: 1000000,
	terakhir: true,
	is_cicilan: false,
	minimal_bayar: 1000000,
	alasan: "Pengiriman terakhir wajib lunas: Rp 1.000.000.",
	...over,
});
let preview = pratinjau();

beforeEach(() => {
	call.mockReset();
	showError.mockReset();
	showSuccess.mockReset();
	preview = pratinjau();
	call.mockImplementation(async (method) => {
		if (method.endsWith("get_pesanan_grup")) return GRUP;
		if (method.endsWith("pratinjau_pengiriman")) return preview;
		if (method.endsWith("buat_nota_dari_grup")) return NOTA;
	});
});

async function open() {
	const wrapper = mount(AmbilPesananDialog, {
		props: { modelValue: false, posProfile: "Kasir", currency: "IDR" },
		global: { mocks: { __: globalThis.__ } },
	});
	await wrapper.setProps({ modelValue: true });
	await flushPromises();
	return wrapper;
}

async function cari(wrapper, kode = "SOG5") {
	await wrapper.find("input[type=text]").setValue(kode);
	await wrapper
		.findAll("button")
		.find((b) => b.text() === "Cari")
		.trigger("click");
	await flushPromises();
	// The delivery preview is asked 300 ms after the qty settle
	await new Promise((r) => setTimeout(r, 350));
	await flushPromises();
}

const DAFTAR = [
	{
		kode_grup: "SOG5-LAMA",
		customer: "CUST",
		customer_name: "Pak Budi",
		delivery_date: "2026-11-30",
		orders: [{ name: "TXSO5-00009", company: "PT" }],
		total: 1000000,
		uang_muka: 400000,
		sisa: 600000,
	},
	{
		kode_grup: "SOG5-BARU",
		customer: "CUST2",
		customer_name: "Bu Sari",
		delivery_date: null,
		orders: [{ name: "SO5-00010", company: "CV" }],
		total: 200000,
		uang_muka: 0,
		sisa: 200000,
	},
];

describe("AmbilPesananDialog", () => {
	it("Kepala Toko: isi pesanan terlihat, tanpa kirim, bayar, maupun hitung stok", async () => {
		const wrapper = await open();
		await wrapper.setProps({ tanpaBayar: true });
		await cari(wrapper);

		expect(wrapper.text()).toContain("Pail");
		expect(wrapper.find('[data-test="tanpa-bayar"]').text()).toContain(
			"Pengiriman dan pembayaran pesanan ini diselesaikan kasir. Sebutkan kode SOG5 ke kasir."
		);
		expect(wrapper.find('[data-test="kirim-SOD-PT"]').exists()).toBe(false);
		const tombol = wrapper.findAll("button").map((b) => b.text());
		for (const label of ["Bayar", "Checkout", "Kirim tanpa bayar", "Dikirim"]) {
			expect(tombol).not.toContain(label);
		}
		expect(tombol).toContain("Tutup Pesanan");
		const dipanggil = call.mock.calls.map(([method]) => method);
		expect(dipanggil.some((m) => /stok_gudang_pengiriman|pratinjau_pengiriman/.test(m))).toBe(false);
	});

	it("menampilkan Sales Order aktif cabang dan membuka grup yang diklik", async () => {
		call.mockImplementation(async (method) => {
			if (method.endsWith("daftar_pesanan_aktif")) return DAFTAR;
			if (method.endsWith("get_pesanan_grup")) return GRUP;
		});
		const wrapper = await open();

		expect(call).toHaveBeenCalledWith("nextend.penjualan_grup.api.daftar_pesanan_aktif", {
			pos_profile: "Kasir",
		});
		expect(wrapper.text()).toContain("SOG5-LAMA");
		expect(wrapper.text()).toContain("Bu Sari");
		expect(wrapper.text()).toContain("600.000");

		// Kotak kode juga menyaring daftar.
		await wrapper.find("input[type=text]").setValue("sari");
		expect(wrapper.text()).not.toContain("SOG5-LAMA");
		expect(wrapper.text()).toContain("SOG5-BARU");

		await wrapper.find("input[type=text]").setValue("");
		await wrapper.findAll("tbody tr")[0].trigger("click");
		await flushPromises();
		expect(call).toHaveBeenCalledWith("nextend.penjualan_grup.api.get_pesanan_grup", {
			kode_grup: "SOG5-LAMA",
		});
		expect(wrapper.text()).toContain("TXSO5-00001");
		expect(wrapper.text()).toContain("Kembali ke daftar Sales Order");
	});

	it("Sales Order yang lunas lewat DP tetap melewati checkout sebelum jadi invoice", async () => {
		const lunas = {
			...GRUP,
			orders: GRUP.orders.map((order) => ({ ...order, uang_muka: order.total, sisa: 0 })),
		};
		preview = pratinjau({
			notas: [
				{ order: "TXSO5-00001", company: "MAJU JAYA PT", grand_total: 1500000, uang_muka: 1500000, tagihan: 0 },
				{ order: "PJR5-00001", company: "BUANA INDAH SENTOSA, CV", grand_total: 500000, uang_muka: 500000, tagihan: 0 },
			],
			tagihan_baru: 0,
			total_tagihan: 0,
			minimal_bayar: 0,
		});
		call.mockImplementation(async (method) => {
			if (method.endsWith("get_pesanan_grup")) return lunas;
			if (method.endsWith("pratinjau_pengiriman")) return preview;
			if (method.endsWith("buat_nota_dari_grup")) return NOTA;
		});
		const wrapper = await open();
		await cari(wrapper);
		await wrapper
			.findAll("button")
			.find((b) => b.text() === "Checkout")
			.trigger("click");
		await flushPromises();

		// Belum ada invoice sebelum kasir mengonfirmasi di checkout.
		const payment = wrapper.find(".stub-payment");
		expect(payment.exists()).toBe(true);
		expect(payment.attributes("data-grand-total")).toBe("0");
		expect(payment.attributes("data-prepaid")).toBe("2000000");
		expect(call).not.toHaveBeenCalledWith(
			"nextend.penjualan_grup.api.buat_nota_dari_grup",
			expect.anything()
		);

		await wrapper
			.findAll("button")
			.find((b) => b.text() === "Selesaikan pembayaran")
			.trigger("click");
		await flushPromises();
		expect(call).toHaveBeenCalledWith("nextend.penjualan_grup.api.buat_nota_dari_grup", {
			kode_grup: "SOG5",
			payments: [],
			pos_profile: "Kasir",
			qty: JSON.stringify({ "SOD-PT": 15, "SOD-CV": 5 }),
			pengiriman: null,
			transfer: null,
		});
		expect(wrapper.text()).toContain("TXPJR5-00001");
	});

	it("dialog bayar nota dari Sales Order mengunci pilihan ke Invoice", async () => {
		const wrapper = await open();
		await cari(wrapper);
		await wrapper
			.findAll("button")
			.find((b) => b.text() === "Bayar")
			.trigger("click");
		await flushPromises();
		const payment = wrapper.find(".stub-payment");
		expect(payment.attributes("data-locked")).toBe("Sales Invoice");
		// Total SO 2.000.000 = uang muka 1.000.000 + kekurangan 1.000.000
		expect(payment.attributes("data-prepaid")).toBe("1000000");
		expect(payment.attributes("data-grand-total")).toBe("1000000");
		expect(payment.attributes("data-order-total")).toBe("2000000");
	});

	it("menampilkan pesanan grup, uang muka, dan sisa yang belum ditagih", async () => {
		const wrapper = await open();
		await cari(wrapper);

		expect(call).toHaveBeenCalledWith("nextend.penjualan_grup.api.get_pesanan_grup", {
			kode_grup: "SOG5",
		});
		expect(wrapper.text()).toContain("TXSO5-00001");
		expect(wrapper.text()).toContain("PJR5-00001");
		expect(wrapper.text()).toContain("Pail");
		expect(wrapper.text()).toContain("1.500.000");
		expect(wrapper.text()).toContain("500.000");
	});

	it("menampilkan pesan saat kode grup tidak ditemukan", async () => {
		call.mockImplementation(async () => {
			throw new Error("Kode grup SOG-SALAH tidak ditemukan.");
		});
		const wrapper = await open();
		await cari(wrapper, "SOG-SALAH");

		expect(wrapper.text()).toContain("tidak ditemukan");
		expect(showError).toHaveBeenCalled();
		expect(wrapper.text()).not.toContain("TXSO5-00001");
	});

	it("tidak menawarkan pindah qty antar Sales Order (fitur dihapus 2026-11-29)", async () => {
		const wrapper = await open();
		await cari(wrapper);

		expect(wrapper.findAll("button").some((b) => b.text() === "Ajukan pindah")).toBe(false);
	});

	it("membayar sisa pesanan lewat dialog bayar dan mengirim payload yang benar", async () => {
		const wrapper = await open();
		await cari(wrapper);

		await wrapper
			.findAll("button")
			.find((b) => b.text() === "Bayar")
			.trigger("click");
		await flushPromises();
		await wrapper
			.findAll("button")
			.find((b) => b.text() === "Selesaikan pembayaran")
			.trigger("click");
		await flushPromises();

		expect(call).toHaveBeenCalledWith("nextend.penjualan_grup.api.buat_nota_dari_grup", {
			kode_grup: "SOG5",
			payments: [{ mode_of_payment: "Tunai", amount: 1500000 }],
			pos_profile: "Kasir",
			qty: JSON.stringify({ "SOD-PT": 15, "SOD-CV": 5 }),
			pengiriman: null,
			transfer: null,
		});
		expect(wrapper.text()).toContain("TXPJR5-00001");
		expect(wrapper.text()).toContain("Cetak PJR5-00001");
		expect(wrapper.text()).not.toContain("Kembalian");
	});

	it("menampilkan kembalian dari server", async () => {
		call.mockImplementation(async (method) => {
			if (method.endsWith("get_pesanan_grup")) return GRUP;
			if (method.endsWith("pratinjau_pengiriman")) return preview;
			if (method.endsWith("buat_nota_dari_grup")) return { ...NOTA, change_amount: 50000 };
		});
		const wrapper = await open();
		await cari(wrapper);
		await wrapper
			.findAll("button")
			.find((b) => b.text() === "Bayar")
			.trigger("click");
		await flushPromises();
		await wrapper
			.findAll("button")
			.find((b) => b.text() === "Selesaikan pembayaran")
			.trigger("click");
		await flushPromises();

		expect(wrapper.text()).toContain("Kembalian");
	});

	// --- Pengiriman bertahap (plan 2026-11-29 Fase 4) ----------------------------

	const qtyInput = (wrapper, soDetail) => wrapper.find(`[data-test="kirim-${soDetail}"]`);
	const tombol = (wrapper, text) => wrapper.findAll("button").find((b) => b.text() === text);

	it("mengirim sebagian qty dan meminta pratinjau tagihannya", async () => {
		const wrapper = await open();
		await cari(wrapper);
		await qtyInput(wrapper, "SOD-PT").setValue("8");
		await qtyInput(wrapper, "SOD-CV").setValue("0");
		await flushPromises();
		await new Promise((r) => setTimeout(r, 350));
		await flushPromises();
		expect(call).toHaveBeenLastCalledWith("nextend.penjualan_grup.api.pratinjau_pengiriman", {
			kode_grup: "SOG5",
			qty: JSON.stringify({ "SOD-PT": 8 }),
			pengiriman: null,
			pos_profile: "Kasir",
		});
	});

	it("menolak qty melebihi sisa dengan alasan tertulis", async () => {
		const wrapper = await open();
		await cari(wrapper);
		await qtyInput(wrapper, "SOD-PT").setValue("16");
		await flushPromises();
		expect(wrapper.text()).toContain("Melebihi sisa 15");
		expect(tombol(wrapper, "Bayar").attributes("disabled")).toBeDefined();
	});

	it("menampilkan alasan wajib lunas dan badge pengiriman terakhir", async () => {
		const wrapper = await open();
		await cari(wrapper);
		await new Promise((r) => setTimeout(r, 350));
		await flushPromises();
		expect(wrapper.find('[data-test="kirim-terakhir"]').exists()).toBe(true);
		expect(wrapper.find('[data-test="kirim-alasan"]').text()).toContain("wajib lunas");
		expect(tombol(wrapper, "Kirim tanpa bayar")).toBeUndefined();
		await tombol(wrapper, "Bayar").trigger("click");
		await flushPromises();
		const stub = wrapper.find(".stub-payment");
		expect(stub.attributes("data-grand-total")).toBe("1000000");
		expect(stub.attributes("data-partial")).toBe("false");
		expect(stub.attributes("data-single")).not.toBe("false");
	});

	it("customer cicil boleh kirim tanpa bayar", async () => {
		preview = pratinjau({
			terakhir: false,
			is_cicilan: true,
			minimal_bayar: 0,
			alasan: "Customer boleh cicil: pengiriman ini boleh dibayar sebagian atau tidak dibayar.",
		});
		const wrapper = await open();
		await cari(wrapper);
		await new Promise((r) => setTimeout(r, 350));
		await flushPromises();
		await tombol(wrapper, "Kirim tanpa bayar").trigger("click");
		await flushPromises();
		expect(call).toHaveBeenCalledWith(
			"nextend.penjualan_grup.api.buat_nota_dari_grup",
			expect.objectContaining({ kode_grup: "SOG5", payments: [] })
		);
	});

	it("dikirim wajib alamat dan mengirim data pengiriman", async () => {
		preview = pratinjau({ minimal_bayar: 0, alasan: "Dikirim + Bayar di Tempat" });
		const wrapper = await open();
		await cari(wrapper);
		await tombol(wrapper, "Dikirim").trigger("click");
		await flushPromises();
		expect(wrapper.text()).toContain("Isi alamat kirim");
		const jalur = wrapper.get('[data-test="jalur-pengiriman"]');
		expect(jalur.get('[data-route="Pusat"]').element.checked).toBe(true);
		await jalur.get('[data-route="Cabang"]').setValue(true);
		await wrapper.find('[data-test="kirim-alamat"]').setValue("Jl. Mawar 1");
		await wrapper.find('[data-test="kirim-cod"]').setValue(true);
		await new Promise((r) => setTimeout(r, 350));
		await flushPromises();
		await tombol(wrapper, "Kirim tanpa bayar").trigger("click");
		await flushPromises();
		const payload = call.mock.calls.find(([m]) => m.endsWith("buat_nota_dari_grup"))[1];
		expect(JSON.parse(payload.pengiriman)).toEqual({
			dikirim: 1,
			bayar_di_tempat: 1,
			alamat: "Jl. Mawar 1",
			jalur_kirim: "Cabang",
			catatan: "",
		});
	});

	it("COD tanpa DP: info tidak perlu tambah pembayaran dan checkout tetap membawa mode COD", async () => {
		preview = pratinjau({
			notas: [
				{ order: "TXSO5-00001", company: "MAJU JAYA PT", grand_total: 1500000, uang_muka: 0, tagihan: 1500000 },
				{ order: "PJR5-00001", company: "BUANA INDAH SENTOSA, CV", grand_total: 500000, uang_muka: 0, tagihan: 500000 },
			],
			tagihan_baru: 2000000,
			total_tagihan: 2000000,
			minimal_bayar: 0,
			alasan: "Dikirim + Bayar di Tempat: boleh belum lunas, sopir menagih di tempat.",
		});
		const wrapper = await open();
		await cari(wrapper);
		await tombol(wrapper, "Dikirim").trigger("click");
		await flushPromises();
		await wrapper.find('[data-test="kirim-alamat"]').setValue("Jl. Mawar 1");
		await wrapper.find('[data-test="kirim-cod"]').setValue(true);
		await new Promise((r) => setTimeout(r, 350));
		await flushPromises();
		const info = wrapper.find('[data-test="cod-tanpa-dp"]');
		expect(info.exists()).toBe(true);
		expect(info.text()).toContain("tidak perlu menambahkan pembayaran di kasir");
		expect(info.text()).toContain("Rp 2.000.000");
		const bold = info.find("b.font-bold");
		expect(bold.exists()).toBe(true);
		expect(bold.text()).toBe(
			"Tidak perlu menambahkan pembayaran jika tidak ada pembayaran muka dari pelanggan."
		);
		expect(tombol(wrapper, "Bayar")).toBeUndefined();
		await tombol(wrapper, "Checkout").trigger("click");
		await flushPromises();
		const stub = wrapper.find(".stub-payment");
		expect(stub.exists()).toBe(true);
		expect(stub.attributes("data-cod-order")).toBe("true");
		expect(stub.attributes("data-prepaid")).toBe("0");
	});

	it("menolak bayar di bawah minimal sebelum memanggil server", async () => {
		// Stub pays 1.500.000; this delivery asks at least 2.000.000
		preview = pratinjau({ total_tagihan: 2000000, minimal_bayar: 2000000 });
		const wrapper = await open();
		await cari(wrapper);
		await tombol(wrapper, "Bayar").trigger("click");
		await flushPromises();
		await tombol(wrapper, "Selesaikan pembayaran").trigger("click");
		await flushPromises();
		expect(call.mock.calls.some(([m]) => m.endsWith("buat_nota_dari_grup"))).toBe(false);
		expect(showError).toHaveBeenCalledWith(expect.stringContaining("Minimal bayar"));
	});

	it("tidak ada lagi tombol Tambah DP: pesanan baru lunas saat dibuat", async () => {
		const wrapper = await open();
		await cari(wrapper);
		expect(tombol(wrapper, "Tambah DP")).toBeUndefined();
		expect(wrapper.text()).not.toContain("Tambah DP");
	});

	// --- SO offline: Perlu Dicek (plan 2026-11-29 Fase 6) ------------------------

	const cek = (over = {}) => ({
		...GRUP,
		perlu_cek: true,
		catatan_cek: "Pembagian gudang berubah karena stok berubah",
		boleh_tandai_cek: true,
		...over,
	});

	it("menandai pesanan offline yang perlu dicek beserta catatannya", async () => {
		call.mockImplementation(async (method) => {
			if (method.endsWith("daftar_pesanan_aktif"))
				return [{ kode_grup: "SOG5", customer_name: "Budi", orders: [{ name: "SO5" }], total: 1, sisa: 1, perlu_cek: true }];
			if (method.endsWith("get_pesanan_grup")) return cek();
			if (method.endsWith("pratinjau_pengiriman")) return preview;
			if (method.endsWith("tandai_sudah_dicek")) return { kode_grup: "SOG5" };
		});
		const wrapper = await open();
		expect(wrapper.find('[data-test="badge-perlu-cek"]').exists()).toBe(true);
		await cari(wrapper);
		expect(wrapper.find('[data-test="perlu-cek"]').text()).toContain("Pembagian gudang berubah");
		await tombol(wrapper, "Sudah dicek").trigger("click");
		await flushPromises();
		expect(call).toHaveBeenCalledWith("nextend.penjualan_grup.api.tandai_sudah_dicek", { kode_grup: "SOG5" });
	});

	it("kasir melihat perlu dicek tanpa tombol, dengan keterangan siapa yang memutuskan", async () => {
		call.mockImplementation(async (method) => {
			if (method.endsWith("get_pesanan_grup")) return cek({ boleh_tandai_cek: false });
			if (method.endsWith("pratinjau_pengiriman")) return preview;
		});
		const wrapper = await open();
		await cari(wrapper);
		expect(tombol(wrapper, "Sudah dicek")).toBeUndefined();
		expect(wrapper.find('[data-test="perlu-cek"]').text()).toContain("Kepala Toko");
	});
	// --- Tutup pesanan (plan 2026-11-30) ----------------------------------------

	const beku = (over = {}) => ({
		...GRUP,
		status_tutup: "Menunggu Persetujuan",
		dibekukan: true,
		pesan_beku: "Pesanan SOG5 sedang ditutup (Menunggu Persetujuan), diajukan dengan alasan: Barang habis.",
		boleh_putuskan_tutup: false,
		...over,
	});

	it("menandai Sales Order yang sedang ditutup di daftar", async () => {
		call.mockImplementation(async (method) => {
			if (method.endsWith("daftar_pesanan_aktif"))
				return [{ ...DAFTAR[0], status_tutup: "Menunggu Pembayaran" }];
		});
		const wrapper = await open();
		expect(wrapper.find('[data-test="badge-tutup"]').text()).toContain("Menunggu Pembayaran");
	});

	it("kasir mengajukan tutup pesanan dengan alasan wajib", async () => {
		let grupNow = GRUP;
		call.mockImplementation(async (method) => {
			if (method.endsWith("get_pesanan_grup")) return grupNow;
			if (method.endsWith("pratinjau_pengiriman")) return preview;
			if (method.endsWith("ajukan_tutup")) {
				grupNow = beku();
				return { kode_grup: "SOG5" };
			}
		});
		const wrapper = await open();
		await cari(wrapper);
		await tombol(wrapper, "Tutup Pesanan").trigger("click");
		expect(tombol(wrapper, "Ajukan Tutup").attributes("disabled")).toBeDefined();
		await wrapper.find('[data-test="alasan-tutup"]').setValue("Barang habis");
		await tombol(wrapper, "Ajukan Tutup").trigger("click");
		await flushPromises();
		expect(call).toHaveBeenCalledWith("nextend.penjualan_grup.tutup.ajukan_tutup", {
			kode_grup: "SOG5",
			alasan: "Barang habis",
			pos_profile: "Kasir",
		});
		expect(wrapper.find('[data-test="tutup-beku"]').text()).toContain("Barang habis");
	});

	it("grup yang dibekukan tidak bisa dikirim, dengan alasannya", async () => {
		call.mockImplementation(async (method) => {
			if (method.endsWith("get_pesanan_grup")) return beku();
			if (method.endsWith("pratinjau_pengiriman")) return preview;
		});
		const wrapper = await open();
		await cari(wrapper);
		expect(call.mock.calls.some(([m]) => m.endsWith("pratinjau_pengiriman"))).toBe(false);
		expect(tombol(wrapper, "Bayar").attributes("disabled")).toBeDefined();
		expect(tombol(wrapper, "Tutup Pesanan")).toBeUndefined();
		expect(wrapper.find('[data-test="kirim-blok"]').text()).toContain("sedang ditutup");
		expect(wrapper.text()).toContain("Menunggu keputusan Kepala Toko");
		expect(tombol(wrapper, "Setujui Tutup")).toBeUndefined();
	});

	it("kepala toko menyetujui atau menolak dengan alasan", async () => {
		call.mockImplementation(async (method) => {
			if (method.endsWith("get_pesanan_grup")) return beku({ boleh_putuskan_tutup: true });
			if (method.endsWith("daftar_pesanan_aktif")) return [];
			if (method.endsWith("tolak_tutup") || method.endsWith("setujui_tutup")) return {};
		});
		const wrapper = await open();
		await cari(wrapper);
		expect(tombol(wrapper, "Tolak").attributes("disabled")).toBeDefined();
		await wrapper.find('[data-test="alasan-tolak"]').setValue("Barang datang besok");
		await tombol(wrapper, "Tolak").trigger("click");
		await flushPromises();
		expect(call).toHaveBeenCalledWith("nextend.penjualan_grup.tutup.tolak_tutup", {
			kode_grup: "SOG5",
			alasan: "Barang datang besok",
		});

		await tombol(wrapper, "Setujui Tutup").trigger("click");
		await flushPromises();
		expect(call).toHaveBeenCalledWith("nextend.penjualan_grup.tutup.setujui_tutup", {
			kode_grup: "SOG5",
			perlakuan: null,
		});
		expect(wrapper.text()).not.toContain("TXSO5-00001");
	});

	it("sisa uang muka wajib dipilih dikembalikan atau dititip sebelum menyetujui", async () => {
		call.mockImplementation(async (method) => {
			if (method.endsWith("get_pesanan_grup")) return beku({ boleh_putuskan_tutup: true, sisa_uang_muka: 500000 });
			if (method.endsWith("daftar_pesanan_aktif")) return [];
			if (method.endsWith("setujui_tutup")) return {};
		});
		const wrapper = await open();
		await cari(wrapper);
		expect(wrapper.find('[data-test="pilihan-dana"]').text()).toContain("Dititip");
		expect(tombol(wrapper, "Setujui Tutup").attributes("disabled")).toBeDefined();
		expect(wrapper.find('[data-test="tutup-beku"]').text()).toContain("Pilih dulu sisa uang muka");
		await wrapper.find('[data-test="pilih-Dititip"]').setValue(true);
		expect(tombol(wrapper, "Setujui Tutup").attributes("disabled")).toBeUndefined();
		await tombol(wrapper, "Setujui Tutup").trigger("click");
		await flushPromises();
		expect(call).toHaveBeenCalledWith("nextend.penjualan_grup.tutup.setujui_tutup", {
			kode_grup: "SOG5",
			perlakuan: "Dititip",
		});
	});

	it("menampilkan alasan pengajuan tutup yang ditolak", async () => {
		call.mockImplementation(async (method) => {
			if (method.endsWith("get_pesanan_grup"))
				return { ...GRUP, status_tutup: "Ditolak", dibekukan: false, alasan_tolak_tutup: "Barang datang besok" };
			if (method.endsWith("pratinjau_pengiriman")) return preview;
		});
		const wrapper = await open();
		await cari(wrapper);
		expect(wrapper.find('[data-test="tutup-ditolak"]').text()).toContain("Barang datang besok");
		expect(tombol(wrapper, "Tutup Pesanan")).toBeDefined();
	});

	it("nota pengiriman dibayar transfer: kirim data transfer dan tunggu cek treasury", async () => {
		const held = { status: "menunggu_cek", jenis: "pengiriman", name: "PJR5-00001", cek: [] };
		call.mockImplementation(async (method) => {
			if (method.endsWith("get_pesanan_grup")) return GRUP;
			if (method.endsWith("pratinjau_pengiriman")) return preview;
			if (method.endsWith("buat_nota_dari_grup")) return held;
		});
		const wrapper = await open();
		await cari(wrapper);
		await tombol(wrapper, "Bayar").trigger("click");
		await flushPromises();
		await tombol(wrapper, "Bayar transfer").trigger("click");
		await flushPromises();

		expect(call).toHaveBeenCalledWith(
			"nextend.penjualan_grup.api.buat_nota_dari_grup",
			expect.objectContaining({ transfer: JSON.stringify({ nextend_transfer_pengirim: "Budi" }) })
		);
		expect(wrapper.emitted("menunggu")).toEqual([[held]]);
		expect(showSuccess).not.toHaveBeenCalled();
	});

	it("dibuka dari SO Siap Kirim langsung mencari kode grupnya", async () => {
		const wrapper = mount(AmbilPesananDialog, {
			props: { modelValue: false, posProfile: "Kasir", currency: "IDR", initialKode: "SOG5" },
			global: { mocks: { __: globalThis.__ } },
		});
		await wrapper.setProps({ modelValue: true });
		await flushPromises();
		expect(call).toHaveBeenCalledWith("nextend.penjualan_grup.api.get_pesanan_grup", expect.objectContaining({ kode_grup: "SOG5" }));
		expect(call).not.toHaveBeenCalledWith(expect.stringMatching(/daftar/), expect.anything());
	});
});

// -- Lunas pill and the warehouse for each line (plan 2026-12-20) -------------------

const stokResp = (over = {}) => ({
	kode_grup: "SOG5",
	bisa_kirim: true,
	alasan: null,
	rows: {
		"SOD-PT": {
			item_code: "PAIL",
			uom: "Nos",
			butuh_stok: true,
			maks_qty: 9,
			gudang: [
				{ warehouse: "UTAMA - MJP", stok: 6 },
				{ warehouse: "KERTAJAYA - MJP", stok: 3 },
			],
			alokasi: [
				{ warehouse: "UTAMA - MJP", qty: 6 },
				{ warehouse: "KERTAJAYA - MJP", qty: 3 },
			],
			alasan: null,
		},
		"SOD-CV": {
			item_code: "PAIL",
			uom: "Nos",
			butuh_stok: true,
			maks_qty: 0,
			gudang: [{ warehouse: "UTAMA - BISC", stok: 0 }],
			alokasi: [],
			alasan: "Stok Pail kosong di semua gudang cabang BUANA INDAH SENTOSA, CV (UTAMA - BISC).",
		},
	},
	...over,
});

function mockStok(resp) {
	call.mockImplementation(async (method) => {
		if (method.endsWith("get_pesanan_grup")) return GRUP;
		if (method.endsWith("stok_gudang_pengiriman")) return typeof resp === "function" ? resp() : resp;
		if (method.endsWith("pratinjau_pengiriman")) return preview;
		if (method.endsWith("buat_nota_dari_grup")) return NOTA;
	});
}

describe("AmbilPesananDialog - Lunas", () => {
	it("memberi label Lunas hijau di daftar dan di pesanan saat sisa tagihan 0", async () => {
		const lunas = { ...GRUP, orders: [{ ...GRUP.orders[0], sisa: 0 }, GRUP.orders[1]] };
		call.mockImplementation(async (method) => {
			if (method.endsWith("daftar_pesanan_aktif"))
				return [{ ...DAFTAR[0], sisa: 0 }, DAFTAR[1]];
			if (method.endsWith("get_pesanan_grup")) return lunas;
		});
		const wrapper = await open();
		const pil = wrapper.findAll('[data-test="lunas-grup"]');
		expect(pil).toHaveLength(1);
		expect(pil[0].text()).toBe("Lunas");
		expect(pil[0].classes()).toEqual(expect.arrayContaining(["bg-[#E3F4E8]", "text-[#1F6B3A]"]));
		const barisLunas = wrapper.findAll("tbody tr")[0];
		expect(barisLunas.text()).not.toContain("Rp 0");
		expect(wrapper.findAll("tbody tr")[1].text()).toContain("200.000");

		await wrapper.findAll("tbody tr")[0].trigger("click");
		await flushPromises();
		const order = wrapper.find('[data-test="lunas-order"]');
		expect(order.exists()).toBe(true);
		expect(order.text()).toBe("Lunas");
		expect(wrapper.findAll('[data-test="lunas-order"]')).toHaveLength(1);
	});
});

describe("AmbilPesananDialog - gudang asal", () => {
	it("menampilkan pembagian gudang dan stok tiap gudang, qty dipotong ke stok", async () => {
		mockStok(stokResp());
		const wrapper = await open();
		await cari(wrapper);

		const pt = wrapper.find('[data-test="gudang-SOD-PT"]');
		expect(pt.findAll('[data-test="chip-gudang"]').map((c) => c.text())).toEqual([
			"UTAMA - MJP: 6",
			"KERTAJAYA - MJP: 3",
		]);
		expect(pt.find('[data-test="stok-gudang"]').text()).toContain("UTAMA - MJP: stok 6");
		expect(pt.find('[data-test="stok-gudang"]').text()).toContain("KERTAJAYA - MJP: stok 3");
		// Sisa pesanan 15 tapi stok hanya 9: qty awal dipotong, sisanya tetap di pesanan.
		expect(wrapper.find('[data-test="kirim-SOD-PT"]').element.value).toBe("9");
		expect(wrapper.find('[data-test="kirim-SOD-PT"]').attributes("max")).toBe("9");
	});

	it("baris tanpa stok di gudang manapun: qty dikunci dengan alasan, yang lain tetap bisa diproses", async () => {
		mockStok(stokResp());
		const wrapper = await open();
		await cari(wrapper);

		const cv = wrapper.find('[data-test="gudang-SOD-CV"]');
		expect(cv.find('[data-test="stok-kosong"]').text()).toContain("kosong di semua gudang cabang");
		expect(wrapper.find('[data-test="kirim-SOD-CV"]').attributes("disabled")).toBeDefined();
		expect(wrapper.find('[data-test="kirim-SOD-CV"]').element.value).toBe("0");
		// Baris PT masih punya stok, jadi tombol Bayar tidak terkunci oleh baris CV.
		expect(wrapper.find('[data-test="kirim-blok"]').exists()).toBe(false);
	});

	it("tombol proses terkunci dengan alasan bila tidak ada stok sama sekali", async () => {
		mockStok(
			stokResp({
				bisa_kirim: false,
				alasan: "Tidak ada stok di gudang manapun untuk barang pesanan ini, jadi belum bisa diproses.",
				rows: {
					"SOD-PT": { ...stokResp().rows["SOD-PT"], maks_qty: 0, alokasi: [], alasan: "Stok Pail kosong." },
					"SOD-CV": stokResp().rows["SOD-CV"],
				},
			})
		);
		const wrapper = await open();
		await cari(wrapper);

		expect(wrapper.find('[data-test="kirim-blok"]').text()).toContain("Tidak ada stok di gudang manapun");
		const bayar = wrapper.findAll("button").find((b) => b.text() === "Bayar");
		expect(bayar.attributes("disabled")).toBeDefined();
		expect(call.mock.calls.some(([m]) => m.endsWith("pratinjau_pengiriman"))).toBe(false);
	});

	it("kasir mengganti gudang: pilihan dikirim ke stok, pratinjau, dan nota", async () => {
		mockStok(stokResp());
		const wrapper = await open();
		await cari(wrapper);

		await wrapper.find('[data-test="pilih-gudang-SOD-PT"]').setValue("KERTAJAYA - MJP");
		await flushPromises();
		await new Promise((r) => setTimeout(r, 350));
		await flushPromises();

		const gudang = JSON.stringify({ "SOD-PT": "KERTAJAYA - MJP" });
		const stokCall = call.mock.calls.filter(([m]) => m.endsWith("stok_gudang_pengiriman")).at(-1);
		expect(stokCall[1].gudang).toBe(gudang);
		expect(JSON.parse(stokCall[1].qty)).toEqual({ "SOD-PT": 9 });
		const preCall = call.mock.calls.filter(([m]) => m.endsWith("pratinjau_pengiriman")).at(-1);
		expect(preCall[1].gudang).toBe(gudang);

		await wrapper
			.findAll("button")
			.find((b) => b.text() === "Bayar")
			.trigger("click");
		await flushPromises();
		await wrapper
			.findAll(".stub-payment button")
			.find((b) => b.text().includes("Selesaikan"))
			.trigger("click");
		await flushPromises();
		const nota = call.mock.calls.find(([m]) => m.endsWith("buat_nota_dari_grup"));
		expect(nota[1].gudang).toBe(gudang);
		expect(nota[1].qty).toBe(JSON.stringify({ "SOD-PT": 9 }));
	});

	it("qty di atas stok ditolak dengan alasan di dekat kolom", async () => {
		mockStok(stokResp());
		const wrapper = await open();
		await cari(wrapper);
		await wrapper.find('[data-test="kirim-SOD-PT"]').setValue("12");
		await flushPromises();
		expect(wrapper.text()).toContain("Stok gudang hanya cukup 9; sisanya tetap di pesanan");
		expect(wrapper.find('[data-test="kirim-blok"]').text()).toContain("Perbaiki qty kirim");
	});
});

describe("AmbilPesananDialog - gudang cabang lain", () => {
	const LUAR = "SUDIRMAN - MJP";
	const resp = (perlu, over = {}) =>
		stokResp({
			rows: {
				"SOD-PT": {
					...stokResp().rows["SOD-PT"],
					gudang: [
						{ warehouse: "UTAMA - MJP", stok: 9 },
						{ warehouse: LUAR, stok: 20, luar: true },
					],
					alokasi: [{ warehouse: perlu ? LUAR : "UTAMA - MJP", qty: 9 }],
					perlu_persetujuan: perlu,
					stok_sendiri: 9,
					...over,
				},
			},
		});
	const DITAHAN = { name: "TXPJR5-1", requires_approval: true, kode_grup: "SOG5", lines: [] };
	const tunggu = async () => {
		await flushPromises();
		await new Promise((r) => setTimeout(r, 350));
		await flushPromises();
	};

	async function pilihLuar(tagihan) {
		call.mockImplementation(async (method, args) => {
			if (method.endsWith("get_pesanan_grup")) return GRUP;
			if (method.endsWith("stok_gudang_pengiriman")) return resp(args.gudang !== "{}");
			if (method.endsWith("pratinjau_pengiriman"))
				return { ...preview, total_tagihan: tagihan, minimal_bayar: tagihan };
			if (method.endsWith("buat_nota_dari_grup")) return DITAHAN;
		});
		const wrapper = await open();
		await cari(wrapper);
		await wrapper.find('[data-test="pilih-gudang-SOD-PT"]').setValue(LUAR);
		await tunggu();
		return wrapper;
	}

	it("minta alasan, lalu nota ditahan sampai Kepala Toko menyetujui", async () => {
		const wrapper = await pilihLuar(0);
		expect(wrapper.find('[data-test="kirim-blok"]').text()).toContain("Isi alasan ambil Pail");
		await wrapper.find('[data-test="alasan-gudang-SOD-PT"]').setValue("Dekat proyek");
		await tunggu();
		expect(wrapper.find('[data-test="kirim-blok"]').exists()).toBe(false);

		await wrapper
			.findAll("button")
			.find((b) => b.text() === "Checkout")
			.trigger("click");
		await flushPromises();
		const selesai = wrapper.findAll(".stub-payment button").find((b) => b.text().includes("Selesaikan"));
		if (selesai) await selesai.trigger("click");
		await flushPromises();
		const nota = call.mock.calls.find(([m]) => m.endsWith("buat_nota_dari_grup"));
		expect(JSON.parse(nota[1].alasan_gudang)).toEqual({ "SOD-PT": "Dekat proyek" });
		expect(wrapper.emitted("approval")[0][0]).toMatchObject({ name: "TXPJR5-1" });
	});

	it("masih ada tagihan: dijelaskan sebelum kasir menekan Bayar", async () => {
		const wrapper = await pilihLuar(500000);
		await wrapper.find('[data-test="alasan-gudang-SOD-PT"]').setValue("Dekat proyek");
		await tunggu();
		expect(wrapper.find('[data-test="kirim-blok"]').text()).toContain("Masih ada tagihan Rp 500.000");
	});

	it("pengiriman yang masih ditahan bisa dibuka lagi dari pesanannya", async () => {
		const tertahan = { name: "TXPJR5-1", doctype: "Sales Invoice", approval_rejected: false, lines: [] };
		call.mockImplementation(async (method) => {
			if (method.endsWith("get_pesanan_grup")) return { ...GRUP, tertahan };
			if (method.endsWith("stok_gudang_pengiriman")) return stokResp();
		});
		const wrapper = await open();
		await cari(wrapper);
		const banner = wrapper.find('[data-test="kirim-tertahan"]');
		expect(banner.text()).toContain("TXPJR5-1 masih menunggu persetujuan Kepala Toko");
		await banner.find("button").trigger("click");
		expect(wrapper.emitted("approval")[0][0]).toMatchObject({ name: "TXPJR5-1", kode_grup: GRUP.kode_grup });
		const bayar = wrapper.findAll("button").find((b) => ["Bayar", "Checkout"].includes(b.text()));
		expect(bayar.attributes("disabled")).toBeDefined();
	});

	it("stok sendiri kosong: gudang cabang lain tetap bisa dipilih", async () => {
		mockStok(resp(false, { maks_qty: 0, alokasi: [], alasan: "Stok Pail kosong di cabang ini." }));
		const wrapper = await open();
		await cari(wrapper);
		const pilih = wrapper.find('[data-test="pilih-gudang-SOD-PT"]');
		expect(pilih.exists()).toBe(true);
		expect(pilih.text()).toContain("cabang lain");
	});
});

describe("AmbilPesananDialog: saldo pelanggan", () => {
	// The server answers with bills already net of the credit when pakai_saldo is sent.
	const pakaiSaldo = (penuh) => {
		call.mockImplementation(async (method, args) => {
			if (method.endsWith("get_pesanan_grup")) return GRUP;
			if (method.endsWith("buat_nota_dari_grup")) return { ...NOTA, saldo: penuh ? 1000000 : 300000 };
			if (method.endsWith("pratinjau_pengiriman")) {
				const dipakai = args.pakai_saldo ? (penuh ? 1000000 : 300000) : 0;
				return pratinjau({
					tagihan_baru: 1000000 - dipakai,
					total_tagihan: 1000000 - dipakai,
					minimal_bayar: 1000000 - dipakai,
					saldo_bisa: penuh ? 1000000 : 300000,
					saldo_alasan: null,
					saldo_dipakai: dipakai,
				});
			}
		});
	};
	const centang = async (wrapper) => {
		await wrapper.find('[data-test="pakai-saldo"]').setValue(true);
		await new Promise((r) => setTimeout(r, 350));
		await flushPromises();
	};
	const tombol = (wrapper, label) => wrapper.findAll("button").find((b) => b.text() === label);

	it("sebagian: menampilkan saldo, yang dipakai, sisa bayar, lalu mengirim nominalnya", async () => {
		pakaiSaldo(false);
		const wrapper = await open();
		await cari(wrapper);
		expect(wrapper.find('[data-test="saldo"]').text()).toContain("Bisa dipakai Rp 300.000");
		expect(wrapper.find('[data-test="saldo-dipakai"]').exists()).toBe(false);
		await centang(wrapper);
		expect(wrapper.find('[data-test="saldo-dipakai"]').text()).toContain("Rp 300.000");
		expect(wrapper.text()).toContain("Sisa yang harus dibayar");
		expect(wrapper.text()).toContain("Rp 700.000");
		// 1.000.000 dikurangi saldo 300.000 = 700.000: baris tagihan tetap sebelum potongan.
		expect(wrapper.find('[data-test="tagihan-kirim"]').text()).toBe("Rp 1.000.000");

		await tombol(wrapper, "Bayar").trigger("click");
		await flushPromises();
		expect(wrapper.find(".stub-payment").attributes("data-grand-total")).toBe("700000");
		await tombol(wrapper, "Selesaikan pembayaran").trigger("click");
		await flushPromises();
		const payload = call.mock.calls.find(([m]) => m.endsWith("buat_nota_dari_grup"))[1];
		expect(payload.saldo).toBe(300000);
		expect(wrapper.find('[data-test="saldo-terpakai"]').text()).toContain("Rp 300.000");
	});

	it("lunas dari saldo: disimpan tanpa dialog bayar", async () => {
		pakaiSaldo(true);
		const wrapper = await open();
		await cari(wrapper);
		await centang(wrapper);
		expect(tombol(wrapper, "Bayar")).toBeUndefined();
		await wrapper.find('[data-test="simpan-saldo"]').trigger("click");
		await flushPromises();
		expect(wrapper.find(".stub-payment").exists()).toBe(false);
		const payload = call.mock.calls.find(([m]) => m.endsWith("buat_nota_dari_grup"))[1];
		expect(payload.payments).toEqual([]);
		expect(payload.saldo).toBe(1000000);
	});

	it("saldo milik perusahaan lain: alasannya tampil, tanpa kotak centang", async () => {
		preview = pratinjau({
			saldo_bisa: 0,
			saldo_dipakai: 0,
			saldo_alasan: "Pelanggan punya saldo Rp 50.000 dari PT, tetapi tagihan ini milik CV.",
		});
		const wrapper = await open();
		await cari(wrapper);
		expect(wrapper.find('[data-test="pakai-saldo"]').exists()).toBe(false);
		expect(wrapper.find('[data-test="saldo-alasan"]').text()).toContain("saldo Rp 50.000");
	});

	it("tanpa saldo: tidak ada bagian saldo", async () => {
		const wrapper = await open();
		await cari(wrapper);
		expect(wrapper.find('[data-test="saldo"]').exists()).toBe(false);
	});

	it("saldo berubah saat disimpan: pesan tampil dan tagihan dihitung ulang", async () => {
		pakaiSaldo(true);
		const wrapper = await open();
		await cari(wrapper);
		await centang(wrapper);
		const dasar = call.getMockImplementation();
		call.mockImplementation(async (method, args) => {
			if (method.endsWith("buat_nota_dari_grup")) throw new Error("Saldo pelanggan berubah.");
			return dasar(method, args);
		});
		const hitung = () => call.mock.calls.filter(([m]) => m.endsWith("pratinjau_pengiriman")).length;
		const sebelum = hitung();
		await wrapper.find('[data-test="simpan-saldo"]').trigger("click");
		await new Promise((r) => setTimeout(r, 350));
		await flushPromises();
		expect(showError).toHaveBeenCalledWith("Saldo pelanggan berubah.");
		expect(hitung()).toBe(sebelum + 1);
	});
});
