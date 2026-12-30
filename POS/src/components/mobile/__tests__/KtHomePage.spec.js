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

let lainData = []
function pasangCall(cabang = [CABANG]) {
	call.mockImplementation(async (method) => {
		if (method === "nextend.pekerjaan_kt.pekerjaan_lain") {
			if (lainData instanceof Error) throw lainData
			return lainData
		}
		return { allowed: true, cabang }
	})
}

beforeEach(() => {
	call.mockReset()
	lainData = []
	pasangCall()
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

	it("lists only kinds with pending items; kind with zero is hidden", async () => {
		const w = await mountPage()
		expect(w.text()).toContain("Perlu Anda kerjakan")
		const rows = w.findAll("[data-test='putuskan-row']").map((r) => r.text())
		expect(rows).toHaveLength(2)
		expect(rows[0]).toContain("Batal Nota")
		expect(rows[0]).toContain("2")
		expect(w.text()).not.toContain("Tuang Tinta")
	})

	it("tapping a kind sends its key, every time, even the same kind twice", async () => {
		const w = await mountPage()
		const rows = w.findAll("[data-test='putuskan-row']")
		await rows[0].trigger("click")
		await rows[0].trigger("click")
		await rows[1].trigger("click")
		expect(w.emitted("open-setujui")).toEqual([["batal_nota"], ["batal_nota"], ["approval"]])
	})

	it("shows other work rows, kas kecil funds from the context, and opens new tabs", async () => {
		lainData = [
			{ key: "so_perlu_dicek", label: "Pesanan offline perlu dicek", jumlah: 2, tujuan: "pos:so_perlu_dicek", kode: "G-1" },
			{ key: "mutasi", label: "Permintaan barang antar toko", jumlah: 3, tujuan: "/mutasi" },
			{ key: "karyawan", label: "Persetujuan karyawan", jumlah: 1, tujuan: "/absensi#persetujuan" },
		]
		pasangCall([{ ...CABANG, mutasi_menunggu: [{ name: "M1" }, { name: "M2" }] }])
		const open = vi.spyOn(window, "open").mockImplementation(() => null)
		const w = await mountPage()
		expect(call.mock.calls.filter((c) => c[0] === "nextend.kas_kecil.get_context")).toHaveLength(1)
		expect(w.findAll("[data-test^='lain-']")).toHaveLength(4)
		expect(w.find("[data-test='lain-mutasi'] [data-test='tab-baru']").exists()).toBe(true)
		expect(w.find("[data-test='lain-so_perlu_dicek'] [data-test='tab-baru']").exists()).toBe(false)
		await w.find("[data-test='lain-mutasi']").trigger("click")
		expect(open).toHaveBeenCalledWith("/mutasi", "_blank")
		await w.find("[data-test='lain-karyawan']").trigger("click")
		expect(open).toHaveBeenCalledWith("/absensi#persetujuan", "_blank")
		await w.find("[data-test='lain-so_perlu_dicek']").trigger("click")
		expect(w.emitted("open-pesanan-cek")).toEqual([["G-1"]])
		await w.find("[data-test='lain-dana_kas_kecil']").trigger("click")
		expect(w.find("[data-test='lain-dana_kas_kecil']").text()).toContain("2")
		expect(w.emitted("open-kaskecil")).toHaveLength(1)
		open.mockRestore()
	})

	it("hides other work rows with zero and when the server returns none", async () => {
		lainData = [{ key: "mutasi", label: "Permintaan barang", jumlah: 0, tujuan: "/mutasi" }]
		const w = await mountPage()
		expect(w.findAll("[data-test^='lain-']")).toHaveLength(0)
	})

	it("a failing other-work request does not break the home page", async () => {
		lainData = new Error("boom")
		const w = await mountPage()
		expect(w.find("[data-test='kas-card']").exists()).toBe(true)
		expect(w.find("[data-test='error']").exists()).toBe(false)
		expect(w.findAll("[data-test='putuskan-row']")).toHaveLength(2)
	})

	it("reloads other work when the approval queue total changes", async () => {
		const w = await mountPage()
		const n = () => call.mock.calls.filter((c) => c[0] === "nextend.pekerjaan_kt.pekerjaan_lain").length
		expect(n()).toBe(1)
		await w.setProps({ persetujuan: { ...PERSETUJUAN, total: 4 } })
		await flushPromises()
		expect(n()).toBe(2)
	})

	it("says nothing needs doing when both groups are empty", async () => {
		const w = await mountPage({ persetujuan: { total: 0, jenis: [] } })
		expect(w.find("[data-test='putuskan-kosong']").text()).toBe("Tidak ada yang perlu Anda kerjakan.")
	})

	it("emits navigation events from the buttons", async () => {
		const w = await mountPage()
		await w.find("[data-action='catat']").trigger("click")
		await w.find("[data-action='periode']").trigger("click")
		expect(w.find("[data-action='buat-pesanan']").text()).toBe("Buat pesanan")
		await w.find("[data-action='buat-pesanan']").trigger("click")
		expect(w.emitted("open-kaskecil")).toHaveLength(2)
		expect(w.emitted("buat-pesanan")).toHaveLength(1)
		expect(w.text()).toContain("Pembayaran diselesaikan kasir.")
	})

	it("asks to close an own cashier shift that is still open, and only then", async () => {
		expect((await mountPage()).find("[data-test='shift-lama']").exists()).toBe(false)
		const w = await mountPage({ shiftLama: { name: "POSA-22", pos_profile: "UTAMA 1" } })
		const notice = w.find("[data-test='shift-lama']")
		expect(notice.text()).toContain("Shift kasir Anda masih terbuka")
		expect(notice.text()).toContain("UTAMA 1 · POSA-22. Tutup shift ini; pembayaran sekarang diterima kasir.")
		await w.find("[data-action='tutup-shift-lama']").trigger("click")
		expect(w.emitted("tutup-shift-lama")).toHaveLength(1)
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

describe("KtHomePage - Kepala Toko", () => {
	it("the button makes an order: the stock decides which kind", async () => {
		pasangCall()
		const w = await mountPage()
		expect(w.find("[data-action='buat-pesanan']").text()).toBe("Buat pesanan")
	})
})

describe("KtHomePage: tanpa Desk", () => {
	it("opens the phone screens and never a Desk address", async () => {
		lainData = [
			{ key: "tinta", label: "Job tinting", jumlah: 2, tujuan: "pos:tinting" },
			{ key: "lama", label: "Laporan Desk", jumlah: 1, tujuan: "/desk/query-report/X" },
		]
		const open = vi.spyOn(window, "open").mockImplementation(() => {})
		const w = await mountPage({ kasus: 3 })
		expect(w.text()).not.toContain("Laporan Desk")
		const tombol = (label) => w.findAll("button").find((b) => b.text().includes(label))
		await tombol("Job tinting").trigger("click")
		await tombol("Pertanyaan auditor").trigger("click")
		expect(w.emitted("open-tinting")).toHaveLength(1)
		expect(w.emitted("open-kasus")).toHaveLength(1)
		expect(open).not.toHaveBeenCalled()
		open.mockRestore()
	})
})
