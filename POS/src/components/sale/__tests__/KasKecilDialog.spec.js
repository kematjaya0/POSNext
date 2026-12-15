// @vitest-environment jsdom
import { flushPromises, mount } from "@vue/test-utils"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

const call = vi.fn()
vi.mock("@/utils/apiWrapper", () => ({ call: (...args) => call(...args) }))
vi.mock("frappe-ui", () => ({
	Dialog: {
		props: ["options"],
		template:
			"<div><h2>{{ options.title }}</h2><slot name='body-content' /></div>",
	},
	Button: {
		props: ["disabled", "loading", "label"],
		template:
			'<button :disabled="disabled" @click="$emit(\'click\')">{{ label }}<slot /></button>',
		emits: ["click"],
	},
}))
globalThis.__ = (s, args = []) =>
	String(s).replace(/\{(\d+)\}/g, (_, i) => args[i])

import KasKecilDialog from "@/components/sale/KasKecilDialog.vue"

const BRANCH = "Test KK Sudirman"
const PERIODE = "PKK-TEST-1"

function cabang(overrides = {}) {
	return {
		warehouse_group: BRANCH,
		ada_pengaturan: true,
		company: "_Test WHG Company",
		plafon: 2_000_000,
		periode: PERIODE,
		status: "Terbuka",
		saldo_awal: 2_000_000,
		total_terima: 0,
		total_pengeluaran: 0,
		saldo_seharusnya: 1_105_000,
		uang_dihitung: 0,
		mutasi_menunggu: [],
		...overrides,
	}
}

function context(overrides = {}) {
	return {
		allowed: true,
		cabang: [cabang()],
		jenis: [
			{ name: "Bensin", batas: 300_000 },
			{ name: "Parkir", batas: 50_000 },
			{ name: "Upah Kuli", batas: 0 },
		],
		periode_lalu: [],
		...overrides,
	}
}

function rows(...rows) {
	return { periode: PERIODE, status: "Terbuka", rows }
}

beforeEach(() => {
	call.mockReset()
	call.mockImplementation(async (method, params) => {
		if (method.endsWith("get_context")) return context()
		if (method.endsWith("daftar")) return rows()
	})
})

async function open() {
	const wrapper = mount(KasKecilDialog, {
		props: { modelValue: false },
		global: { mocks: { __: globalThis.__ } },
	})
	await wrapper.setProps({ modelValue: true })
	await flushPromises()
	return wrapper
}

const button = (wrapper, label) =>
	wrapper.findAll("button").find((b) => b.text() === label)
const byPlaceholder = (wrapper, text) =>
	wrapper
		.findAll("input, textarea")
		.find((i) => i.attributes("placeholder") === text)
const allByPlaceholder = (wrapper, text) =>
	wrapper
		.findAll("input, textarea")
		.filter((i) => i.attributes("placeholder") === text)
const penerima = (wrapper) =>
	byPlaceholder(wrapper, "Kepada siapa uang diberikan")
const keterangan = (wrapper) =>
	byPlaceholder(wrapper, "Kegiatan apa dan untuk siapa")

afterEach(() => vi.unstubAllGlobals())

async function pilihFoto(wrapper) {
	vi.stubGlobal(
		"fetch",
		vi.fn(async () => ({
			ok: true,
			json: async () => ({ message: { file_url: "/files/bukti.png" } }),
		})),
	)
	const fileInput = wrapper.find('input[type="file"]')
	Object.defineProperty(fileInput.element, "files", {
		value: [new File(["x"], "bukti.png", { type: "image/png" })],
		configurable: true,
	})
	await fileInput.trigger("change")
	await flushPromises()
}

describe("KasKecilDialog", () => {
	it("shows the expected balance of the branch's open period", async () => {
		const wrapper = await open()
		expect(call).toHaveBeenCalledWith("nextend.kas_kecil.get_context")
		expect(call).toHaveBeenCalledWith("nextend.kas_kecil.daftar", {
			periode: PERIODE,
		})
		expect(wrapper.text()).toContain("Saldo seharusnya di tangan")
		expect(wrapper.text()).toContain(`Kas Kecil — ${BRANCH}`)
		expect(wrapper.text()).not.toContain("Saldo nyata")
		expect(wrapper.text()).toContain("1.105.000")
		expect(wrapper.text()).toContain("Terbuka")
	})

	it("asks for cash and shows no form before any float arrived", async () => {
		call.mockImplementation(async (method, params) => {
			if (method.endsWith("get_context"))
				return context({
					cabang: [
						cabang({
							periode: null,
							status: "Belum ada periode",
							saldo_seharusnya: 0,
						}),
					],
				})
			if (method.endsWith("daftar")) return rows()
		})
		const wrapper = await open()
		expect(wrapper.text()).toContain("Belum ada dana")
		expect(button(wrapper, "Catat Pengeluaran")).toBeUndefined()
		expect(button(wrapper, "Tutup Periode")).toBeUndefined()
	})

	it("offers one branch pick only when the head of store covers several", async () => {
		const wrapper = await open()
		expect(wrapper.findAll("select").length).toBe(2) // jenis + cara bayar

		call.mockImplementation(async (method, params) => {
			if (method.endsWith("get_context"))
				return context({
					cabang: [cabang(), cabang({ warehouse_group: "Test KK Lontar" })],
				})
			if (method.endsWith("daftar")) return rows()
		})
		await wrapper.setProps({ modelValue: false })
		await wrapper.setProps({ modelValue: true })
		await flushPromises()
		expect(wrapper.findAll("select").length).toBe(3)
		expect(wrapper.text()).toContain("Cabang")
	})

	it("shows the branch label in the title and the ditolak notice", async () => {
		call.mockImplementation(async (method) => {
			if (method.endsWith("get_context"))
				return context({
					cabang: [cabang({ label: "Toko Lontar" })],
					periode_lalu: [
						{
							name: "PKK-LAMA",
							warehouse_group: BRANCH,
							status: "Ditolak",
							perlu_perbaikan: [],
							ditolak: [
								{
									name: "KK-9",
									jenis: "Upah Kuli",
									total: 300_000,
									catatan_validasi: "Tanpa nota",
								},
							],
						},
					],
				})
			if (method.endsWith("daftar")) return rows()
		})
		const wrapper = await open()
		expect(wrapper.text()).toContain("Toko Lontar")
		expect(wrapper.text()).not.toContain(`— ${BRANCH}`)
		expect(wrapper.text()).toContain("Ditolak finance")
		expect(wrapper.text()).toContain("Upah Kuli")
		expect(wrapper.text()).toContain("Tanpa nota")
	})

	it("locks recording, closing and asking for funds while money is owed to accounting", async () => {
		call.mockImplementation(async (method) => {
			if (method.endsWith("get_context"))
				return context({
					cabang: [
						cabang({
							setor_menunggu: [
								{ name: "MKK-7", jumlah: 1_980_000, periode: "PKK-0" },
							],
						}),
					],
				})
			if (method.endsWith("daftar")) return rows()
		})
		const wrapper = await open()
		expect(wrapper.find("[data-test='kk-kunci']").text()).toContain(
			"Serahkan Rp 1.980.000 ke accounting dulu",
		)
		expect(wrapper.text()).not.toContain("Catat Pengeluaran")
		expect(wrapper.text()).not.toContain("Tutup Periode")
		expect(
			wrapper.find("[data-test='ajukan-buka']").attributes("disabled"),
		).toBeDefined()
	})

	it("shows no record or close form once the money went back to accounting", async () => {
		call.mockImplementation(async (method) => {
			if (method.endsWith("get_context"))
				return context({
					cabang: [
						cabang({
							saldo_seharusnya: 0,
							sisa_jatah: 2_000_000,
							dikembalikan: true,
						}),
					],
				})
			if (method.endsWith("daftar")) return rows()
		})
		const wrapper = await open()
		expect(wrapper.find("[data-test='kk-dikembalikan-info']").exists()).toBe(
			true,
		)
		expect(wrapper.text()).not.toContain("Tutup Periode")
		expect(
			wrapper.find("[data-test='ajukan-buka']").attributes("disabled"),
		).toBeUndefined()
	})

	it("shows the pending float and accepts it", async () => {
		call.mockImplementation(async (method, params) => {
			if (method.endsWith("get_context"))
				return context({
					cabang: [
						cabang({ mutasi_menunggu: [{ name: "MKC-1", jumlah: 2_000_000 }] }),
					],
				})
			if (method.endsWith("daftar")) return rows()
		})
		const wrapper = await open()
		expect(wrapper.text()).toContain(
			"Dana Rp 2.000.000 dari finance menunggu diterima",
		)
		await button(wrapper, "Terima").trigger("click")
		await flushPromises()
		expect(call).toHaveBeenCalledWith("nextend.kas_kecil.terima_dana", {
			name: "MKC-1",
		})
	})

	it("sends one expense with the head's typed numbers", async () => {
		const wrapper = await open()
		await wrapper.findAll("select")[0].setValue("Bensin")
		const nominal = byPlaceholder(wrapper, "Rp 0")
		await nominal.setValue("150.000")
		await nominal.trigger("input")
		await penerima(wrapper).setValue("Sopir")
		await keterangan(wrapper).setValue("Isi bensin mobil")
		await pilihFoto(wrapper)

		await button(wrapper, "Catat Pengeluaran").trigger("click")
		await flushPromises()

		const [, args] = call.mock.calls.find(([m]) => m.endsWith("simpan"))
		expect(args).toEqual({
			name: "",
			warehouse_group: BRANCH,
			jenis: "Bensin",
			total: 150_000,
			cara_bayar: "Tunai",
			penerima: "Sopir",
			keterangan: "Isi bensin mobil",
			bukti: expect.any(String),
		})
	})

	it("refuses to send past the per-type limit and says the limit", async () => {
		const wrapper = await open()
		await wrapper.findAll("select")[0].setValue("Parkir")
		const nominal = byPlaceholder(wrapper, "Rp 0")
		await nominal.setValue("80.000")
		await nominal.trigger("input")
		await penerima(wrapper).setValue("Satpam")
		await keterangan(wrapper).setValue("Parkir motor")
		await flushPromises()

		expect(wrapper.text()).toContain("Parkir maksimal Rp 50.000 per transaksi")
		expect(
			button(wrapper, "Catat Pengeluaran").attributes("disabled"),
		).not.toBeUndefined()
	})

	it("offers no limit for a type whose limit is zero", async () => {
		const wrapper = await open()
		await wrapper.findAll("select")[0].setValue("Upah Kuli")
		const nominal = byPlaceholder(wrapper, "Rp 0")
		await nominal.setValue("450.000")
		await nominal.trigger("input")
		await flushPromises()
		expect(wrapper.text()).not.toContain("maksimal Rp")
		expect(button(wrapper, "Catat Pengeluaran").exists()).toBe(true)
	})

	it("lists the period's expenses and deletes one after confirmation", async () => {
		const confirm = vi.fn(() => true)
		vi.stubGlobal("confirm", confirm)
		call.mockImplementation(async (method, params) => {
			if (method.endsWith("get_context")) return context()
			if (method.endsWith("daftar"))
				return rows({
					name: "PE-1",
					posting_date: "2026-12-02",
					jenis: "Bensin",
					total: 150_000,
					cara_bayar: "Tunai",
					penerima: "Sopir",
					keterangan: "Bensin",
					bukti: "/files/x.png",
					docstatus: 0,
					status_validasi: "",
					catatan_validasi: "",
				})
		})
		const wrapper = await open()
		expect(wrapper.text()).toContain("Bensin")
		await wrapper
			.findAll("button")
			.find((b) => b.text() === "Hapus")
			.trigger("click")
		await flushPromises()
		expect(confirm).toHaveBeenCalled()
		expect(call).toHaveBeenCalledWith("nextend.kas_kecil.hapus", {
			name: "PE-1",
		})
		vi.unstubAllGlobals()
	})

	it("offers no delete on a submitted expense", async () => {
		call.mockImplementation(async (method, params) => {
			if (method.endsWith("get_context")) return context()
			if (method.endsWith("daftar"))
				return rows({
					name: "PE-2",
					jenis: "Bensin",
					total: 150_000,
					cara_bayar: "Tunai",
					penerima: "Sopir",
					keterangan: "Bensin",
					docstatus: 1,
					status_validasi: "Diterima",
				})
		})
		const wrapper = await open()
		expect(
			wrapper.findAll("button").find((b) => b.text() === "Hapus"),
		).toBeUndefined()
	})

	it("shows the note of every expense that came back for correction", async () => {
		call.mockImplementation(async (method, params) => {
			if (method.endsWith("get_context"))
				return context({
					periode_lalu: [
						{
							name: "PKK-TEST-0",
							warehouse_group: BRANCH,
							status: "Perlu Perbaikan",
							perlu_perbaikan: [{ name: "PE-3" }],
						},
					],
				})
			if (method.endsWith("daftar"))
				return params?.periode === "PKK-TEST-0"
					? {
							periode: "PKK-TEST-0",
							status: "Perlu Perbaikan",
							rows: [
								{
									name: "PE-3",
									jenis: "Tol",
									total: 60_000,
									cara_bayar: "Tunai",
									penerima: "Sopir",
									keterangan: "Tol",
									docstatus: 0,
									status_validasi: "Perlu Perbaikan",
									catatan_validasi: "foto struk buram",
								},
							],
						}
					: rows()
		})
		const wrapper = await open()
		expect(wrapper.text()).toContain("1 pengeluaran perlu diperbaiki")
		expect(wrapper.text()).toContain("foto struk buram")
		await wrapper
			.findAll("button")
			.find((b) => b.text() === "Ajukan Ulang")
			.trigger("click")
		await flushPromises()
		expect(call).toHaveBeenCalledWith("nextend.kas_kecil.ajukan_ulang", {
			periode: "PKK-TEST-0",
		})
	})

	it("reports what the head counted against the expected balance before closing", async () => {
		const wrapper = await open()
		await byPlaceholder(wrapper, "Total dana di tangan").setValue("1.200.000")
		expect(wrapper.text()).toContain("Lebih")
		expect(wrapper.text()).toContain("95.000")
		await button(wrapper, "Tutup Periode").trigger("click")
		await flushPromises()
		const [, args] = call.mock.calls.find(([m]) => m.endsWith("tutup_periode"))
		expect(args).toEqual({
			warehouse_group: BRANCH,
			uang_dihitung: 1_200_000,
			periode: PERIODE,
		})
	})

	it("stays closed for a cashier who owns no branch", async () => {
		call.mockImplementation(async (method, params) => {
			if (method.endsWith("get_context"))
				return { allowed: false, cabang: [], jenis: [], periode_lalu: [] }
		})
		const wrapper = await open()
		expect(wrapper.text()).toContain("kepala toko atau wakil cabang")
		expect(wrapper.findAll("select").length).toBe(0)
	})
})
