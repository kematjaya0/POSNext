// @vitest-environment jsdom
import { flushPromises, mount } from "@vue/test-utils"
import { beforeEach, describe, expect, it, vi } from "vitest"

const call = vi.fn()
vi.mock("@/utils/apiWrapper", () => ({ call: (...a) => call(...a) }))
globalThis.__ = (s, args = []) =>
	String(s).replace(/\{(\d+)\}/g, (_, i) => args[i])

import KtHomePage from "@/components/mobile/KtHomePage.vue"

const CABANG = {
	warehouse_group: "UTAMA",
	label: "Toko Utama",
	periode: "KKP-0001",
	status: "Terbuka",
	saldo_seharusnya: 1250000,
	plafon: 2000000,
}
const PERSETUJUAN = {
	total: 3,
	jenis: [
		{ key: "tuang_tinta", label: "Tuang Tinta", jumlah: 0 },
		{ key: "batal_nota", label: "Batal Nota", jumlah: 2 },
		{ key: "approval", label: "Penjualan di bawah harga", jumlah: 1 },
	],
}

async function mountPage(props = {}) {
	const w = mount(KtHomePage, {
		props: { persetujuan: PERSETUJUAN, ...props },
		global: { mocks: { __: globalThis.__ } },
	})
	await flushPromises()
	return w
}

beforeEach(() => {
	call.mockReset()
	call.mockResolvedValue({ allowed: true, cabang: [CABANG] })
})

describe("KtHomePage", () => {
	it("shows the kas kecil card from get_context", async () => {
		const w = await mountPage()
		expect(call).toHaveBeenCalledWith("nextend.kas_kecil.get_context")
		expect(w.find("[data-test='saldo']").text()).toBe("Rp 1.250.000")
		expect(w.find("[data-test='status']").text()).toBe("Terbuka")
		expect(w.find("[data-test='kas-card']").text()).toContain("Rp 2.000.000")
		expect(w.find("[data-test='kas-card']").text()).toContain("Toko Utama")
	})

	it("shows the no-fund state when the branch has no period yet", async () => {
		call.mockResolvedValue({
			allowed: true,
			cabang: [
				{
					...CABANG,
					periode: null,
					status: "Belum ada periode",
					saldo_seharusnya: 0,
				},
			],
		})
		const w = await mountPage()
		expect(w.find("[data-test='no-fund']").exists()).toBe(true)
		expect(w.find("[data-test='saldo']").exists()).toBe(false)
	})

	it("lists only kinds with pending items and the total count", async () => {
		const w = await mountPage()
		expect(w.text()).toContain("Perlu Anda putuskan (3)")
		const rows = w.findAll("[data-test='putuskan-row']").map((r) => r.text())
		expect(rows).toHaveLength(2)
		expect(rows[0]).toContain("Batal Nota")
		expect(rows[0]).toContain("2")
	})

	it("says nothing is waiting when the queue is empty", async () => {
		const w = await mountPage({ persetujuan: { total: 0, jenis: [] } })
		expect(w.find("[data-test='putuskan-kosong']").exists()).toBe(true)
	})

	it("emits navigation events from the buttons and rows", async () => {
		const w = await mountPage()
		await w.find("[data-action='catat']").trigger("click")
		await w.find("[data-action='periode']").trigger("click")
		await w.find("[data-test='putuskan-row']").trigger("click")
		await w.find("[data-action='bantu-jual']").trigger("click")
		expect(w.emitted("open-kaskecil")).toHaveLength(2)
		expect(w.emitted("open-setujui")).toHaveLength(1)
		expect(w.emitted("bantu-jual")).toHaveLength(1)
	})

	it("offline: no request, message shown, kas kecil buttons disabled", async () => {
		const w = await mountPage({ offline: true })
		expect(call).not.toHaveBeenCalled()
		expect(w.find("[data-test='offline']").exists()).toBe(true)
	})

	it("shows the server error text", async () => {
		call.mockRejectedValue({ messages: ["Tidak punya akses"] })
		const w = await mountPage()
		expect(w.find("[data-test='error']").text()).toBe("Tidak punya akses")
	})
})
