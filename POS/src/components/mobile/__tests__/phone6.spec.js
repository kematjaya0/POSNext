// @vitest-environment jsdom
import { flushPromises, mount } from "@vue/test-utils"
import { beforeEach, describe, expect, it, vi } from "vitest"

const call = vi.fn()
vi.mock("frappe-ui", () => ({
	FeatherIcon: { template: "<i />" },
	call: vi.fn(),
	createResource: vi.fn(),
	toast: { create: vi.fn() },
}))
vi.mock("@/utils/apiWrapper", () => ({ call: (...a) => call(...a) }))
vi.mock("@/composables/useToast", () => ({
	useToast: () => ({ showError: vi.fn(), showSuccess: vi.fn() }),
}))
globalThis.__ = (s, args = []) => String(s).replace(/\{(\d+)\}/g, (_, i) => args[i])

import ConfirmHost from "@/components/mobile/ConfirmHost.vue"
import KtHomePage from "@/components/mobile/KtHomePage.vue"
import SpgOrdersPage from "@/components/mobile/SpgOrdersPage.vue"
import { confirmAction } from "@/composables/useConfirm"

const mocks = { __: globalThis.__ }
const order = (name) => ({ name, total_qty: 1, grand_total: 1000, creation: "2026-12-14 09:00:00", dikirim: 0 })

beforeEach(() => {
	call.mockReset()
	document.body.classList.remove("pos-mobile-ui")
})

describe("skeletons instead of spinners (T6.4)", () => {
	it("Pesanan Saya shows 3 skeleton cards while loading, then the real list", async () => {
		let release
		call.mockImplementation(
			() => new Promise((r) => (release = () => r([order("SPO-1")]))),
		)
		const w = mount(SpgOrdersPage, { global: { mocks } })
		await flushPromises()
		expect(w.find("[data-test='orders-skeleton']").exists()).toBe(true)
		expect(w.findAll("[data-test='skeleton']").length).toBeGreaterThanOrEqual(9)
		expect(w.text()).not.toContain("Memuat pesanan")
		release()
		await flushPromises()
		expect(w.find("[data-test='orders-skeleton']").exists()).toBe(false)
		expect(w.find("[data-order='SPO-1']").exists()).toBe(true)
	})

	it("KT Beranda shows the kas card skeleton while the context loads", async () => {
		let release
		call.mockImplementation(() => new Promise((r) => (release = () => r({ cabang: [] }))))
		const w = mount(KtHomePage, { global: { mocks } })
		await flushPromises()
		expect(w.find("[data-test='home-skeleton']").exists()).toBe(true)
		release()
		await flushPromises()
		expect(w.find("[data-test='home-skeleton']").exists()).toBe(false)
	})
})

describe("busy buttons block a second tap (T6.6)", () => {
	async function mountWith(orders) {
		call.mockImplementation(async (method) => {
			if (method === "nextend.pos_order.get_my_orders") return orders
			return new Promise(() => {}) // cancel_order never answers: stays in flight
		})
		const w = mount(SpgOrdersPage, { global: { mocks } })
		await flushPromises()
		return w
	}

	it("Batalkan: spinner, every action disabled, cancel_order sent once", async () => {
		const w = await mountWith([order("SPO-1"), order("SPO-2")])
		await w.find("[data-order='SPO-1'] [data-action='batal']").trigger("click")
		await w.find("[data-test='confirm-ok']").trigger("click")
		await flushPromises()
		const btn = w.find("[data-order='SPO-1'] [data-action='batal']")
		expect(btn.attributes("disabled")).toBeDefined()
		expect(btn.find("[data-test='spinner']").exists()).toBe(true)
		expect(w.find("[data-order='SPO-2'] [data-action='batal']").attributes("disabled")).toBeDefined()
		await btn.trigger("click")
		await w.find("[data-order='SPO-2'] [data-action='batal']").trigger("click")
		const cancels = call.mock.calls.filter(([m]) => m === "nextend.pos_order.cancel_order")
		expect(cancels).toHaveLength(1)
	})

	it("Ubah in flight (editing prop): spinner on that row, all actions disabled", async () => {
		const w = await mountWith([order("SPO-1")])
		await w.setProps({ editing: "SPO-1" })
		expect(w.find("[data-action='ubah'] [data-test='spinner']").exists()).toBe(true)
		for (const a of ["ubah", "batal", "qr"]) {
			expect(w.find(`[data-action='${a}']`).attributes("disabled")).toBeDefined()
		}
	})
})

describe("ConfirmHost (T6.7)", () => {
	it("a confirmAction on the phone renders the sheet and resolves on Ya", async () => {
		document.body.classList.add("pos-mobile-ui")
		const w = mount(ConfirmHost, { attachTo: document.body, global: { mocks } })
		const answer = confirmAction({ title: "Hapus pengeluaran Parkir?", danger: true, confirmLabel: "Hapus" })
		await flushPromises()
		expect(document.querySelector("[data-test='confirm-title']").textContent).toContain("Hapus pengeluaran Parkir?")
		document.querySelector("[data-test='confirm-ok']").click()
		await expect(answer).resolves.toBe(true)
		await flushPromises()
		expect(document.querySelector("[data-test='confirm-sheet']")).toBeNull()
		w.unmount()
	})

	it("closing the sheet (Tidak / backdrop / drag) resolves false", async () => {
		document.body.classList.add("pos-mobile-ui")
		const w = mount(ConfirmHost, { attachTo: document.body, global: { mocks } })
		const answer = confirmAction({ title: "Batalkan?" })
		await flushPromises()
		document.querySelector("[data-test='confirm-cancel']").click()
		await expect(answer).resolves.toBe(false)
		w.unmount()
	})
})
