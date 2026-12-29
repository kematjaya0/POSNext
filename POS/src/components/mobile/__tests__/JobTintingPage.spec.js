// @vitest-environment jsdom
import { flushPromises, mount } from "@vue/test-utils"
import { beforeEach, describe, expect, it, vi } from "vitest"

const call = vi.fn()
vi.mock("@/utils/apiWrapper", () => ({ call: (...a) => call(...a) }))
vi.mock("@/composables/useToast", () => ({
	useToast: () => ({ showSuccess: vi.fn(), showError: vi.fn(), showWarning: vi.fn() }),
}))
globalThis.__ = (s, args = []) => String(s).replace(/\{(\d+)\}/g, (_, i) => args[i])

import JobTintingPage from "@/components/mobile/tinting/JobTintingPage.vue"

const API = "nextend.tinting_import."
const JOB = {
	name: "LOG-1",
	no_job: "10482",
	brand: "Dulux",
	warna: "Biru Laut",
	base_mesin: "Base A",
	jumlah_kaleng: 2,
	waktu: "2026-12-27 14:10:00",
	status_cocok: "Tanpa Nota",
}
const CALON = {
	sales_invoice: "PT-00118",
	sales_invoice_item: "row-1",
	no_job: "10428",
	posting_date: "2026-12-27",
}

let jawab = {}
beforeEach(() => {
	jawab = {
		"api_kt.daftar_job": { rows: [JOB], jumlah: 1, jumlah_perlu: 1 },
		"api_kt.calon_nota": [CALON],
		"api_kt.status_job": { perlu_alasan: true },
		"exceptions.baris_nota": [{ sales_invoice_item: "row-9", item_code: "BASE", no_job: "1048" }],
	}
	call.mockReset()
	call.mockImplementation(async (method) => {
		const hasil = jawab[method.replace(API, "")]
		if (hasil instanceof Error) throw hasil
		return hasil
	})
})

async function mountPage(props = {}) {
	const w = mount(JobTintingPage, { props, global: { mocks: { __: globalThis.__ } } })
	await flushPromises()
	return w
}
const panggilan = (method) => call.mock.calls.filter((c) => c[0] === API + method)
async function buka(w, alasan) {
	await w.find("[data-test='isi-alasan']").trigger("click")
	await w.find(`[data-test='alasan-${alasan}']`).trigger("click")
	await flushPromises()
}
async function simpan(w) {
	await w.find("[data-test='simpan']").trigger("click")
	await flushPromises()
}

describe("JobTintingPage", () => {
	it("lists jobs with the count and loads the filled tab", async () => {
		const w = await mountPage()
		expect(w.find("[data-test='tab-perlu']").text()).toBe("Perlu alasan (1)")
		expect(w.find("[data-test='job']").text()).toContain("Job 10482")
		expect(w.find("[data-test='job']").text()).toContain("Tanpa nota")
		await w.find("[data-test='tab-sudah']").trigger("click")
		await flushPromises()
		expect(panggilan("api_kt.daftar_job").at(-1)[1].status).toBe("sudah")
	})

	it.each([
		["uji", "Cat uji / contoh"],
		["aduk", "Aduk ulang"],
		["rusak", "Gagal / rusak"],
		["lain", "Lainnya"],
	])("saves reason %s", async (key, alasan) => {
		const w = await mountPage()
		await buka(w, key)
		if (key === "lain") {
			expect(w.find("[data-test='simpan']").attributes("disabled")).toBeDefined()
			expect(w.find("[data-test='kenapa']").text()).toContain("Tulis penjelasannya")
			await w.find("textarea").setValue(" perbaikan toko ")
		}
		await simpan(w)
		expect(panggilan("exceptions.beri_alasan")[0][1]).toEqual({
			log: "LOG-1",
			alasan,
			keterangan: key === "lain" ? "perbaikan toko" : "",
		})
		expect(w.emitted("changed")).toBeTruthy()
	})

	it("says why save is disabled before a reason is picked", async () => {
		const w = await mountPage()
		await w.find("[data-test='isi-alasan']").trigger("click")
		expect(w.find("[data-test='simpan']").attributes("disabled")).toBeDefined()
		expect(w.find("[data-test='kenapa']").text()).toBe("Pilih salah satu alasan dulu.")
	})

	it("fixes the job number, then saves the reason only while still an exception", async () => {
		const w = await mountPage()
		await buka(w, "ketik")
		expect(w.find("[data-test='kenapa']").text()).toContain("Pilih nota")
		await w.find("[data-test='calon']").trigger("click")
		await simpan(w)
		expect(panggilan("exceptions.koreksi_no_job")[0][1]).toEqual({
			sales_invoice_item: "row-1",
			no_job_baru: "10482",
			log: "LOG-1",
		})
		expect(panggilan("exceptions.beri_alasan")).toHaveLength(1)

		jawab["api_kt.status_job"] = { perlu_alasan: false }
		await buka(w, "ketik")
		await w.find("[data-test='calon']").trigger("click")
		await simpan(w)
		expect(panggilan("exceptions.beri_alasan")).toHaveLength(1)
	})

	it("does not save a reason when the correction fails", async () => {
		jawab["exceptions.koreksi_no_job"] = new Error("No. job sudah dipakai")
		const w = await mountPage()
		await buka(w, "ketik")
		await w.find("[data-test='calon']").trigger("click")
		await simpan(w)
		expect(panggilan("exceptions.beri_alasan")).toHaveLength(0)
		expect(w.find("[data-test='galat']").text()).toBe("No. job sudah dipakai")
	})

	it("searches another nota by number when there is no candidate", async () => {
		jawab["api_kt.calon_nota"] = []
		const w = await mountPage()
		await buka(w, "ketik")
		expect(w.find("[data-test='tanpa-calon']").exists()).toBe(true)
		await w.find("#nota-lain").setValue("CV-00083")
		await w.find("[data-test='cari-nota']").trigger("click")
		await flushPromises()
		expect(panggilan("exceptions.baris_nota")[0][1]).toEqual({ sales_invoice: "CV-00083" })
		await w.find("[data-test='calon']").trigger("click")
		await simpan(w)
		expect(panggilan("exceptions.koreksi_no_job")[0][1].sales_invoice_item).toBe("row-9")
	})

	it("shows empty, error with retry, and offline states", async () => {
		jawab["api_kt.daftar_job"] = { rows: [], jumlah: 0, jumlah_perlu: 0 }
		const kosong = await mountPage()
		expect(kosong.find("[data-test='kosong']").text()).toBe("Semua job sudah diberi alasan.")

		jawab["api_kt.daftar_job"] = new Error("Server mati")
		const w = await mountPage()
		expect(w.find("[data-test='error']").text()).toContain("Server mati")
		jawab["api_kt.daftar_job"] = { rows: [JOB], jumlah: 1, jumlah_perlu: 1 }
		await w.find("[data-test='ulang']").trigger("click")
		await flushPromises()
		expect(w.findAll("[data-test='job']")).toHaveLength(1)

		call.mockClear()
		const luring = await mountPage({ offline: true })
		expect(luring.find("[data-test='offline']").exists()).toBe(true)
		expect(call).not.toHaveBeenCalled()
	})
})
