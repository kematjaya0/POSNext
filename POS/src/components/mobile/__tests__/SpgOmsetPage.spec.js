// @vitest-environment jsdom
import { flushPromises, mount } from "@vue/test-utils"
import { beforeEach, describe, expect, it, vi } from "vitest"

const call = vi.fn()
vi.mock("@/utils/apiWrapper", () => ({ call: (...a) => call(...a) }))
vi.mock("@/utils/currency", () => ({
	DEFAULT_CURRENCY: "IDR",
	formatCurrency: (v, c) => `${c === "USD" ? "$" : "Rp"} ${Number(v || 0).toLocaleString("id-ID")}`,
}))
vi.hoisted(() => {
	globalThis.__ = (s, args = []) => String(s).replace(/\{(\d+)\}/g, (_, i) => args[i])
})

import SpgOmsetPage from "@/components/mobile/SpgOmsetPage.vue"

const invoice = (name, amount, extra = {}) => ({
	name,
	customer_name: "Toko Maju",
	posting_time: "09:05:00",
	custom_pos_order: null,
	is_return: 0,
	allocated_amount: amount,
	...extra,
})

const dayData = {
	period: "day",
	start: "2026-12-14",
	end: "2026-12-14",
	sales_person: "Rina",
	net_total: 90000,
	invoice_count: 2,
	return_count: 1,
	days: [],
	invoices: [
		invoice("SINV-1", 100000, { custom_pos_order: "SPO-000001-1" }),
		invoice("SINV-2", 20000, { customer_name: "Bu Sari", posting_time: "13:30:00" }),
		invoice("SINV-3", -30000, { is_return: 1, customer_name: "Pak Budi" }),
	],
	pending_orders: [
		{ name: "SPO-000005-1", customer_name: "Bu Dewi", total_qty: 2, grand_total: 500000 },
	],
}
const monthData = {
	period: "month",
	start: "2026-12-01",
	end: "2026-12-31",
	sales_person: "Rina",
	net_total: 150000,
	invoice_count: 3,
	return_count: 0,
	pending_orders: [],
	invoices: [],
	days: [
		{ date: "2026-12-14", net_total: 100000, invoice_count: 2, return_count: 0 },
		{ date: "2026-12-07", net_total: 50000, invoice_count: 1, return_count: 0 },
	],
}

async function mountPage() {
	const w = mount(SpgOmsetPage, { global: { mocks: { __: globalThis.__ } } })
	await flushPromises()
	return w
}
const t = (w, name) => w.find(`[data-test='${name}']`)

beforeEach(() => {
	call.mockReset()
	call.mockImplementation(async (method, args) => {
		if (args.period === "day") return dayData
		if (args.period === "month") return monthData
		return { ...monthData, period: "week", start: "2026-12-14", end: "2026-12-20" }
	})
})

describe("SpgOmsetPage - currency", () => {
	it("uses the company currency from the server when the SPG has no shift yet (prop falls back to USD)", async () => {
		call.mockImplementation(async () => ({ ...dayData, currency: "IDR" }))
		const w = mount(SpgOmsetPage, { props: { currency: "USD" }, global: { mocks: { __: globalThis.__ } } })
		await flushPromises()
		expect(t(w, "omset-total").text()).toBe("Rp 90.000")
	})
})

describe("SpgOmsetPage - day view (U7)", () => {
	it("asks for the day and shows totals, tiles and one card per Sales Invoice", async () => {
		const w = await mountPage()
		expect(call).toHaveBeenCalledWith("nextend.pos_order.get_my_omset", { period: "day" })
		expect(t(w, "omset-total").text()).toBe("Rp 90.000")
		expect(t(w, "tile-invoice").text()).toBe("2")
		expect(t(w, "tile-retur").text()).toBe("1")
		expect(w.text()).toContain("Tanpa pajak, sudah dikurangi retur")
		expect(w.findAll("[data-test='omset-invoice']")).toHaveLength(3)
	})

	it("labels the source: order number or 'Dipilih kasir'", async () => {
		const w = await mountPage()
		const cards = w.findAll("[data-test='omset-invoice']")
		expect(cards[0].text()).toContain("09.05 · Pesanan SPO-000001-1")
		expect(cards[1].text()).toContain("13.30 · Dipilih kasir")
	})

	it("shows a return as a red minus with the Retur tag", async () => {
		const w = await mountPage()
		const ret = w.findAll("[data-test='omset-invoice']")[2]
		const amount = ret.find("[data-test='invoice-amount']")
		expect(amount.text()).toContain("-30.000")
		expect(amount.classes()).toContain("text-[#C53030]")
		expect(ret.find("[data-test='invoice-tag']").text()).toBe("Retur")
		expect(w.findAll("[data-test='invoice-tag']")[0].text()).toBe("Lunas")
	})

	it("lists a pending order as 'Menunggu kasir' without adding it to the total", async () => {
		const w = await mountPage()
		const pending = w.find("[data-test='omset-pending']")
		expect(pending.text()).toContain("Bu Dewi")
		expect(pending.text()).toContain("Menunggu kasir")
		expect(t(w, "omset-total").text()).toBe("Rp 90.000")
		expect(t(w, "tile-third").text()).toBe("1")
		expect(w.text()).toContain("Belum dibayar")
	})

	it("explains an empty day, an unlinked account and an error in plain words", async () => {
		call.mockResolvedValueOnce({ ...dayData, invoices: [], pending_orders: [], net_total: 0 })
		let w = await mountPage()
		expect(t(w, "omset-empty").text()).toBe("Belum ada Sales Invoice hari ini.")

		call.mockResolvedValueOnce({ ...dayData, sales_person: null })
		w = await mountPage()
		expect(t(w, "omset-unlinked").text()).toContain("belum terhubung ke Sales Person")

		call.mockRejectedValueOnce({ messages: ["Koneksi terputus"] })
		w = await mountPage()
		expect(t(w, "omset-error").text()).toContain("Koneksi terputus")
	})
})

describe("SpgOmsetPage - month view (U8)", () => {
	it("shows one card per day, newest first, with working days in the third tile", async () => {
		const w = await mountPage()
		await w.find("[data-period='month']").trigger("click")
		await flushPromises()
		expect(call).toHaveBeenLastCalledWith("nextend.pos_order.get_my_omset", { period: "month" })
		const days = w.findAll("[data-test='omset-day']")
		expect(days.map((d) => d.attributes("data-date"))).toEqual(["2026-12-14", "2026-12-07"])
		expect(days[0].text()).toContain("Senin, 14 Des")
		expect(days[0].text()).toContain("Rp 100.000")
		expect(t(w, "tile-third").text()).toBe("2")
		expect(w.text()).toContain("Hari kerja")
		expect(w.findAll("[data-test='day-bar']")[0].attributes("style")).toContain("100%")
		expect(w.findAll("[data-test='day-bar']")[1].attributes("style")).toContain("50%")
	})

	it("tapping a day opens the day view for that date, and Kembali returns", async () => {
		const w = await mountPage()
		await w.find("[data-period='month']").trigger("click")
		await flushPromises()
		await w.findAll("[data-test='omset-day']")[1].trigger("click")
		await flushPromises()
		expect(call).toHaveBeenLastCalledWith("nextend.pos_order.get_my_omset", {
			period: "day",
			date: "2026-12-07",
		})
		expect(w.findAll("[data-test='omset-invoice']")).toHaveLength(3)

		await t(w, "omset-back").trigger("click")
		await flushPromises()
		expect(call).toHaveBeenLastCalledWith("nextend.pos_order.get_my_omset", {
			period: "month",
			date: "2026-12-01",
		})
	})

	it("the stepper moves one month back", async () => {
		const w = await mountPage()
		await w.find("[data-period='month']").trigger("click")
		await flushPromises()
		await w.find("[data-action='prev']").trigger("click")
		await flushPromises()
		expect(call).toHaveBeenLastCalledWith("nextend.pos_order.get_my_omset", {
			period: "month",
			date: "2026-11-01",
		})
	})
})
