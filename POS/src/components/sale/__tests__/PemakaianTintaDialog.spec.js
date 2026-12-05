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

import PemakaianTintaDialog from "@/components/sale/PemakaianTintaDialog.vue";

const PREVIEW_OK = {
	errors: [],
	rows: [
		{ row_no: 2, item_code: "PRP-YEL", item_name: "Yellow", qty: 3, stock_uom: "Liter", status: "ok", messages: [] },
		{ row_no: 3, item_code: "PRP-RED", item_name: "Red", qty: 9, stock_uom: "Liter", status: "warning",
			messages: ["Stok saat ini 2 Liter, kurang dari pemakaian - akan Pending."] },
	],
	summary: { ok: 1, warning: 1, error: 0 },
	can_submit: true,
};
const PREVIEW_BAD = {
	errors: ["Periode beririsan dengan upload lain di gudang ini: PMT-0001"],
	rows: [{ row_no: 2, item_code: "XX", qty: false, status: "error", messages: ["Item XX tidak ditemukan."] }],
	summary: { ok: 0, warning: 0, error: 1 },
	can_submit: false,
};

const MACHINE_FORMAT = {
	name: "Dulux Colorlab",
	brand: "DULUX",
	jenis_proses: "Rincian Tinta",
	satuan_mesin: "Shot Dulux",
	konversi: "1 Shot Dulux = 0,462 Mililiter",
};
const MACHINE_OK = {
	can_submit: true,
	errors: [],
	format: { name: "Dulux Colorlab", brand: "DULUX", jenis_proses: "Rincian Tinta", versi: 1, satuan_mesin: "Shot Dulux" },
	alasan: [],
	sheet: {
		baris_header: 1,
		terbaca: true,
		columns: [
			{ huruf: "B", header: "DeliveryId", peran: ["No. Job"] },
			{ huruf: "AG", header: "NumberOfCans", peran: ["Jumlah Kaleng Cat Jadi"] },
			{ huruf: "DI", header: "PasteAmnt1", peran: ["Jumlah Tinta 1"] },
		],
		rows: [
			{ row_no: 3646, cells: [{ nilai: "826246", hasil: "" }, { nilai: "2", hasil: "" }, { nilai: "3.12", hasil: "x 2 kaleng = 6.24" }] },
		],
	},
	counts: {
		baru: 5, sudah_diimpor: 0, sebelum_mulai: 1, di_luar_periode: 2, penyesuaian: 0,
		punya_hpp_mesin: true, hpp_mesin_total: 58750.5, kaleng: 8,
	},
	periode: { dari: "2026-10-12", sampai: "2026-10-14" },
	rows: [
		{
			row_no: 1,
			kode: "NO1",
			item_code: "IMT-NO1",
			item_name: "Tinta NO1",
			jumlah_mesin: 605.61,
			satuan_mesin: "Shot Dulux",
			faktor: 0.4620937,
			qty: 279.849,
			stock_uom: "Mililiter",
			status: "ok",
			messages: [],
		},
	],
	summary: { ok: 1, warning: 0, error: 0 },
	jobs: [
		{ no_job: "826248", waktu: "2026-10-14 15:36:01", warna: "Light Charcoal", kaleng: 2, biaya: 18460.99, hpp_mesin: 19500.25,
			status_cocok: "Tanpa Nota", sales_invoice: null, hpp_nota: 0, selisih_biaya: 0, job_induk: null },
	],
	jobs_total: 5,
	nota_kurang: [],
	nota_tanpa_job: [],
};

// Template global memakai bentuk preview file mesin (job per baris), tanpa lembar Excel.
const GLOBAL_OK = {
	...MACHINE_OK,
	format: { name: "Template Global PROPAN", brand: "PROPAN", jenis_proses: "Rincian Tinta", versi: null, satuan_mesin: "Mililiter" },
	sheet: null,
	periode: { dari: "2026-09-30", sampai: "2026-09-30" },
};
const GLOBAL_BAD = {
	...GLOBAL_OK,
	can_submit: false,
	errors: ["Baris 3: Nama Colorant XX tidak dikenal untuk brand ini"],
	alasan: ["Isi file tidak sesuai format - lihat pesan merah di atas. Hubungi Stock Manager."],
	rows: [],
	jobs: [],
};

const REPORT = {
	periode: { dari: "2026-10-12", sampai: "2026-10-14" },
	brands: [
		{
			brand: "DULUX", potong_stok: true, jobs: 5, kaleng: 8,
			tinta: [
				{ kode: "NO1", item_code: "IMT-NO1", item_name: "Tinta NO1", jobs: 5, jumlah_mesin: 605.61,
					satuan_mesin: "Shot Dulux", faktor: 0.4620937, qty_stok: 279.849, stock_uom: "Mililiter" },
			],
			daftar_job: [
				{ no_job: "824247", waktu: "2026-10-12 09:36:16", warna: "Light Charcoal", base: "T911A", kaleng: 3,
					impor: "IMT-26-10-0001", pemakaian_tinta: "PMT-0003", status_cocok: "Tanpa Nota",
					sales_invoice: null },
			],
			daftar_job_total: 5,
		},
		{
			brand: "AVIAN", potong_stok: false, jobs: 2, kaleng: 2, tinta: [],
			daftar_job: [], daftar_job_total: 2,
		},
	],
};

function respond(preview, brands = ["NIPPON", "PROPAN", ""], machines = [MACHINE_FORMAT], report = REPORT) {
	call.mockImplementation(async (method) => {
		if (method.endsWith("list_uploads"))
			return [
				{ name: "PMT-0001", brand: "PROPAN", status: "Ada Pending", rows: 2, pending: 1, can_cancel: false },
				{ name: "PMT-0002", status: "Diajukan", rows: 1, pending: 0, can_cancel: true },
			];
		// Nama saja = brand tanpa format file mesin aktif.
		if (method.endsWith("get_template_brand_info"))
			return brands.map((brand) => (typeof brand === "string" ? { brand, mesin_sejak: null } : brand));
		if (method.endsWith("tinting_import.api.get_formats")) return machines;
		if (method.endsWith("template_global.preview")) return preview;
		if (method.endsWith("template_global.submit")) return "IMT-2609-0001";
		if (method.endsWith("tinting_import.api.preview")) return preview;
		if (method.endsWith("tinting_import.api.submit")) return "IMT-2610-0001";
		if (method.endsWith("tinting_import.api.report")) return report;
		if (method.endsWith("tinting_import.api.detail_impor")) {
			return {
				name: "IMT-2612-0001", status: "Tercatat", brand: "DULUX",
				jobs: [{ no_job: "824247", waktu: "2026-12-05 09:36:16", warna: "Light Charcoal", kaleng: 3,
					status_cocok: "Tanpa Nota", sales_invoice: null, hpp_mesin: null }],
				tinta: [{ kode: "NO1", item_code: "IMT-NO1", item_name: "Tinta NO1", jobs: 1,
					jumlah_mesin: 12.5, satuan_mesin: "Shot", faktor: 0.46 }],
			};
		}
	});
}

async function open() {
	const wrapper = mount(PemakaianTintaDialog, {
		props: { modelValue: false, warehouses: ["WH A", "WH B"], defaultWarehouse: "WH B" },
		global: { mocks: { __: globalThis.__ } },
	});
	await wrapper.setProps({ modelValue: true });
	await flushPromises();
	return wrapper;
}

function formatSelect(wrapper) {
	return wrapper.find('select[aria-label="Format"]');
}

function prosesButton(wrapper) {
	return wrapper.find('[data-test="proses"]');
}

async function proses(wrapper) {
	await prosesButton(wrapper).trigger("click");
	await flushPromises();
}

async function pickFile(wrapper) {
	const input = wrapper.find("input[type=file]");
	Object.defineProperty(input.element, "files", {
		value: [new File(["x"], "pakai.xlsx")],
		configurable: true,
	});
	await input.trigger("change");
	await flushPromises();
}

async function chooseFile(wrapper, { tanggal = "2026-09-30", brand = "PROPAN" } = {}) {
	await formatSelect(wrapper).setValue(`m:${brand}`);
	await wrapper.find('[data-test="tanggal"]').setValue(tanggal);
	await pickFile(wrapper);
	await proses(wrapper);
}

async function chooseMachineFile(wrapper, format = "Dulux Colorlab", { tanggal = "2026-10-14" } = {}) {
	await formatSelect(wrapper).setValue(`f:${format}`);
	await wrapper.find('[data-test="tanggal"]').setValue(tanggal);
	await pickFile(wrapper);
	await proses(wrapper);
}

const MACHINE_ARGS = {
	format_name: "Dulux Colorlab",
	warehouse: "WH B",
	file_url: "/private/files/pakai.xlsx",
	periode_dari: "2026-10-14",
	periode_sampai: "2026-10-14",
};

function tampilkan(wrapper) {
	return wrapper.findAll("button").find((b) => b.text() === "Tampilkan");
}

function batalkan(wrapper) {
	return wrapper.findAll("button").filter((b) => b.text() === "Batalkan");
}

function shown(wrapper, panel) {
	return !(wrapper.find(`[data-test="panel-${panel}"]`).attributes("style") || "").includes("display: none");
}

async function openTab(wrapper, name) {
	await wrapper.find(`[data-test="tab-${name}"]`).trigger("click");
}

function ajukan(wrapper) {
	return wrapper.findAll("button").find((b) => b.text() === "Ajukan");
}

describe("PemakaianTintaDialog", () => {
	beforeEach(() => {
		call.mockReset();
		globalThis.fetch = vi.fn(async () => ({
			ok: true,
			json: async () => ({ message: { file_url: "/private/files/pakai.xlsx" } }),
		}));
	});

	it("opens on the shift warehouse with its upload history and template link", async () => {
		respond(PREVIEW_OK);
		const wrapper = await open();
		expect(wrapper.find('[data-test="gudang-upload"]').element.value).toBe("WH B");
		expect(call).toHaveBeenCalledWith("nextend.pemakaian_tinta.list_uploads", { warehouse: "WH B" });
		expect(wrapper.text()).toContain("PMT-0001");
		expect(wrapper.text()).toContain("1 pending");
		expect(wrapper.text()).toContain("PROPAN ·");
		expect(wrapper.text()).toContain("(Tanpa Brand) ·");
	});

	it("one dropdown: file mesin per brand, template manual only for brands without one", async () => {
		respond(PREVIEW_OK, ["NIPPON", "PROPAN", "", { brand: "DULUX", mesin_sejak: "2026-10-01" }]);
		const wrapper = await open();
		expect(call).toHaveBeenCalledWith("nextend.pemakaian_tinta.get_template_brand_info", { warehouse: "WH B" });
		expect(wrapper.find('select[aria-label="Brand"]').exists()).toBe(false);
		const options = formatSelect(wrapper).findAll("option").map((o) => o.text());
		expect(options).toEqual([
			"Pilih format",
			"DULUX — File mesin Dulux Colorlab",
			"NIPPON — Template global",
			"PROPAN — Template global",
			"(Tanpa Brand) — Template global",
		]);
		expect(wrapper.find('[data-test="download-template"]').exists()).toBe(false);
		expect(wrapper.find('[data-test="download-template-nonaktif"]').exists()).toBe(true);

		await formatSelect(wrapper).setValue("m:NIPPON");
		const link = () => wrapper.find('[data-test="download-template"]');
		expect(link().attributes("href")).toContain("download_template?warehouse=WH%20B&brand=NIPPON");
		await formatSelect(wrapper).setValue("m:");
		expect(link().attributes("href")).toMatch(/&brand=$/);
		await formatSelect(wrapper).setValue("f:Dulux Colorlab");
		expect(link().attributes("href")).toContain("&brand=DULUX");
	});

	it("picks the only choice by itself", async () => {
		respond(PREVIEW_OK, ["AVIAN"], []);
		const wrapper = await open();
		expect(wrapper.find('[data-test="download-template"]').attributes("href")).toContain("&brand=AVIAN");
	});

	it("says when the branch has no tinta", async () => {
		respond(PREVIEW_OK, [], []);
		const wrapper = await open();
		expect(wrapper.text()).toContain("Belum ada tinta add on");
	});

	it("one date defaulting to today; nothing is uploaded before Proses", async () => {
		respond(PREVIEW_OK);
		const wrapper = await open();
		const tanggal = wrapper.find('[data-test="tanggal"]');
		expect(wrapper.find('[data-test="upload"]').findAll("input[type=date]")).toHaveLength(1);
		expect(tanggal.element.value).toMatch(/^\d{4}-\d{2}-\d{2}$/);
		expect(prosesButton(wrapper).element.disabled).toBe(true);

		await formatSelect(wrapper).setValue("m:PROPAN");
		await tanggal.setValue("");
		await pickFile(wrapper);
		expect(prosesButton(wrapper).element.disabled).toBe(true);
		await tanggal.setValue("2026-09-30");
		expect(prosesButton(wrapper).element.disabled).toBe(false);
		expect(globalThis.fetch).not.toHaveBeenCalled();
		expect(call).not.toHaveBeenCalledWith("nextend.pemakaian_tinta.preview_upload", expect.anything());
	});

	it("changing the date after Proses clears the preview", async () => {
		respond(MACHINE_OK);
		const wrapper = await open();
		await chooseMachineFile(wrapper);
		expect(ajukan(wrapper)).toBeDefined();
		await wrapper.find('[data-test="tanggal"]').setValue("2026-10-15");
		expect(ajukan(wrapper)).toBeUndefined();
		await proses(wrapper);
		expect(call).toHaveBeenLastCalledWith("nextend.tinting_import.api.preview", {
			...MACHINE_ARGS,
			periode_dari: "2026-10-15",
			periode_sampai: "2026-10-15",
		});
	});

	it("template global: previews per job and submits without approval", async () => {
		respond(GLOBAL_OK);
		const wrapper = await open();
		await chooseFile(wrapper);

		expect(call).toHaveBeenCalledWith("nextend.tinting_import.template_global.preview", {
			warehouse: "WH B",
			brand: "PROPAN",
			tanggal: "2026-09-30",
			file_url: "/private/files/pakai.xlsx",
		});
		expect(call).not.toHaveBeenCalledWith("nextend.pemakaian_tinta.preview_upload", expect.anything());
		expect(wrapper.text()).toContain("Template Global PROPAN");
		expect(wrapper.find('[data-test="cek-nota"]').exists()).toBe(true);
		expect(ajukan(wrapper).element.disabled).toBe(false);

		await ajukan(wrapper).trigger("click");
		await flushPromises();
		expect(call).toHaveBeenCalledWith("nextend.tinting_import.template_global.submit", {
			warehouse: "WH B",
			brand: "PROPAN",
			tanggal: "2026-09-30",
			file_url: "/private/files/pakai.xlsx",
		});
		expect(ajukan(wrapper)).toBeUndefined(); // preview cleared
	});

	it("blocks submitting while the template has errors", async () => {
		respond(GLOBAL_BAD);
		const wrapper = await open();
		await chooseFile(wrapper);
		expect(wrapper.text()).toContain("Nama Colorant XX tidak dikenal");
		expect(ajukan(wrapper).element.disabled).toBe(true);
	});

	it("warehouse sits next to the date; Riwayat has its own warehouse, period and brand filter", async () => {
		respond(GLOBAL_OK);
		const wrapper = await open();
		expect(wrapper.find('select[aria-label="Gudang Riwayat"]').exists()).toBe(true);
		const filter = wrapper.find('[data-test="filter-riwayat"]');
		expect(filter.find('[data-test="riwayat-brand"]').findAll("option").map((o) => o.text())).toEqual([
			"Semua",
			"DULUX",
			"NIPPON",
			"PROPAN",
			"(Tanpa Brand)",
		]);

		call.mockClear();
		await filter.find('[data-test="riwayat-dari"]').setValue("2026-10-01");
		await filter.find('[data-test="riwayat-sampai"]').setValue("2026-10-31");
		await filter.find('[data-test="riwayat-brand"]').setValue("PROPAN");
		await flushPromises();
		expect(call).toHaveBeenLastCalledWith("nextend.tinting_import.api.get_formats", { warehouse: "WH B" });
		expect(call).toHaveBeenCalledWith("nextend.pemakaian_tinta.list_uploads", {
			warehouse: "WH B",
			periode_dari: "2026-10-01",
			periode_sampai: "2026-10-31",
			brand: "PROPAN",
		});

		await wrapper.find('select[aria-label="Gudang Riwayat"]').setValue("WH A");
		await flushPromises();
		expect(wrapper.find('[data-test="gudang-upload"]').element.value).toBe("WH A");
		expect(call).toHaveBeenCalledWith("nextend.pemakaian_tinta.list_uploads", expect.objectContaining({ warehouse: "WH A" }));
	});

	it("shows a failed upload instead of a preview", async () => {
		respond(PREVIEW_OK);
		globalThis.fetch = vi.fn(async () => ({ ok: false, json: async () => ({ exception: "Too big" }) }));
		const wrapper = await open();
		await chooseFile(wrapper);
		expect(wrapper.text()).toContain("Too big");
		expect(ajukan(wrapper)).toBeUndefined();
	});

	it("shows the tinta unit and conversion of the chosen machine file", async () => {
		respond(MACHINE_OK);
		const wrapper = await open();
		expect(wrapper.find('[data-test="info-satuan"]').exists()).toBe(false);
		await formatSelect(wrapper).setValue("f:Dulux Colorlab");
		await flushPromises();
		const info = wrapper.find('[data-test="info-satuan"]');
		expect(info.text()).toContain("Shot Dulux");
		expect(info.text()).toContain("1 Shot Dulux = 0,462 Mililiter");
	});

	it("says the brand unit is not set yet instead of blocking the upload", async () => {
		respond(MACHINE_OK, undefined, [{ ...MACHINE_FORMAT, satuan_mesin: null, konversi: null }]);
		const wrapper = await open();
		await formatSelect(wrapper).setValue("f:Dulux Colorlab");
		await flushPromises();
		expect(wrapper.find('[data-test="info-satuan"]').text()).toContain("belum diatur");
	});

	it("does not show the unit info for the manual template", async () => {
		respond(MACHINE_OK);
		const wrapper = await open();
		await formatSelect(wrapper).setValue("m:PROPAN");
		await flushPromises();
		expect(wrapper.find('[data-test="info-satuan"]').exists()).toBe(false);
	});

	describe("tab", () => {
		it("opens on Tuang; Upload, Riwayat and Laporan are separate tabs", async () => {
			respond(PREVIEW_OK);
			const wrapper = await open();
			expect(shown(wrapper, "tuang")).toBe(true);
			expect(wrapper.find('[data-test="tab-tuang"]').attributes("aria-selected")).toBe("true");
			expect(wrapper.find('[data-test="tab-opname"]').exists()).toBe(true);

			await openTab(wrapper, "opname");
			expect(shown(wrapper, "opname")).toBe(true);
			await openTab(wrapper, "tuang");

			await openTab(wrapper, "upload");
			expect([shown(wrapper, "upload"), shown(wrapper, "riwayat"), shown(wrapper, "laporan")]).toEqual([
				true,
				false,
				false,
			]);
			expect(wrapper.find('[data-test="tab-riwayat"]').text().replace(/\s+/g, " ")).toBe("Riwayat (2)");

			await openTab(wrapper, "riwayat");
			expect([shown(wrapper, "upload"), shown(wrapper, "riwayat"), shown(wrapper, "laporan")]).toEqual([
				false,
				true,
				false,
			]);
			expect(wrapper.find('[data-test="panel-riwayat"]').text()).toContain("PMT-0002");

			await openTab(wrapper, "laporan");
			expect(shown(wrapper, "laporan")).toBe(true);
			expect(wrapper.find('[data-test="panel-laporan"]').find('[data-test="laporan"]').exists()).toBe(true);
		});

		it("keeps the preview when switching tabs", async () => {
			respond(MACHINE_OK);
			const wrapper = await open();
			await chooseMachineFile(wrapper);
			await openTab(wrapper, "laporan");
			await openTab(wrapper, "upload");
			expect(wrapper.find('[data-test="sheet"]').exists()).toBe(true);
			expect(ajukan(wrapper).element.disabled).toBe(false);
		});

		it("moves to Riwayat after Ajukan, and back to Tuang when reopened", async () => {
			respond(MACHINE_OK);
			const wrapper = await open();
			await openTab(wrapper, "upload");
			await chooseMachineFile(wrapper);
			await ajukan(wrapper).trigger("click");
			await flushPromises();
			expect(shown(wrapper, "riwayat")).toBe(true);

			await wrapper.setProps({ modelValue: false });
			await wrapper.setProps({ modelValue: true });
			await flushPromises();
			expect(shown(wrapper, "tuang")).toBe(true);
		});

		it("stays on Upload when Ajukan fails", async () => {
			respond(MACHINE_OK);
			const wrapper = await open();
			await openTab(wrapper, "upload");
			await chooseMachineFile(wrapper);
			call.mockImplementation(async (method) => {
				if (method.endsWith("tinting_import.api.submit")) throw new Error("Stok tidak cukup");
			});
			await ajukan(wrapper).trigger("click");
			await flushPromises();
			expect(shown(wrapper, "upload")).toBe(true);
		});

		it("shows a failed withdraw and a failed load inside Riwayat", async () => {
			respond(PREVIEW_OK);
			const wrapper = await open();
			await openTab(wrapper, "riwayat");
			call.mockImplementation(async () => {
				throw new Error("Server mati");
			});
			await wrapper.findAll("button").find((b) => b.text() === "Refresh").trigger("click");
			await flushPromises();
			expect(wrapper.find('[data-test="panel-riwayat"]').text()).toContain("Server mati");
		});
	});

	it("offers Batalkan only on uploads the server allows to withdraw", async () => {
		respond(PREVIEW_OK);
		const wrapper = await open();
		expect(batalkan(wrapper)).toHaveLength(1);

		globalThis.confirm = vi.fn(() => false);
		await batalkan(wrapper)[0].trigger("click");
		expect(call).not.toHaveBeenCalledWith("nextend.pemakaian_tinta.cancel_upload", expect.anything());

		globalThis.confirm = vi.fn(() => true);
		call.mockClear();
		await batalkan(wrapper)[0].trigger("click");
		await flushPromises();
		expect(call.mock.calls.map(([m]) => m)).toEqual([
			"nextend.pemakaian_tinta.cancel_upload",
			"nextend.pemakaian_tinta.list_uploads",
			"nextend.pemakaian_tinta.get_template_brand_info",
			"nextend.tinting_import.api.get_formats",
		]);
		expect(call).toHaveBeenCalledWith("nextend.pemakaian_tinta.cancel_upload", { name: "PMT-0002" });
	});

	it("opens the jobs of a history upload and keeps Batalkan", async () => {
		respond(PREVIEW_OK);
		const base = call.getMockImplementation();
		call.mockImplementation(async (method, args) => {
			if (method.endsWith("list_uploads"))
				return [{ name: "IMT-2612-0001", status: "Tercatat", sumber: "File Mesin", brand: "DULUX", rows: 1, pending: 0, can_cancel: true }];
			return base(method, args);
		});
		const wrapper = await open();
		expect(wrapper.find('[data-test="riwayat-detail"]').exists()).toBe(false);
		await wrapper.find('[data-test="riwayat-buka"]').trigger("click");
		await flushPromises();
		expect(call).toHaveBeenCalledWith("nextend.tinting_import.api.detail_impor", { name: "IMT-2612-0001" });
		const text = wrapper.find('[data-test="riwayat-detail"]').text();
		expect(text).toContain("824247");
		expect(text).toContain("Light Charcoal");
		expect(text).toContain("Tanpa Nota");
		expect(text).toContain("Tinta NO1");
		expect(text).not.toMatch(/biaya|cost/i);
		expect(batalkan(wrapper)).toHaveLength(1);

		await wrapper.find('[data-test="riwayat-buka"]').trigger("click");
		expect(wrapper.find('[data-test="riwayat-detail"]').exists()).toBe(false);
	});

	it("cancels a history upload through the Impor endpoint", async () => {
		respond(PREVIEW_OK);
		const base = call.getMockImplementation();
		call.mockImplementation(async (method, args) => {
			if (method.endsWith("list_uploads"))
				return [{ name: "IMT-2612-0001", status: "Tercatat", sumber: "File Mesin", rows: 1, pending: 0, can_cancel: true }];
			return base(method, args);
		});
		globalThis.confirm = vi.fn(() => true);
		const wrapper = await open();
		await batalkan(wrapper)[0].trigger("click");
		await flushPromises();
		expect(call).toHaveBeenCalledWith("nextend.tinting_import.api.cancel_history", { name: "IMT-2612-0001" });
		expect(call).not.toHaveBeenCalledWith("nextend.pemakaian_tinta.cancel_upload", expect.anything());
	});

	it("does not offer Lihat isi on a manual-template upload", async () => {
		respond(PREVIEW_OK);
		const wrapper = await open();
		expect(wrapper.find('[data-test="riwayat-buka"]').exists()).toBe(false);
	});

	it("shows why opening an upload failed", async () => {
		respond(PREVIEW_OK);
		const base = call.getMockImplementation();
		call.mockImplementation(async (method, args) => {
			if (method.endsWith("list_uploads"))
				return [{ name: "IMT-2612-0001", status: "Tercatat", sumber: "File Mesin", rows: 1, pending: 0, can_cancel: false }];
			if (method.endsWith("detail_impor")) throw new Error("Bukan cabang Anda");
			return base(method, args);
		});
		const wrapper = await open();
		await wrapper.find('[data-test="riwayat-buka"]').trigger("click");
		await flushPromises();
		expect(wrapper.find('[data-test="panel-riwayat"]').text()).toContain("Bukan cabang Anda");
	});

	it("shows why a withdraw failed", async () => {
		respond(PREVIEW_OK);
		const wrapper = await open();
		call.mockImplementation(async () => {
			throw new Error("Hanya upload berstatus Diajukan yang bisa dibatalkan dari POS.");
		});
		globalThis.confirm = vi.fn(() => true);
		await batalkan(wrapper)[0].trigger("click");
		await flushPromises();
		expect(wrapper.text()).toContain("Hanya upload berstatus Diajukan");
	});

	// -- mesin tinting ------------------------------------------------------

	it("template global reads through its own endpoint, not the machine one", async () => {
		respond(GLOBAL_OK);
		const wrapper = await open();
		await chooseFile(wrapper);
		expect(call).toHaveBeenCalledWith("nextend.tinting_import.template_global.preview", expect.anything());
		expect(call).not.toHaveBeenCalledWith("nextend.tinting_import.api.preview", expect.anything());
		expect(wrapper.find('[data-test="download-template"]').attributes("href")).toContain(
			"/api/method/nextend.tinting_import.template_global.download_template?"
		);
	});

	it("reads a machine file for one date; template of its brand still downloadable", async () => {
		respond(MACHINE_OK);
		const wrapper = await open();
		await chooseMachineFile(wrapper);

		expect(wrapper.find('[data-test="download-template"]').attributes("href")).toContain("&brand=DULUX");
		expect(call).toHaveBeenCalledWith("nextend.tinting_import.api.preview", MACHINE_ARGS);
		expect(wrapper.text()).toContain("Stok tinta dipotong lewat Tuang Tinta");
	});

	it("names machine formats by brand", async () => {
		respond(
			MACHINE_OK,
			[{ brand: "DULUX", mesin_sejak: "2026-10-01" }, { brand: "PROPAN", mesin_sejak: "2026-10-01" }],
			[MACHINE_FORMAT, { ...MACHINE_FORMAT, name: "Propan Dispense", brand: "PROPAN", jenis_proses: "Hanya Riwayat" }]
		);
		const wrapper = await open();
		const options = formatSelect(wrapper).findAll("option").map((o) => o.text());
		expect(options).toEqual(["Pilih format", "DULUX — File mesin Dulux Colorlab", "PROPAN — File mesin Propan Dispense"]);
	});

	it("shows cans and total HPP Mesin, never the cost from the file", async () => {
		respond(MACHINE_OK);
		const wrapper = await open();
		await chooseMachineFile(wrapper);

		expect(wrapper.text()).toContain("8 kaleng");
		expect(wrapper.text()).toContain("HPP Mesin 58.750,50");
		expect(wrapper.text()).not.toContain("Cost");
		expect(wrapper.text()).not.toContain("65.041,17");
		// Tabel Cek Nota membandingkan HPP mesin (jumlah x harga stok), bukan kolom biaya di file.
		expect(wrapper.text()).toContain("HPP Mesin");
		expect(wrapper.text()).toContain("19.500,25");
		expect(wrapper.text()).not.toContain("18.460,99");
		expect(wrapper.text()).toContain("2 di luar periode");
		expect(wrapper.text()).toContain("1 sebelum tanggal hitung");
		expect(wrapper.text()).toContain("0 sudah pernah diunggah");
	});

	it("hides total HPP Mesin when no job could be valued", async () => {
		respond({ ...MACHINE_OK, counts: { ...MACHINE_OK.counts, punya_hpp_mesin: false, hpp_mesin_total: 0 } });
		const wrapper = await open();
		await chooseMachineFile(wrapper);

		expect(wrapper.text()).not.toContain("Cost");
		expect(wrapper.text()).not.toContain("HPP Mesin");
		expect(wrapper.text()).not.toContain("18.460,99");
	});

	it("shows machine and stock units with the conversion factor", async () => {
		respond(MACHINE_OK);
		const wrapper = await open();
		await chooseMachineFile(wrapper);

		expect(wrapper.text()).toContain("605.61 Shot Dulux");
		expect(wrapper.text()).toContain("0.4620937");
		expect(wrapper.text()).toContain("279.849 Mililiter");
	});

	it("shows only the processed columns like an Excel sheet", async () => {
		respond(MACHINE_OK);
		const wrapper = await open();
		await chooseMachineFile(wrapper);

		const sheet = wrapper.find('[data-test="sheet"]');
		const rows = sheet.findAll("tr").map((row) => row.findAll("th,td").map((cell) => cell.text()));
		expect(rows[0]).toEqual(["", "B", "AG", "DI"]);
		expect(rows[1]).toEqual(["", "No. Job", "Jumlah Kaleng Cat Jadi", "Jumlah Tinta 1"]);
		expect(rows[2]).toEqual(["1", "DeliveryId", "NumberOfCans", "PasteAmnt1"]);
		expect(rows[3][0]).toBe("…");
		expect(rows[4][0]).toBe("3646");
		expect(rows[4][3]).toContain("3.12");
		expect(rows[4][3]).toContain("→ x 2 kaleng = 6.24");
	});

	it("shows each colorant of a multi-line cell on its own line", async () => {
		respond({
			...MACHINE_OK,
			sheet: {
				...MACHINE_OK.sheet,
				columns: [{ huruf: "P", header: "Colorant", peran: ["Tinta"] }],
				rows: [{ row_no: 2, cells: [{ nilai: "8K1 = 2.9\n8R1 = 0.863\n", hasil: "8K1 2.9\n8R1 0.863" }] }],
			},
		});
		const wrapper = await open();
		await chooseMachineFile(wrapper);

		const [value, read] = wrapper.find('[data-test="sheet"]').findAll("tr")[3].findAll("td")[1].findAll("div");
		expect(value.classes()).toContain("whitespace-pre");
		expect(value.element.textContent).toBe("8K1 = 2.9\n8R1 = 0.863");
		expect(read.classes()).toContain("whitespace-pre");
		expect(read.element.textContent).toBe("→ 8K1 2.9\n8R1 0.863");
	});

	it("explains only the nota statuses found in the file, most urgent first", async () => {
		const job = MACHINE_OK.jobs[0];
		respond({
			...MACHINE_OK,
			jobs: [
				{ ...job, no_job: "1", status_cocok: "Cocok", sales_invoice: "SINV-1" },
				{ ...job, no_job: "2", status_cocok: "Tanpa Nota" },
				{ ...job, no_job: "3", status_cocok: "Tanpa Nota" },
			],
		});
		const wrapper = await open();
		await chooseMachineFile(wrapper);

		const section = wrapper.find('[data-test="cek-nota"]');
		expect(section.text()).toContain("Cek Nota per Job");
		expect(section.text()).not.toContain("Hasil Cocok dengan Nota");
		const legend = section.findAll('[data-test="keterangan-status"] li').map((item) => item.text());
		expect(legend).toHaveLength(2);
		expect(legend[0]).toMatch(/^Tanpa Nota \(2\): mesin mengaduk cat ini/);
		expect(legend[0]).toContain("Tidak menghalangi Ajukan");
		expect(legend[1]).toMatch(/^Cocok \(1\): notanya ada/);
	});

	it("blocks a machine file whose rows have errors", async () => {
		respond({
			...MACHINE_OK,
			can_submit: false,
			errors: ["Format file tidak sesuai"],
			alasan: ["3 kode tinta belum dipetakan ke Item. Stock Manager sudah diberi tahu."],
		});
		const wrapper = await open();
		await chooseMachineFile(wrapper);

		expect(wrapper.text()).toContain("Format file tidak sesuai");
		expect(wrapper.find('[data-test="alasan"]').text()).toContain("3 kode tinta belum dipetakan ke Item");
		expect(ajukan(wrapper).element.disabled).toBe(true);
	});

	it("shows a job without nota but still allows submitting", async () => {
		respond(MACHINE_OK);
		const wrapper = await open();
		await chooseMachineFile(wrapper);

		expect(wrapper.text()).toContain("Tanpa Nota");
		expect(ajukan(wrapper).element.disabled).toBe(false);

		await ajukan(wrapper).trigger("click");
		await flushPromises();
		expect(call).toHaveBeenCalledWith("nextend.tinting_import.api.submit", MACHINE_ARGS);
	});

	it("says machine uploads never change stock", async () => {
		respond({
			...MACHINE_OK,
			format: { ...MACHINE_OK.format, name: "Avian Dispense", jenis_proses: "Hanya Riwayat" },
		});
		const wrapper = await open();
		await chooseMachineFile(wrapper, "Dulux Colorlab");

		expect(wrapper.text()).toContain("riwayat tanpa rincian tinta");
		expect(wrapper.text()).toContain("Upload ini hanya riwayat pembanding.");
	});

	it("lists a history-only upload without a Batalkan button", async () => {
		respond(MACHINE_OK);
		call.mockImplementation(async (method) => {
			if (method.endsWith("list_uploads"))
				return [
					{ name: "IMT-2610-0001", brand: "AVIAN", status: "Tercatat", rows: 2, pending: 0,
						can_cancel: false, sumber: "File Mesin", periode_dari: "2026-10-14", periode_sampai: "2026-10-14" },
				];
			if (method.endsWith("get_template_brand_info")) return [];
			if (method.endsWith("tinting_import.api.get_formats")) return [];
		});
		const wrapper = await open();

		expect(wrapper.text()).toContain("IMT-2610-0001");
		expect(wrapper.text()).toContain("Tercatat");
		expect(wrapper.text()).toContain("2 job mesin");
		expect(batalkan(wrapper)).toHaveLength(0);
	});

	describe("laporan pemakaian tinta", () => {
		it("asks the report for the chosen period and brand", async () => {
			respond(MACHINE_OK, [], [MACHINE_FORMAT, { ...MACHINE_FORMAT, name: "Avian Dispense", brand: "AVIAN" }]);
			const wrapper = await open();
			const laporan = wrapper.find('[data-test="laporan"]');
			const options = laporan.find('select[aria-label="Brand Laporan"]').findAll("option").map((o) => o.text());
			expect(options).toEqual(["Semua", "AVIAN", "DULUX"]);

			const dates = laporan.findAll("input[type=date]");
			await dates[0].setValue("2026-10-12");
			await dates[1].setValue("2026-10-14");
			await laporan.find('select[aria-label="Brand Laporan"]').setValue("DULUX");
			await tampilkan(wrapper).trigger("click");
			await flushPromises();
			expect(call).toHaveBeenCalledWith("nextend.tinting_import.api.report", {
				warehouse: "WH B",
				periode_dari: "2026-10-12",
				periode_sampai: "2026-10-14",
				brand: "DULUX",
			});
		});

		it("shows tinta with machine and stock units, without cost from the file", async () => {
			respond(MACHINE_OK);
			const wrapper = await open();
			await tampilkan(wrapper).trigger("click");
			await flushPromises();

			const [dulux, avian] = wrapper.findAll('[data-test="laporan-brand"]');
			expect(dulux.text()).toContain("DULUX");
			expect(dulux.text()).toContain("5 job");
			expect(dulux.text()).toContain("8 kaleng");
			expect(dulux.text()).not.toContain("Cost");
			expect(dulux.text()).toContain("605.61 Shot Dulux");
			expect(dulux.text()).toContain("0.4620937");
			expect(dulux.text()).toContain("279.849 Mililiter");
			expect(dulux.text()).toContain("Daftar job (5)");
			expect(dulux.text()).not.toContain("6.188,75");
			expect(dulux.text()).toContain("IMT-26-10-0001");

			expect(avian.text()).toContain("riwayat");
			expect(avian.text()).toContain("Tanpa rincian tinta");
		});

		it("says when nothing was uploaded in the period", async () => {
			respond(MACHINE_OK, undefined, undefined, { periode: REPORT.periode, brands: [] });
			const wrapper = await open();
			await tampilkan(wrapper).trigger("click");
			await flushPromises();
			expect(wrapper.text()).toContain("Belum ada pemakaian tinta yang diunggah pada periode ini.");
		});
	});
});
