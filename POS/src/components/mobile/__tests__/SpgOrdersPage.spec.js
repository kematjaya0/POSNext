// @vitest-environment jsdom
import { flushPromises, mount } from "@vue/test-utils"
import { beforeEach, describe, expect, it, vi } from "vitest"

const call = vi.fn()
const showError = vi.fn()
const showSuccess = vi.fn()
vi.mock("@/utils/apiWrapper", () => ({ call: (...a) => call(...a) }))
vi.mock("@/composables/useToast", () => ({
	useToast: () => ({ showError, showSuccess }),
}))
globalThis.__ = (s, args = []) =>
	String(s).replace(/\{(\d+)\}/g, (_, i) => args[i])

import SpgOrdersPage from "@/components/mobile/SpgOrdersPage.vue"

const order = (name, extra = {}) => ({
	name,
	total_qty: 2,
	grand_total: 50000,
	creation: "2026-12-13 09:00:00.1",
	dikirim: 0,
	warehouse_group: "UTAMA",
	...extra,
})

let orders

async function mountPage(props = {}) {
	const w = mount(SpgOrdersPage, {
		props,
		global: { mocks: { __: globalThis.__ } },
	})
	await flushPromises()
	return w
}

beforeEach(() => {
	call.mockReset()
	showError.mockReset()
	showSuccess.mockReset()
	orders = [order("SPO-000001-1"), order("SPO-000002-1")]
	vi.stubGlobal("confirm", () => true)
	window.confirm = () => true
	call.mockImplementation(async (method, args) => {
		if (method === "nextend.pos_order.get_my_orders") return orders
		if (method === "nextend.pos_order.cancel_order") {
			orders = orders.filter((o) => o.name !== args.name)
			return null
		}
		if (method === "nextend.pos_order.get_order")
			return { name: args.name, qr_svg: "<svg id='q'/>" }
		return null
	})
})

describe("SpgOrdersPage", () => {
	it("lists the orders from get_my_orders and reports them", async () => {
		const w = await mountPage()
		expect(w.findAll("[data-test='order-name']").map((e) => e.text())).toEqual([
			"SPO-000001-1",
			"SPO-000002-1",
		])
		expect(w.emitted("orders-changed")[0][0]).toHaveLength(2)
	})

	it("shows the empty message", async () => {
		orders = []
		const w = await mountPage()
		expect(w.text()).toContain("Tidak ada pesanan yang menunggu pembayaran")
	})

	it("cancel calls cancel_order and removes the row", async () => {
		const w = await mountPage()
		await w
			.find("[data-order='SPO-000001-1'] [data-action='batal']")
			.trigger("click")
		await flushPromises()
		expect(call).toHaveBeenCalledWith("nextend.pos_order.cancel_order", {
			name: "SPO-000001-1",
		})
		expect(w.find("[data-order='SPO-000001-1']").exists()).toBe(false)
		expect(w.find("[data-order='SPO-000002-1']").exists()).toBe(true)
	})

	it("does nothing when the cancel confirmation is declined", async () => {
		window.confirm = () => false
		const w = await mountPage()
		await w
			.find("[data-order='SPO-000001-1'] [data-action='batal']")
			.trigger("click")
		expect(call).not.toHaveBeenCalledWith(
			"nextend.pos_order.cancel_order",
			expect.anything(),
		)
	})

	it("shows the server error message as-is and keeps the row", async () => {
		call.mockImplementation(async (method) => {
			if (method === "nextend.pos_order.get_my_orders") return orders
			throw { messages: ["Pesanan sudah dibayar di kasir"] }
		})
		const w = await mountPage()
		await w
			.find("[data-order='SPO-000001-1'] [data-action='batal']")
			.trigger("click")
		await flushPromises()
		expect(showError).toHaveBeenCalledWith("Pesanan sudah dibayar di kasir")
		expect(w.find("[data-order='SPO-000001-1']").exists()).toBe(true)
	})

	it("shows the just-saved order first with its QR and number", async () => {
		const w = await mountPage({
			highlight: order("SPO-000002-1", { qr_svg: "<svg id='saved'/>" }),
		})
		const names = w.findAll("[data-test='order-name']").map((e) => e.text())
		expect(names[0]).toBe("SPO-000002-1")
		expect(
			w
				.find("[data-order='SPO-000002-1'] [data-test='order-qr'] #saved")
				.exists(),
		).toBe(true)
		expect(
			w.find("[data-order='SPO-000001-1'] [data-test='order-qr']").exists(),
		).toBe(false)
	})

	it("loads the QR of another order on demand", async () => {
		const w = await mountPage()
		await w
			.find("[data-order='SPO-000001-1'] [data-action='qr']")
			.trigger("click")
		await flushPromises()
		expect(w.find("[data-order='SPO-000001-1'] #q").exists()).toBe(true)
	})

	it("emits edit-order with the order name", async () => {
		const w = await mountPage()
		await w
			.find("[data-order='SPO-000002-1'] [data-action='ubah']")
			.trigger("click")
		expect(w.emitted("edit-order")).toEqual([["SPO-000002-1"]])
	})
})
