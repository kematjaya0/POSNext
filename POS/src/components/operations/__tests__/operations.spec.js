// @vitest-environment jsdom
import { flushPromises, mount } from "@vue/test-utils"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

const mocks = vi.hoisted(() => ({
	purchasing: vi.fn(),
	send: vi.fn(),
	media: vi.fn(),
	printer: vi.fn(),
	createBarcode: vi.fn(),
	printBarcode: vi.fn(),
}))
vi.mock("@/utils/purchasingOperations", () => ({
	purchasing: (...args) => mocks.purchasing(...args),
	sendOperation: (...args) => mocks.send(...args),
	loadPurchasingMedia: (...args) => mocks.media(...args),
	loadReceivingBarcode: (...args) => mocks.printer(...args),
	newRequestKey: () => crypto.randomUUID(),
	operationError: (e) => e.message,
	requestStatus: (s) => s,
	checkStatus: (row) => (row.rejected ? "Ditolak" : "Menunggu admin"),
}))
globalThis.__ = (text, args = []) =>
	String(text).replace(/\{(\d+)\}/g, (_, i) => args[i])

import RequestPanel from "../RequestPanel.vue"
import ReceivingPanel from "../ReceivingPanel.vue"
import OperasionalToko from "../OperasionalToko.vue"

const context = {
	today: "2026-12-14",
	receiving_barcode_asset:
		"/assets/nextend/dist/js/receiving_barcode.bundle.test.js",
	capabilities: { requests: true, check_receipts: true },
	warehouses: [
		{
			name: "WH-A",
			warehouse_name: "Toko A",
			warehouse_group_label: "Cabang A",
			company: "PT",
		},
	],
}
const item = {
	name: "CAT-A",
	item_name: "Cat putih 5 L",
	stock_uom: "Kaleng",
	purchase_uom: "Kaleng",
	uoms: [
		{ uom: "Kaleng", must_be_whole_number: 1, conversion_factor: 1 },
		{ uom: "Karton", must_be_whole_number: 1, conversion_factor: 4 },
	],
}
const order = {
	name: "PO-A",
	modified: "2026-12-14 10:00:00",
	warehouse: "WH-A",
	warehouse_name: "Toko A",
	supplier_name: "Supplier A",
	today: context.today,
	items: [
		{
			row_name: "PO-ROW-1",
			item_code: item.name,
			item_name: item.item_name,
			available_qty: 6,
			uom: "Kaleng",
		},
		{
			row_name: "PO-ROW-2",
			item_code: "CAT-B",
			item_name: "Cat B",
			available_qty: 2,
			uom: "Kaleng",
		},
	],
}
const wrappers = []
const create = (component, props = {}) => {
	const wrapper = mount(component, {
		props: {
			context,
			...(component === OperasionalToko ? {} : { active: true }),
			...props,
		},
		global: { mocks: { __: globalThis.__ } },
		attachTo: document.body,
	})
	wrappers.push(wrapper)
	return wrapper
}
beforeEach(() => {
	HTMLDialogElement.prototype.close = function () {
		this.removeAttribute("open")
	}
	HTMLDialogElement.prototype.showModal = function () {
		this.setAttribute("open", "")
	}
	vi.clearAllMocks()
	mocks.media.mockResolvedValue()
	mocks.createBarcode.mockResolvedValue("BC-001")
	mocks.printBarcode.mockResolvedValue("dialog")
	mocks.printer.mockResolvedValue({
		create: mocks.createBarcode,
		print: mocks.printBarcode,
	})
	mocks.purchasing.mockImplementation(async (method) => {
		if (method === "api.search") return [item]
		if (method === "receiving.get_order") return structuredClone(order)
		if (method === "receiving.get_orders")
			return { rows: [{ ...order, item_count: 2 }], has_more: false }
		if (method === "api.get_request")
			return { name: "MR-A", status: "Pending", items: [] }
		return { rows: [], has_more: false }
	})
	mocks.send.mockResolvedValue({ name: "DOC-A" })
})
afterEach(() => {
	wrappers.splice(0).forEach((w) => w.unmount())
	document.body.innerHTML = ""
	vi.useRealTimers()
})
async function requestDraft(wrapper) {
	await flushPromises()
	await wrapper.get('[data-test="new-request"]').trigger("click")
	vi.useFakeTimers()
	await wrapper.get('[data-test="request-item-search"]').setValue("Cat")
	await vi.advanceTimersByTimeAsync(260)
	await flushPromises()
	await wrapper.get('[data-test="choose-request-item"]').trigger("click")
	vi.useRealTimers()
}
async function checkDraft(wrapper) {
	await flushPromises()
	await wrapper.get('[data-test="open-order"]').trigger("click")
	await flushPromises()
}
async function fillDelivery(wrapper, number = "SJ-001", barcode = `BAR-${number}`, files = [`${number}.pdf`]) {
	await wrapper.get('[data-test="delivery-number"]').setValue(number)
	await wrapper.get('[data-test="delivery-barcode"]').setValue(barcode)
	await wrapper.get('[data-test="verdict-match"]').trigger("click")
	const input = wrapper.get('[data-test="delivery-files"]')
	Object.defineProperty(input.element, "files", {
		configurable: true,
		value: files.map((name) => new File(["test PDF"], name, { type: "application/pdf" })),
	})
	await input.trigger("change")
	await flushPromises()
}

describe("Permintaan mobile", () => {
	it("memakai tambahan tujuan MR tanpa mengubah gudang proses lain", async () => {
		const extra = { ...context.warehouses[0], name: "WH-U", warehouse_name: "Gudang U" }
		const scopedContext = { ...context, request_warehouses: [...context.warehouses, extra] }
		const wrapper = create(RequestPanel, { context: scopedContext })
		await requestDraft(wrapper)
		await wrapper.get('[data-test="request-warehouse"]').setValue("WH-U")
		await wrapper.get("#ops-request-form").trigger("submit")
		await flushPromises()
		expect(mocks.send).toHaveBeenCalledWith("api.create_request", expect.objectContaining({ warehouse: "WH-U" }))
		expect(scopedContext.warehouses.map(w => w.name)).toEqual(["WH-A"])
	})

	it("mengirim gudang, tanggal, satuan pilihan dan angka Indonesia tanpa harga", async () => {
		const wrapper = create(RequestPanel)
		await requestDraft(wrapper)
		await wrapper.get('[data-test="request-qty"]').setValue("1.250")
		await wrapper.get('[data-test="request-uom"]').setValue("Karton")
		await wrapper.get("form#ops-request-form").trigger("submit")
		await flushPromises()
		expect(mocks.send).toHaveBeenCalledWith(
			"api.create_request",
			expect.objectContaining({
				warehouse: "WH-A",
				schedule_date: context.today,
				items: [{ item_code: "CAT-A", qty: 1250, uom: "Karton" }],
				request_key: expect.any(String),
			}),
		)
		expect(wrapper.get('[data-test="request-success"]').text()).toContain(
			"DOC-A",
		)
	})
	it("menggabungkan barang ganda dan menolak jumlah kosong atau pecahan satuan bulat", async () => {
		const wrapper = create(RequestPanel)
		await requestDraft(wrapper)
		vi.useFakeTimers()
		await wrapper.get('[data-test="request-item-search"]').setValue("Cat")
		await vi.advanceTimersByTimeAsync(260)
		await flushPromises()
		await wrapper.get('[data-test="choose-request-item"]').trigger("click")
		vi.useRealTimers()
		expect(wrapper.findAll('[data-test="request-qty"]')).toHaveLength(1)
		await wrapper.get('[data-test="request-qty"]').setValue("0")
		await wrapper.get("#ops-request-form").trigger("submit")
		expect(mocks.send).not.toHaveBeenCalled()
		expect(wrapper.text()).toContain("Jumlah harus lebih dari nol")
		await wrapper.get('[data-test="request-qty"]').setValue("1,5")
		await wrapper.get("#ops-request-form").trigger("submit")
		expect(mocks.send).not.toHaveBeenCalled()
		expect(wrapper.text()).toContain("bilangan bulat")
	})
	it("menyimpan isian ketika ditutup dan mengulang identitas yang sama setelah respons hilang", async () => {
		const wrapper = create(RequestPanel)
		await requestDraft(wrapper)
		mocks.send.mockRejectedValueOnce(
			Object.assign(new Error("Koneksi terputus"), { uncertain: true }),
		)
		await wrapper.get("#ops-request-form").trigger("submit")
		await flushPromises()
		const first = structuredClone(mocks.send.mock.calls[0][1])
		expect(wrapper.get('[data-test="request-qty"]').element.disabled).toBe(
			false,
		) // disabled by its fieldset
		expect(wrapper.get("#ops-request-form fieldset").element.disabled).toBe(
			true,
		)
		await wrapper.setProps({ active: false })
		await wrapper.setProps({ active: true })
		expect(wrapper.get('[data-test="request-qty"]').element.value).toBe("1")
		await wrapper.get("#ops-request-form").trigger("submit")
		await flushPromises()
		expect(mocks.send.mock.calls[1][1]).toEqual(first)
	})
	it("menolak gudang di luar konteks dan tidak mengirim saat offline", async () => {
		const wrapper = create(RequestPanel, {
			context: { ...context, warehouses: [] },
		})
		await requestDraft(wrapper)
		await wrapper.get("#ops-request-form").trigger("submit")
		expect(mocks.send).not.toHaveBeenCalled()
		expect(wrapper.text()).toContain("Pilih gudang tujuan")
		await wrapper.setProps({ offline: true })
		await wrapper.get("#ops-request-form").trigger("submit")
		expect(mocks.send).not.toHaveBeenCalled()
	})
})

describe("Pengecekan mobile", () => {
	it("menampilkan semua barang dan sisa pesanan tanpa collapsible serta dua pilihan daftar ringkas", async () => {
		const wrapper = create(ReceivingPanel)
		await flushPromises()
		expect(
			wrapper
				.get('[data-test="receiving-list-tabs"]')
				.findAll("button")
				.map((button) => button.text()),
		).toEqual(["Periksa PO", "Riwayat"])
		await checkDraft(wrapper)
		expect(wrapper.find("details").exists()).toBe(false)
		expect(wrapper.get('[data-test="order-items"]').text()).toContain(
			"Cat putih 5 L",
		)
		expect(wrapper.get('[data-test="order-items"]').text()).toContain(
			"6 Kaleng",
		)
		expect(wrapper.get('[data-test="order-items"]').text()).toContain("Cat B")
		expect(wrapper.get('[data-test="verdict-match"]').classes()).toContain(
			"ops-verdict-match",
		)
		expect(wrapper.get('[data-test="verdict-excess"]').classes()).toContain(
			"ops-verdict-excess",
		)
		expect(wrapper.get('[data-test="delivery-number-note"]').text()).toContain(
			"Satu penerimaan untuk satu surat jalan",
		)
		expect(wrapper.find('[data-test="add-delivery"]').exists()).toBe(false)
	})
	it("menampilkan nomor SJ, barcode, jumlah foto di riwayat dan galeri beberapa foto SJ di detail", async () => {
		mocks.purchasing.mockImplementation(async (method) => {
			if (method === "receiving.get_orders")
				return { rows: [{ ...order, item_count: 2 }], has_more: false }
			if (method === "receiving.get_checks")
				return {
					rows: [
						{ name: "CHECK-1", purchase_order: "PO-A", supplier_name: "Supplier A", warehouse_name: "Toko A", received_on: "2026-12-14", delivery_note_no: "SJ-001", sj_barcode: "BC-1", photo_count: 3, rejected: 0, receipt_docstatus: 1 },
						{ name: "CHECK-2", purchase_order: "PO-A", supplier_name: "Supplier A", warehouse_name: "Toko A", received_on: "2026-12-14", delivery_note_no: "SJ-002", sj_barcode: "BC-2", photo_count: 1, rejected: 0, receipt_docstatus: 1 },
					],
					has_more: false,
				}
			if (method === "receiving.get_check")
				return {
					name: "CHECK-1", supplier_name: "Supplier A", purchase_order: "PO-A", warehouse_name: "Toko A", status: "PR disahkan", received_on: "2026-12-14", checked_by: "Petugas", delivery_note_no: "SJ-001", sj_barcode: "BC-1", field_verdict: "match", files: [
						{ name: "F1", file_name: "sj-halaman-1.png", file_url: "/files/sj-halaman-1.png" },
						{ name: "F2", file_name: "sj-halaman-2.png", file_url: "/files/sj-halaman-2.png" },
					],
				}
			return { rows: [], has_more: false }
		})
		const wrapper = create(ReceivingPanel)
		await flushPromises()
		await wrapper.get('[data-test="receiving-list-tabs"] button:nth-child(2)').trigger("click")
		await flushPromises()
		const identities = wrapper.findAll('[data-test="history-delivery-identity"]').map((node) => node.text())
		expect(identities).toHaveLength(2)
		expect(identities[0]).toContain("SJ-001")
		expect(identities[0]).toContain("BC-1")
		expect(identities[1]).toContain("SJ-002")
		expect(wrapper.findAll('[data-test="history-photo-count"]').map((node) => node.text())).toEqual([
			"3 foto/berkas surat jalan",
			"1 foto/berkas surat jalan",
		])
		await wrapper.get('[data-test="receiving-list-tabs"] button:nth-child(1)').trigger("click")
		await flushPromises()
		await wrapper.get('[data-test="receiving-list-tabs"] button:nth-child(2)').trigger("click")
		await flushPromises()
		await wrapper.get("article .ops-button").trigger("click")
		await flushPromises()
		const gallery = wrapper.get('[data-test="detail-photo-gallery"]')
		expect(gallery.findAll("img")).toHaveLength(2)
		expect(gallery.text()).toContain("sj-halaman-1.png")
		expect(gallery.text()).toContain("sj-halaman-2.png")
	})
	it("membuat barcode lewat printer pembelian dan mencetak ulang kode yang sama setelah gagal cetak", async () => {
		const wrapper = create(ReceivingPanel)
		await checkDraft(wrapper)
		mocks.printBarcode.mockRejectedValueOnce(
			new Error("Printer tidak tersambung"),
		)
		await wrapper.get('[data-test="print-delivery-barcode"]').trigger("click")
		await flushPromises()
		expect(mocks.printer).toHaveBeenCalledWith(context.receiving_barcode_asset)
		expect(wrapper.get('[data-test="delivery-barcode"]').element.value).toBe(
			"BC-001",
		)
		expect(wrapper.text()).toContain("Printer tidak tersambung")
		expect(wrapper.get('[data-test="print-delivery-barcode"]').text()).toBe(
			"Cetak ulang barcode",
		)
		await wrapper.get('[data-test="print-delivery-barcode"]').trigger("click")
		await flushPromises()
		expect(mocks.createBarcode).toHaveBeenCalledTimes(1)
		expect(mocks.printBarcode.mock.calls.map((args) => args[0])).toEqual([
			"BC-001",
			"BC-001",
		])
		expect(wrapper.text()).toContain("Pilih printer label")
	})
	it("mencetak barcode yang sudah diisi tanpa membuat nomor baru dan mencegah cetak ganda", async () => {
		const wrapper = create(ReceivingPanel)
		await checkDraft(wrapper)
		await wrapper.get('[data-test="delivery-barcode"]').setValue("EXISTING-BC")
		let finish
		mocks.printBarcode.mockImplementationOnce(
			() =>
				new Promise((resolve) => {
					finish = resolve
				}),
		)
		await wrapper.get('[data-test="print-delivery-barcode"]').trigger("click")
		await flushPromises()
		expect(wrapper.get('[data-test="send-check"]').element.disabled).toBe(true)
		await wrapper.get('[data-test="print-delivery-barcode"]').trigger("click")
		expect(mocks.createBarcode).not.toHaveBeenCalled()
		expect(mocks.printBarcode).toHaveBeenCalledTimes(1)
		finish("qz")
		await flushPromises()
		expect(wrapper.text()).toContain("Label barcode dikirim ke printer")
		expect(wrapper.emitted("busy").at(-1)).toEqual([false])
	})
	it("mewajibkan nomor, barcode, hasil eksplisit dan bukti tanpa input qty datang", async () => {
		const wrapper = create(ReceivingPanel)
		await checkDraft(wrapper)
		expect(wrapper.findAll('input[inputmode="decimal"]')).toHaveLength(0)
		await wrapper.get("#ops-receiving-form").trigger("submit")
		await flushPromises()
		expect(mocks.send).not.toHaveBeenCalled()
		expect(wrapper.text()).toContain("Pilih hasil pemeriksaan")
		expect(wrapper.text()).toContain("Lampirkan setidaknya satu")
	})
	it("mengirim satu penerimaan dengan satu SJ dan beberapa foto surat jalan", async () => {
		const wrapper = create(ReceivingPanel)
		await checkDraft(wrapper)
		await fillDelivery(wrapper, "SJ-001", "BAR-SJ-001", ["halaman-1.pdf", "halaman-2.pdf", "halaman-3.pdf"])
		mocks.send.mockResolvedValue({ name: "CHECK-1" })
		await wrapper.get("#ops-receiving-form").trigger("submit")
		await flushPromises()
		const [method, payload, files] = mocks.send.mock.calls[0]
		expect(method).toBe("receiving.submit_check")
		expect(payload.items).toEqual([
			{ row_name: "PO-ROW-1", qty: 6 },
			{ row_name: "PO-ROW-2", qty: 2 },
		])
		expect(payload.deliveries).toEqual([
			{ delivery_note_no: "SJ-001", sj_barcode: "BAR-SJ-001", verdict: "match", note: "" },
		])
		expect(files.map((group) => group.map((file) => file.name))).toEqual([
			["halaman-1.pdf", "halaman-2.pdf", "halaman-3.pdf"],
		])
		expect(wrapper.get('[data-test="receiving-success"]').text()).toContain("CHECK-1")
		expect(mocks.purchasing).toHaveBeenCalledWith(
			"receiving.get_checks",
			expect.objectContaining({ mode: "field" }),
		)
	})
	it("menampilkan galeri pratinjau beberapa foto dan menolak lampiran lebih dari delapan", async () => {
		const wrapper = create(ReceivingPanel)
		await checkDraft(wrapper)
		await fillDelivery(wrapper, "SJ-001", "BAR-SJ-001", ["halaman-1.pdf", "halaman-2.pdf"])
		expect(wrapper.get('[data-test="delivery-gallery"]').findAll(".ops-gallery-item")).toHaveLength(2)
		const input = wrapper.get('[data-test="delivery-files"]')
		Object.defineProperty(input.element, "files", {
			configurable: true,
			value: Array.from({ length: 8 }, (_, i) => new File(["x"], `${i}.pdf`)),
		})
		await input.trigger("change")
		expect(wrapper.text()).toContain("Maksimal 8 lampiran")
	})
	it("mengunci percobaan yang belum dikonfirmasi dan memakai kunci yang sama saat coba lagi", async () => {
		const wrapper = create(ReceivingPanel)
		await checkDraft(wrapper)
		await fillDelivery(wrapper)
		mocks.send.mockRejectedValueOnce(
			Object.assign(new Error("Koneksi terputus"), { uncertain: true }),
		)
		await wrapper.get("#ops-receiving-form").trigger("submit")
		await flushPromises()
		const first = structuredClone(mocks.send.mock.calls[0][1])
		expect(wrapper.get('[data-test="send-check"]').text()).toContain(
			"Coba kirim ulang",
		)
		await wrapper.setProps({ active: false })
		await wrapper.setProps({ active: true })
		await wrapper.get("#ops-receiving-form").trigger("submit")
		await flushPromises()
		expect(mocks.send.mock.calls[1][1]).toEqual(first)
	})
	it("memuat ulang PO berubah sambil mempertahankan surat jalan dan foto", async () => {
		const wrapper = create(ReceivingPanel)
		await checkDraft(wrapper)
		await fillDelivery(wrapper)
		mocks.send.mockRejectedValueOnce(
			Object.assign(new Error("PO sudah berubah"), {
				exc_type: "TimestampMismatchError",
			}),
		)
		await wrapper.get("#ops-receiving-form").trigger("submit")
		await flushPromises()
		expect(wrapper.get('[data-test="send-check"]').element.disabled).toBe(true)
		await wrapper
			.findAll("button")
			.find((b) => b.text().includes("Perbarui sisa PO;"))
			.trigger("click")
		await flushPromises()
		expect(wrapper.get('[data-test="delivery-number"]').element.value).toBe(
			"SJ-001",
		)
		expect(wrapper.text()).toContain("SJ-001.pdf")
		expect(wrapper.get('[data-test="send-check"]').element.disabled).toBe(false)
	})
})

describe("Layar Operasional", () => {
	it("menyembunyikan fitur tanpa kemampuan server, mempertahankan form saat kembali ke POS dan menghormati kunci sesi", async () => {
		const wrapper = create(OperasionalToko, {
			modelValue: true,
			context: {
				...context,
				capabilities: { requests: true, check_receipts: false },
			},
		})
		await flushPromises()
		expect(wrapper.find('[data-test="tab-receiving"]').exists()).toBe(false)
		await requestDraft(wrapper.findComponent(RequestPanel))
		await wrapper.setProps({ modelValue: false })
		await wrapper.setProps({ modelValue: true })
		expect(
			wrapper.findComponent(RequestPanel).get('[data-test="request-qty"]')
				.element.value,
		).toBe("1")
		await wrapper.setProps({ locked: true })
		expect(document.querySelector(".ops-screen").style.display).toBe("none")
	})
})
