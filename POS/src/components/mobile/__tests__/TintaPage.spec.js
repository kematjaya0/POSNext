// @vitest-environment jsdom
import { flushPromises, mount } from "@vue/test-utils"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

const call = vi.fn()
const confirmAction = vi.fn()
vi.mock("@/utils/apiWrapper", () => ({ call: (...a) => call(...a) }))
vi.mock("@/composables/useConfirm", () => ({ confirmAction: (...a) => confirmAction(...a) }))
vi.mock("frappe-ui", () => ({
	FeatherIcon: { template: "<i />" },
	Button: {
		props: ["disabled", "loading"],
		template: "<button :disabled=\"disabled\" @click=\"$emit('click')\"><slot /></button>",
		emits: ["click"],
	},
}))
globalThis.__ = (s, args = []) => String(s).replace(/\{(\d+)\}/g, (_, i) => args[i])

import TintaPage from "@/components/mobile/tinta/TintaPage.vue"
import { today } from "@/composables/usePemakaianTinta"

const IMPORT = "nextend.tinting_import.api"
const FORMAT = { name: "Dulux Colorlab", brand: "DULUX", jenis_proses: "Rincian Tinta", satuan_mesin: "Shot Dulux" }
const PREVIEW = {
	can_submit: true,
	errors: [],
	alasan: [],
	format: { name: "Dulux Colorlab", brand: "DULUX", jenis_proses: "Rincian Tinta", versi: 1 },
	counts: { baru: 3, kaleng: 4, sudah_diimpor: 1, di_luar_periode: 0, sebelum_mulai: 0, penyesuaian: 0, punya_hpp_mesin: true, hpp_mesin_total: 412345 },
	periode: { dari: "2026-12-14", sampai: "2026-12-14" },
	rows: [{ row_no: 1, kode: "NO1", item_code: "IMT-NO1", item_name: "Tinta NO1", jumlah_mesin: 6, satuan_mesin: "Shot Dulux", qty: 2.7, stock_uom: "Mililiter", status: "warning", messages: ["Stok kurang"] }],
	jobs: [
		{ no_job: "0412", waktu: "10:42", warna: "Putih", kaleng: 1, sales_invoice: null, status_cocok: "Tanpa Nota", hpp_mesin: 1000 },
		{ no_job: "0413", waktu: "11:00", warna: "Krem", kaleng: 2, sales_invoice: "SINV-1", status_cocok: "Cocok", hpp_mesin: 2000 },
		{ no_job: "0418", waktu: "13:05", warna: "Abu", kaleng: 1, sales_invoice: "SINV-2", status_cocok: "Selisih Biaya", hpp_mesin: 3000 },
	],
	nota_kurang: [],
	nota_tanpa_job: [],
	sheet: null,
}
const UPLOAD = { name: "IMT-0001", brand: "DULUX", sumber: "File Mesin", rows: 3, status: "Diajukan", periode_dari: "2026-12-01", periode_sampai: "2026-12-01", can_cancel: true }

let state
function respond() {
	call.mockImplementation(async (method, args) => {
		switch (method) {
			case "nextend.tuang_tinta.get_context":
				return { allowed: state.tuang, warehouse_groups: ["G1"], labels: {} }
			case "nextend.tuang_tinta.riwayat":
				return { items: [], jumlah_baru: state.menunggu }
			case "nextend.opname_kanister.riwayat":
				return []
			case "nextend.pemakaian_tinta.list_uploads":
				return state.uploads
			case "nextend.pemakaian_tinta.get_template_brand_info":
				return []
			case `${IMPORT}.get_formats`:
				return [FORMAT]
			case `${IMPORT}.preview`:
				return state.preview
			case `${IMPORT}.submit`:
				return "IMT-0002"
			case `${IMPORT}.cancel_history`:
				if (state.cancelError) throw { messages: [state.cancelError] }
				return null
			case `${IMPORT}.report`:
				return { brands: [] }
			default:
				return null
		}
	})
}

async function mountPage(props = {}) {
	const w = mount(TintaPage, {
		props: { warehouses: ["Toko - MJP"], defaultWarehouse: "Toko - MJP", ...props },
		global: { mocks: { __: globalThis.__ }, stubs: { Teleport: true } },
	})
	await flushPromises()
	return w
}

const rows = (w) => w.findAll("[data-test=tinta-menu] [data-item]").map((b) => b.attributes("data-item"))

beforeEach(() => {
	state = { tuang: true, menunggu: 0, uploads: [], preview: PREVIEW, cancelError: "" }
	call.mockReset()
	confirmAction.mockReset()
	confirmAction.mockResolvedValue(true)
	respond()
	globalThis.fetch = vi.fn(async () => ({ ok: true, json: async () => ({ message: { file_url: "/private/files/mesin.xlsx" } }) }))
})
afterEach(() => {
	delete globalThis.fetch
})

describe("TintaPage menu", () => {
	it("shows every section for an SPG with upload warehouses, in design order", async () => {
		const w = await mountPage()
		expect(rows(w)).toEqual(["tuang", "opname", "unggah", "riwayat", "laporan"])
	})

	it("hides upload, riwayat and laporan without upload warehouses", async () => {
		const w = await mountPage({ warehouses: [] })
		expect(rows(w)).toEqual(["tuang", "opname"])
	})

	it("hides tuang and opname when the server denies access, and says so when nothing is left", async () => {
		state.tuang = false
		const w = await mountPage({ warehouses: [] })
		expect(rows(w)).toEqual([])
		expect(w.find("[data-test=tinta-kosong]").exists()).toBe(true)
	})

	it("shows the waiting count on Tuang", async () => {
		state.menunggu = 2
		const w = await mountPage()
		const tuang = w.find('[data-item="tuang"]')
		expect(tuang.find("[data-test=badge]").text()).toBe("2")
		expect(tuang.text()).toContain("2 menunggu Auditor")
	})

	it("asks for today's machine file until an active upload covers today", async () => {
		const w = await mountPage()
		expect(w.find("[data-test=perlu-unggah]").text()).toContain("DULUX")

		state.uploads = [{ ...UPLOAD, periode_dari: today(), periode_sampai: today() }]
		const w2 = await mountPage()
		expect(w2.find("[data-test=perlu-unggah]").exists()).toBe(false)

		state.uploads = [{ ...UPLOAD, status: "Dibatalkan", periode_dari: today(), periode_sampai: today() }]
		const w3 = await mountPage()
		expect(w3.find("[data-test=perlu-unggah]").exists()).toBe(true)
	})
})

describe("TintaPage navigation", () => {
	it("back goes section -> menu -> leaves, and the title follows", async () => {
		const w = await mountPage()
		await w.find('[data-item="riwayat"]').trigger("click")
		await flushPromises()
		expect(w.emitted("title").at(-1)).toEqual(["Riwayat unggah"])
		expect(w.vm.back()).toBe(true)
		await flushPromises()
		expect(w.find("[data-test=tinta-menu]").exists()).toBe(true)
		expect(w.emitted("title").at(-1)).toEqual(["Tinta"])
		expect(w.vm.back()).toBe(false)
	})

	it("Tuang opens the panel in its phone layout; back from the form returns to the list", async () => {
		const w = await mountPage()
		await w.find('[data-item="tuang"]').trigger("click")
		await flushPromises()
		expect(w.find("[data-test=filter-status-mobile]").exists()).toBe(true)
		expect(w.find("[data-test=filter-status]").exists()).toBe(false)
		await w.find("[data-test=tuang-baru-mobile]").trigger("click")
		await flushPromises()
		expect(w.emitted("title").at(-1)).toEqual(["Tuang baru"])
		expect(w.vm.back()).toBe(true)
		await flushPromises()
		expect(w.find("[data-test=tuang-baru-mobile]").exists()).toBe(true)
	})
})

async function openUnggahWithResult(w) {
	await w.find('[data-item="unggah"]').trigger("click")
	await flushPromises()
	const input = w.find("[data-test=file]")
	Object.defineProperty(input.element, "files", { value: [new File(["x"], "mesin.xlsx")], configurable: true })
	await input.trigger("change")
	await w.find("[data-test=proses]").trigger("click")
	await flushPromises()
}

describe("TintaPage unggah", () => {
	it("Baca file stays off until a file is chosen and says why", async () => {
		const w = await mountPage()
		await w.find('[data-item="unggah"]').trigger("click")
		await flushPromises()
		const btn = w.find("[data-test=proses]")
		expect(btn.attributes("disabled")).toBeDefined()
		expect(btn.text()).toContain("pilih file dulu")
	})

	it("shows the jobs that need checking first, then all", async () => {
		const w = await mountPage()
		await openUnggahWithResult(w)
		expect(w.emitted("title").at(-1)).toEqual(["Periksa hasil"])
		expect(w.find("[data-test=hasil-angka]").text()).toContain("412rb")
		expect(w.findAll("[data-test^=job-]").map((j) => j.attributes("data-test"))).toEqual(["job-0412", "job-0418"])
		await w.find("[data-test=saring-semua]").trigger("click")
		expect(w.findAll("[data-test^=job-]")).toHaveLength(3)
		expect(w.find("[data-test=hasil-catatan]").text()).toContain("1 sudah pernah diunggah")
	})

	it("blocks Ajukan with the server's reasons when it cannot be submitted", async () => {
		state.preview = { ...PREVIEW, can_submit: false, alasan: ["Periode beririsan dengan IMT-0001"] }
		const w = await mountPage()
		await openUnggahWithResult(w)
		expect(w.find("[data-test=ajukan-unggah]").attributes("disabled")).toBeDefined()
		expect(w.find("[data-test=alasan]").text()).toContain("Periode beririsan dengan IMT-0001")
	})

	it("Ajukan submits once and opens Riwayat", async () => {
		const w = await mountPage()
		await openUnggahWithResult(w)
		const btn = w.find("[data-test=ajukan-unggah]")
		expect(btn.text()).toContain("Ajukan 3 job")
		btn.trigger("click")
		btn.trigger("click")
		await flushPromises()
		expect(call.mock.calls.filter(([m]) => m === `${IMPORT}.submit`)).toHaveLength(1)
		expect(w.find("[data-test=tinta-riwayat]").exists()).toBe(true)
	})

	it("back from the result returns to the steps without losing the file", async () => {
		const w = await mountPage()
		await openUnggahWithResult(w)
		expect(w.vm.back()).toBe(true)
		await flushPromises()
		expect(w.find("[data-test=nama-file]").text()).toBe("mesin.xlsx")
	})
})

describe("TintaPage riwayat", () => {
	it("cancels an upload after confirmation", async () => {
		state.uploads = [UPLOAD]
		const w = await mountPage()
		await w.find('[data-item="riwayat"]').trigger("click")
		await flushPromises()
		await w.find("[data-test=riwayat-batal]").trigger("click")
		await flushPromises()
		expect(confirmAction).toHaveBeenCalled()
		expect(call).toHaveBeenCalledWith(`${IMPORT}.cancel_history`, { name: "IMT-0001" })
	})

	it("shows the server's refusal as is", async () => {
		state.uploads = [UPLOAD]
		state.cancelError = "Upload sudah diproses Auditor, tidak bisa dibatalkan."
		const w = await mountPage()
		await w.find('[data-item="riwayat"]').trigger("click")
		await flushPromises()
		await w.find("[data-test=riwayat-batal]").trigger("click")
		await flushPromises()
		expect(w.find("[data-test=riwayat-error]").text()).toBe("Upload sudah diproses Auditor, tidak bisa dibatalkan.")
	})

	it("does nothing when the confirmation is declined", async () => {
		state.uploads = [UPLOAD]
		confirmAction.mockResolvedValue(false)
		const w = await mountPage()
		await w.find('[data-item="riwayat"]').trigger("click")
		await flushPromises()
		await w.find("[data-test=riwayat-batal]").trigger("click")
		await flushPromises()
		expect(call).not.toHaveBeenCalledWith(`${IMPORT}.cancel_history`, expect.anything())
	})
})
