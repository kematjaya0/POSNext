// @vitest-environment jsdom
import { flushPromises, mount } from "@vue/test-utils"
import { beforeEach, describe, expect, it, vi } from "vitest"

const call = vi.fn()
vi.mock("@/utils/apiWrapper", () => ({ call: (...a) => call(...a) }))
vi.mock("@/composables/useToast", () => ({
	useToast: () => ({ showSuccess: vi.fn(), showError: vi.fn(), showWarning: vi.fn() }),
}))
globalThis.__ = (s, args = []) => String(s).replace(/\{(\d+)\}/g, (_, i) => args[i])

import KasusAuditPage from "@/components/mobile/audit/KasusAuditPage.vue"

const API = "nextend.kasus_audit."
const SAYA = {
	percakapan: [
		{
			name: "AUD-1",
			jenis_masalah: "Stok selisih",
			tanggal_kejadian: "2026-12-26",
			penanya: "Auditor",
			pertanyaan: "Dua pail tidak ada?",
			dijawab: false,
		},
		{ name: "AUD-2", jenis_masalah: "Lainnya", dijawab: true },
	],
	tugas: [
		{ baris: "t1", kasus: "AUD-7", jenis: "Perbaikan proses", catatan: "Pasang label", selesai: 0, aktif: true },
		{ baris: "t2", kasus: "AUD-8", jenis: "Teguran", selesai: 1, aktif: true },
	],
}
const CABANG = ["Baru", "Diperiksa", "Menunggu Keputusan", "Tindak Lanjut", "Selesai"].map((status, i) => ({
	name: `AUD-${i + 1}`,
	jenis_masalah: "Stok selisih",
	tanggal_kejadian: "2026-12-20",
	status,
}))
const OBROLAN = {
	kasus: { name: "AUD-1", jenis_masalah: "Stok selisih", tanggal_kejadian: "2026-12-26" },
	komentar: [{ oleh: "Auditor", saya: false, waktu: "2026-12-26 15:20:00", isi: "<img src=x> di mana?" }],
}

let jawab = {}
beforeEach(() => {
	jawab = { kasus_saya: SAYA, ringkasan_cabang: CABANG, percakapan: OBROLAN }
	call.mockReset()
	call.mockImplementation(async (method) => {
		const hasil = jawab[method.replace(API, "")]
		if (hasil instanceof Error) throw hasil
		return hasil
	})
})

async function mountPage(props = {}) {
	const w = mount(KasusAuditPage, { props, global: { mocks: { __: globalThis.__ } } })
	await flushPromises()
	return w
}
const panggilan = (method) => call.mock.calls.filter((c) => c[0] === API + method)

describe("KasusAuditPage", () => {
	it("shows open work and three statuses for the branch", async () => {
		const w = await mountPage({ cabang: true })
		expect(w.findAll("[data-test='pertanyaan']")).toHaveLength(1)
		expect(w.findAll("[data-test='tugas']")).toHaveLength(1)
		const teks = w.findAll("[data-test='kasus']").map((k) => k.find("span span").text())
		expect(teks).toEqual([
			"Sedang diperiksa",
			"Sedang diperiksa",
			"Sedang diperiksa",
			"Tindak lanjut",
			"Selesai",
		])
	})

	it("does not ask for branch cases for SPG / kasir", async () => {
		const w = await mountPage()
		expect(panggilan("ringkasan_cabang")).toHaveLength(0)
		expect(w.findAll("[data-test='kasus']")).toHaveLength(0)
	})

	it("answers a question and renders the comment as text", async () => {
		const w = await mountPage()
		await w.find("[data-test='jawab']").trigger("click")
		await flushPromises()
		expect(w.find("[data-test='komentar']").text()).toContain("<img src=x> di mana?")
		expect(w.find("img").exists()).toBe(false)
		expect(w.find("[data-test='kirim']").attributes("disabled")).toBeDefined()
		await w.find("textarea").setValue(" Sudah dipindah ")
		await w.find("[data-test='kirim']").trigger("click")
		await flushPromises()
		expect(panggilan("balas")[0][1]).toEqual({ name: "AUD-1", isi: "Sudah dipindah" })
		expect(w.emitted("changed")).toBeTruthy()
		expect(w.vm.back()).toBe(true)
		expect(w.vm.back()).toBe(false)
	})

	it("asks before marking a follow-up done", async () => {
		const w = await mountPage()
		await w.find("[data-test='selesai']").trigger("click")
		expect(panggilan("tandai_selesai")).toHaveLength(0)
		await w.find("[data-test='ya-selesai']").trigger("click")
		await flushPromises()
		expect(panggilan("tandai_selesai")[0][1]).toEqual({ name: "AUD-7", baris: "t1" })
		expect(w.emitted("changed")).toBeTruthy()
	})

	it("opens the case from the address, shows errors with retry and offline", async () => {
		const w = await mountPage({ awal: "AUD-1" })
		expect(panggilan("percakapan")[0][1]).toEqual({ name: "AUD-1" })
		expect(w.findAll("[data-test='komentar']")).toHaveLength(1)

		jawab.kasus_saya = new Error("Server mati")
		const gagal = await mountPage()
		expect(gagal.find("[data-test='error']").text()).toContain("Server mati")
		jawab.kasus_saya = { percakapan: [], tugas: [] }
		await gagal.find("[data-test='ulang']").trigger("click")
		await flushPromises()
		expect(gagal.find("[data-test='tidak-ada-tugas']").exists()).toBe(true)

		call.mockClear()
		const luring = await mountPage({ offline: true })
		expect(luring.find("[data-test='offline']").exists()).toBe(true)
		expect(call).not.toHaveBeenCalled()
	})
})
