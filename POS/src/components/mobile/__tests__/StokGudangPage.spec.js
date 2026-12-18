// @vitest-environment jsdom
import { flushPromises, mount } from "@vue/test-utils"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

const call = vi.fn()
vi.mock("@/utils/apiWrapper", () => ({ call: (...a) => call(...a) }))
globalThis.__ = (s, args = []) => String(s).replace(/\{(\d+)\}/g, (_, i) => args[i])

import StokGudangPage from "@/components/mobile/stok/StokGudangPage.vue"
import {
	TANPA_BRAND,
	brandLabel,
	formatQty,
	ringkasGudang,
	sebaranText,
	uomsText,
} from "@/components/mobile/stok/stokHelpers"

const CTX = {
	allowed: true,
	territory: "Sidoarjo",
	cabang: "Sidoarjo",
	default: ["Toko - A", "Toko - B"],
	warehouses: [
		{ name: "Toko - A", label: "Toko A", company: "PT", group: "branch" },
		{ name: "Toko - B", label: "Toko B", company: "CV", group: "branch" },
		{ name: "Gdg - C", label: "Gudang C", company: "PT", group: "outside" },
	],
}
const ITEM = {
	item_code: "CAT-1",
	item_name: "Cat Tembok",
	brand: "Brand A",
	stock_uom: "Pcs",
	total: 24,
	uoms: [{ uom: "Dus", qty: 2 }],
	sebaran: [{ warehouse: "Toko - A", label: "Toko A", qty: 24 }],
}
let state
beforeEach(() => {
	state = { ctx: CTX, items: [ITEM], total: 1, has_more: false }
	call.mockReset()
	call.mockImplementation(async (method, args) => {
		if (method.endsWith("get_context")) return state.ctx
		if (method.endsWith("get_stok"))
			return { items: state.items, total: args.start ? null : state.total, has_more: state.has_more }
		if (method.endsWith("get_brands"))
			return { brands: [{ brand: "Brand A", jumlah: 1 }], tanpa_brand: 2, total: 3 }
		if (method.endsWith("get_rincian"))
			return {
				item_code: "CAT-1", item_name: "Cat Tembok", brand: "Brand A", stock_uom: "Pcs",
				total: 24, total_uoms: [{ uom: "Dus", qty: 2 }], cabang: 24, cabang_uoms: [],
				rows: [{ warehouse: "Toko - A", label: "Toko A", company: "PT", qty: 24, uoms: [], cabang_sendiri: true }],
			}
		return null
	})
})
afterEach(() => vi.useRealTimers())

const mountPage = async () => {
	const w = mount(StokGudangPage, { global: { mocks: { __: globalThis.__ }, stubs: { Teleport: true } } })
	await flushPromises()
	return w
}
const stokCalls = () => call.mock.calls.filter((c) => c[0].endsWith("get_stok"))

describe("stokHelpers", () => {
	it("formats quantities with up to 2 decimals", () => {
		expect(formatQty(1234.5)).toBe("1.234,5")
		expect(formatQty(0.4166)).toBe("0,42")
		expect(formatQty(null)).toBe("0")
	})
	it("builds the UOM and spread lines", () => {
		expect(uomsText([{ uom: "Dus", qty: 2 }, { uom: "Box", qty: 0.5 }])).toBe("2 Dus · 0,5 Box")
		expect(uomsText([])).toBe("")
		expect(sebaranText([{ label: "A", qty: 12 }, { label: "B", qty: 24 }])).toBe("A 12 · B 24")
		expect(brandLabel(null)).toBe("Semua")
		expect(brandLabel(TANPA_BRAND)).toBe("Tanpa brand")
		expect(ringkasGudang(2, 3)).toBe("2 dari 3")
	})
})

describe("StokGudangPage", () => {
	it("loads the own-branch default with 'Hanya ada stok' on", async () => {
		const w = await mountPage()
		const [, a] = stokCalls()[0]
		expect(JSON.parse(a.warehouses)).toEqual(["Toko - A", "Toko - B"])
		expect(a.hanya_ada_stok).toBe(1)
		expect(w.get("[data-test=chip-gudang]").text()).toContain("2 dari 3")
		expect(w.get("[data-test=stok-info]").text()).toContain("Teritori Sidoarjo")
		expect(w.get("[data-test=stok-card]").text()).toContain("Cat Tembok")
		expect(w.get("[data-test=card-uoms]").text()).toBe("2 Dus")
	})

	it("shows a clear message when the user has no access", async () => {
		state.ctx = { allowed: false }
		const w = await mountPage()
		expect(w.get("[data-test=stok-denied]").text()).toContain("kepala toko")
		expect(stokCalls()).toHaveLength(0)
	})

	it("shows an empty state, and 'Hanya ada stok' off reloads", async () => {
		state.items = []
		state.total = 0
		const w = await mountPage()
		expect(w.get("[data-test=stok-kosong]").text()).toContain("Hanya ada stok")
		await w.get("[data-test=chip-hanya]").trigger("click")
		await flushPromises()
		expect(stokCalls().at(-1)[1].hanya_ada_stok).toBe(0)
	})

	it("applies a warehouse choice from the sheet", async () => {
		const w = await mountPage()
		await w.get("[data-test=chip-gudang]").trigger("click")
		await flushPromises()
		await w.get("[data-test='gudang-Gdg - C'] input").setValue(true)
		await w.get("[data-test=gudang-terapkan]").trigger("click")
		await flushPromises()
		expect(JSON.parse(stokCalls().at(-1)[1].warehouses)).toEqual(["Toko - A", "Toko - B", "Gdg - C"])
		expect(w.get("[data-test=chip-gudang]").text()).toContain("3 dari 3")
	})

	it("applies the 'Tanpa brand' choice", async () => {
		const w = await mountPage()
		await w.get("[data-test=chip-brand]").trigger("click")
		await flushPromises()
		await w.get(`[data-test=brand-${TANPA_BRAND}] input`).setValue(true)
		await w.get("[data-test=brand-terapkan]").trigger("click")
		await flushPromises()
		expect(stokCalls().at(-1)[1].brand).toBe(TANPA_BRAND)
		expect(w.get("[data-test=chip-brand]").text()).toContain("Tanpa brand")
	})

	it("searches after a short pause", async () => {
		vi.useFakeTimers()
		const w = await mountPage()
		const before = stokCalls().length
		await w.get("[data-test=stok-cari]").setValue("cat")
		vi.advanceTimersByTime(400)
		await flushPromises()
		expect(stokCalls()).toHaveLength(before + 1)
		expect(stokCalls().at(-1)[1].search).toBe("cat")
	})

	it("loads the next page with 'Muat lagi'", async () => {
		state.has_more = true
		const w = await mountPage()
		state.has_more = false
		await w.get("[data-test=stok-muat-lagi]").trigger("click")
		await flushPromises()
		expect(stokCalls().at(-1)[1].start).toBe(1)
		expect(w.findAll("[data-test=stok-card]")).toHaveLength(2)
	})

	it("opens the detail and goes back from it", async () => {
		const w = await mountPage()
		await w.get("[data-test=stok-card]").trigger("click")
		await flushPromises()
		expect(w.get("[data-test=detail-total]").text()).toContain("2 Dus")
		expect(w.findAll("[data-test=detail-row]")).toHaveLength(1)
		expect(w.vm.back()).toBe(true)
		await flushPromises()
		expect(w.find("[data-test=stok-detail]").exists()).toBe(false)
		expect(w.vm.back()).toBe(false)
	})

	it("shows the server's reason when loading fails", async () => {
		const original = call.getMockImplementation()
		call.mockImplementation(async (m, a) => {
			if (m.endsWith("get_stok")) throw { messages: ["Gudang X di luar jangkauan Anda."] }
			return original(m, a)
		})
		const w = await mountPage()
		expect(w.get("[data-test=stok-error]").text()).toContain("di luar jangkauan")
	})
})
