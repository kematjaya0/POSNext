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
vi.mock("frappe-ui", () => ({
	Button: { template: "<button><slot /></button>" },
	Dialog: { template: "<div><slot name='body-content' /></div>" },
	FeatherIcon: { template: "<i />" },
}))
globalThis.__ = (s, args = []) =>
	String(s).replace(/\{(\d+)\}/g, (_, i) => args[i])

import SpgOrdersPage from "@/components/mobile/SpgOrdersPage.vue"
import SpgOrdersDialog from "@/components/sale/SpgOrdersDialog.vue"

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
	window.confirm = vi.fn(() => true)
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
		expect(w.text()).toContain("Belum ada pesanan aktif")
	})

	it("shows the selected customer's name and omits the customer line on a walk-in order", async () => {
		orders = [order("SPO-000001-1", { customer_name: "Toko Sinar" }), orders[1]]
		const w = await mountPage()
		expect(w.find("[data-order='SPO-000001-1'] [data-test='order-customer']").text()).toBe("Toko Sinar")
		expect(w.find("[data-order='SPO-000002-1'] [data-test='order-customer']").exists()).toBe(false)
	})

	it("shows the PT and CV transfer instructions while the order is pending approval", async () => {
		orders = [order("SPO-1", { approval_status: "Pending" })]
		call.mockImplementation(async (method) => {
			if (method.endsWith("get_my_orders")) return orders
			if (method.endsWith("get_order")) return { parts: [
				{ name: "PT-1", company: "PT Contoh", grand_total: 30000 },
				{ name: "CV-1", company: "CV Contoh", grand_total: 20000 },
			] }
			return { modes: ["BCA"], rekening_mode: { BCA: {
				"PT Contoh": { bank: "BCA", nomor: "111" },
				"CV Contoh": { bank: "BCA", nomor: "222" },
			} } }
		})
		const w = await mountPage()
		await w.find("[data-action='transfer-info']").trigger("click")
		await flushPromises()
		expect(w.find("[data-action='qr']").exists()).toBe(false)
		expect(w.findAll("[data-test='transfer-account-number']").map((row) => row.text())).toEqual(["111", "222"])
		expect(w.text()).toContain("Pastikan nominal akhir di kasir")
	})

	it("shows pending and rejected orders without QR and enables the QR after approval", async () => {
		orders = [
			order("SPO-000001-1", { approval_status: "Pending" }),
			order("SPO-000002-1", { approval_status: "Rejected", rejection_reason: "Periksa harga" }),
		]
		const w = await mountPage()
		const statuses = () => w.findAll("header [data-test='order-approval']")
		expect(statuses().map((badge) => badge.text())).toEqual(["Menunggu", "Ditolak"])
		expect(statuses()[0].attributes("title")).toBe("Menunggu persetujuan")
		expect(w.find("[data-test='order-rejection']").text()).toBe("Periksa harga")
		expect(w.findAll("[data-action='qr']")).toHaveLength(0)
		orders = [order("SPO-000001-1", { approval_status: "Approved" }), orders[1]]
		await w.vm.loadOrders()
		expect(statuses().map((badge) => badge.text())).toEqual(["Siap dibayar", "Ditolak"])
		await w.find("[data-action='qr']").trigger("click")
		await flushPromises()
		expect(w.find("[data-order='SPO-000001-1'] #q").exists()).toBe(true)
	})

	it("places the same status in the desktop card header with the rejection reason below it", async () => {
		orders = [order("SPO-000001-1", { approval_status: "Rejected", rejection_reason: "Periksa harga" })]
		const w = mount(SpgOrdersDialog, {
			props: { modelValue: false },
			global: { mocks: { __: globalThis.__ } },
		})
		await w.setProps({ modelValue: true })
		await flushPromises()
		expect(w.find("header [data-test='order-approval']").text()).toBe("Ditolak")
		expect(w.find("header [data-test='order-rejection']").exists()).toBe(false)
		expect(w.find("[data-test='order-rejection']").text()).toBe("Periksa harga")
	})

	const clickBatal = (w, name) =>
		w.find(`[data-order='${name}'] [data-action='batal']`).trigger("click")

	it("Batalkan opens the confirm sheet and does not call cancel_order yet", async () => {
		const w = await mountPage()
		await clickBatal(w, "SPO-000001-1")
		expect(w.find("[data-test='confirm-title']").text()).toBe("Batalkan pesanan SPO-000001-1?")
		expect(window.confirm).not.toHaveBeenCalled()
		expect(call).not.toHaveBeenCalledWith("nextend.pos_order.cancel_order", expect.anything())
	})

	it("Ya, batalkan calls cancel_order and removes the row", async () => {
		const w = await mountPage()
		await clickBatal(w, "SPO-000001-1")
		await w.find("[data-test='confirm-ok']").trigger("click")
		await flushPromises()
		expect(call).toHaveBeenCalledWith("nextend.pos_order.cancel_order", {
			name: "SPO-000001-1",
		})
		expect(w.find("[data-order='SPO-000001-1']").exists()).toBe(false)
		expect(w.find("[data-order='SPO-000002-1']").exists()).toBe(true)
		expect(w.find("[data-test='confirm-sheet']").exists()).toBe(false)
	})

	it("Tidak keeps the order and never calls cancel_order", async () => {
		const w = await mountPage()
		await clickBatal(w, "SPO-000001-1")
		await w.find("[data-test='confirm-cancel']").trigger("click")
		await flushPromises()
		expect(call).not.toHaveBeenCalledWith("nextend.pos_order.cancel_order", expect.anything())
		expect(w.find("[data-order='SPO-000001-1']").exists()).toBe(true)
		expect(w.find("[data-test='confirm-sheet']").exists()).toBe(false)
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
		await w.find("[data-test='confirm-ok']").trigger("click")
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

	it("shows the just-saved group under its group code with the nota split", async () => {
		const groupOrders = [order("SPG-261215-0001"), order("SPO-000001-1")]
		call.mockImplementation(async (method) =>
			method === "nextend.pos_order.get_my_orders" ? groupOrders : null,
		)
		const parts = [
			{ name: "SPO-261215-0001", company: "MAJU JAYA PT", label: "Nota PPN", abbr: "MJP", is_pkp: true, total_taxes_and_charges: 20018.02, grand_total: 202000 },
			{ name: "SPO-261215-0002", company: "BUANA INDAH SENTOSA, CV", label: "Nota Non PPN", abbr: "BISC", is_pkp: false, total_taxes_and_charges: 0, grand_total: 45000 },
		]
		const w = await mountPage({
			highlight: order("SPO-261215-0001", {
				kode: "SPG-261215-0001",
				qr_svg: "<svg id='grup'/>",
				parts,
				grand_total: 247000,
			}),
		})
		const names = w.findAll("[data-test='order-name']").map((e) => e.text())
		expect(names[0]).toBe("SPG-261215-0001")
		const card = w.find("[data-order='SPG-261215-0001']")
		expect(card.find("#grup").exists()).toBe(true)
		const rows = card.findAll("[data-test='company-total']").map((e) => e.text())
		expect(rows).toHaveLength(2)
		expect(rows[0]).toContain("PT")
		expect(rows[0]).toContain("202,000")
		expect(rows[0]).toContain("termasuk PPN")
		expect(rows[1]).toContain("CV")
		expect(rows[1]).toContain("45,000")
		expect(rows[1]).not.toContain("termasuk PPN")
		expect(card.find("[data-test='company-totals']").text()).toContain("Dibayar terpisah per nota")
		expect(card.find("[data-test='company-total-all']").text()).toContain("Total keseluruhan")
		expect(card.find("[data-test='company-total-all']").text()).toContain("247,000")
	})

	it("shows the code as text right under the QR with the hint for the cashier's search", async () => {
		const groupOrders = [order("SPG-261215-0001")]
		call.mockImplementation(async (method) =>
			method === "nextend.pos_order.get_my_orders" ? groupOrders : null,
		)
		const w = await mountPage({
			highlight: order("SPO-261215-0001", { kode: "SPG-261215-0001", qr_svg: "<svg id='grup'/>" }),
		})
		const card = w.find("[data-order='SPG-261215-0001']")
		const html = card.html()
		expect(html.indexOf("data-test=\"order-qr\"")).toBeLessThan(html.indexOf("data-test=\"order-code\""))
		expect(card.find("[data-test='order-code']").text()).toBe("SPG-261215-0001")
		expect(card.find("[data-test='order-code-hint']").text()).toContain("Ketik kode ini di pencarian pesanan kasir")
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

describe("Daftar barang pesanan", () => {
	const item = (name, extra = {}) => ({
		name, item_code: name, item_name: `Barang ${name}`, qty: 2, uom: "Pcs", rate: 1000, amount: 2000, company: "MAJU JAYA PT", ...extra,
	})
	const items = [
		item("A"),
		item("T", { addon_parent_key: "k1", addon_group: "Tinta Propan", item_name: "Jasa" }),
		item("B", { company: "BUANA, CV", kurang_stok: 1, keterangan: "warna biru" }),
		item("C", { is_free_item: 1, amount: 0 }),
		item("D"),
	]

	it("is shown read-only on every waiting order, also before approval", async () => {
		orders = [order("SPG-1", { items, approval_status: "Pending" })]
		const w = await mountPage()
		const box = w.find("[data-test='order-items']")
		expect(box.text()).toContain("Daftar barang (4)")
		expect(box.text()).toContain("+ Tinta Propan")
		expect(box.text()).toContain("Stok kurang")
		expect(box.text()).toContain("warna biru")
		expect(box.text()).toContain("Gratis")
		expect(box.text()).toContain("CV")
		expect(box.find("input").exists()).toBe(false)
		expect(w.findAll("[data-test='order-item']")).toHaveLength(4)
		await w.find("[data-action='semua-barang']").trigger("click")
		expect(w.findAll("[data-test='order-item']")).toHaveLength(5)
	})

	it("is left out when the server sends no items", async () => {
		const w = await mountPage()
		expect(w.find("[data-test='order-items']").exists()).toBe(false)
	})

	it("is shown in the desktop dialog too", async () => {
		orders = [order("SPG-1", { items: [item("A")] })]
		const w = mount(SpgOrdersDialog, {
			props: { modelValue: false },
			global: { mocks: { __: globalThis.__ } },
		})
		await w.setProps({ modelValue: true })
		await flushPromises()
		expect(w.find("[data-test='order-items']").text()).toContain("Barang A")
		expect(w.find("[data-action='semua-barang']").exists()).toBe(false)
	})
})

describe("SpgOrdersPage - gagal muat dan offline", () => {
	it("a load failure is not an empty list, and can be retried", async () => {
		call.mockRejectedValueOnce({ messages: ["Server sibuk"] })
		const w = await mountPage()
		expect(w.find("[data-test='orders-error']").text()).toContain("Server sibuk")
		expect(w.text()).not.toContain("Belum ada pesanan aktif")
		await w.find("[data-test='orders-retry']").trigger("click")
		await flushPromises()
		expect(w.find("[data-test='orders-error']").exists()).toBe(false)
		expect(w.findAll("[data-test='order-name']")).toHaveLength(2)
	})

	it("offline: says so, asks nothing, and loads when the connection returns", async () => {
		const w = await mountPage({ offline: true })
		expect(w.find("[data-test='orders-offline']").text()).toContain("Sambungkan POS")
		expect(w.text()).not.toContain("Belum ada pesanan aktif")
		expect(call).not.toHaveBeenCalled()
		await w.setProps({ offline: false })
		await flushPromises()
		expect(w.findAll("[data-test='order-name']")).toHaveLength(2)
	})

	it("offline with a loaded list: the actions are off", async () => {
		const w = await mountPage()
		await w.setProps({ offline: true })
		expect(w.find("[data-action='batal']").attributes("disabled")).toBeDefined()
		expect(w.find("[data-action='ubah']").attributes("disabled")).toBeDefined()
	})
})
