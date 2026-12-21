// @vitest-environment jsdom
import { flushPromises, mount } from "@vue/test-utils"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
const mocks = vi.hoisted(() => ({ read: vi.fn(), send: vi.fn() }))
vi.mock("@/utils/purchasingOperations", () => ({ purchasing: (...a) => mocks.read(...a), sendOperation: (...a) => mocks.send(...a), newRequestKey: () => "return-attempt-A", operationError: e => e.message, requestStatus: s => s }))
vi.mock("vue-router", () => ({ onBeforeRouteLeave: vi.fn() }))
globalThis.__ = (s, args = []) => String(s).replace(/\{(\d+)\}/g, (_, i) => args[i])
import SupplierReturnPanel from "../SupplierReturnPanel.vue"
import OperasionalToko from "../OperasionalToko.vue"
const context = { capabilities: { supplier_return_requests: true }, supplier_return_warehouses: [{ name: "WH-A", company: "PT A" }] }
const item = { name: "CAT-A", item_name: "Cat putih", stock_uom: "Kaleng", uoms: [{ uom: "Kaleng", must_be_whole_number: 1 }, { uom: "Liter", must_be_whole_number: 0 }] }
const history = { name: "RET-A", warehouse: "WH-A", company: "PT A", supplier: "SUP-A", status: "Menunggu Persetujuan", creation: "2026-12-21 10:00:00", lines: [{ item_code: "CAT-A", item_name: "Cat putih", qty: 2, uom: "Kaleng", reason: "Rusak" }] }
let wrappers = []
const create = (props = {}, component = SupplierReturnPanel) => {
 const w = mount(component, { props: { context, ...(component === SupplierReturnPanel ? { active: true } : {}), ...props }, global: { mocks: { __: globalThis.__ } } }); wrappers.push(w); return w
}
beforeEach(() => {
 vi.clearAllMocks()
 mocks.read.mockImplementation(async (method, args) => {
  if (method.endsWith(".search")) return args.kind === "supplier" ? [{ name: "SUP-A", supplier_name: "Supplier A" }] : [item]
  if (method.endsWith("get_request")) return history
  return { rows: [], has_more: false }
 })
 mocks.send.mockResolvedValue({ name: "RET-A" })
})
afterEach(() => { wrappers.forEach(w => w.unmount()); wrappers = []; vi.useRealTimers(); document.body.innerHTML = "" })
async function draft(w) {
 await flushPromises(); await w.get('[data-test="new-supplier-return"]').trigger("click")
 vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] })
 await w.get('[data-test="return-supplier-search"]').setValue("Supplier")
 await vi.advanceTimersByTimeAsync(260); await flushPromises()
 await w.get('[data-test="return-choose-supplier"]').trigger("click")
 await w.get('[data-test="return-item-search"]').setValue("Cat")
 await vi.advanceTimersByTimeAsync(260); await flushPromises()
 await w.get('[data-test="return-choose-item"]').trigger("click")
 await w.get('[data-test="return-qty"]').setValue("2")
 await w.get('[data-test="return-reason"]').setValue("Kemasan rusak")
 vi.useRealTimers()
}
const send = async w => { await w.get("form#ops-supplier-return-form").trigger("submit"); await flushPromises() }

describe("POS supplier return requests", () => {
 it("uses only scoped warehouses and sends a request through the existing adapter", async () => {
  const w = create(); await draft(w)
  expect(w.get('[data-test="return-warehouse"]').findAll("option").map(o => o.attributes("value"))).toEqual(["", "WH-A"])
  await send(w)
  expect(mocks.send).toHaveBeenCalledWith("supplier_returns_pos.submit_request", { payload: { warehouse: "WH-A", supplier: "SUP-A", request_key: "return-attempt-A", lines: [{ item_code: "CAT-A", qty: 2, uom: "Kaleng", reason: "Kemasan rusak", photo: undefined }] } })
  expect(w.text()).toContain("RET-A berhasil dikirim")
 })
 it("blocks invalid quantities, fractional whole units, and missing reasons", async () => {
  const w = create(); await draft(w)
  for (const qty of ["0", "-1", "1,5", "abc"]) { await w.get('[data-test="return-qty"]').setValue(qty); await send(w) }
  await w.get('[data-test="return-qty"]').setValue("2"); await w.get('[data-test="return-reason"]').setValue(" "); await send(w)
  expect(mocks.send).not.toHaveBeenCalled(); expect(w.find('[role="alert"]').text()).toContain("alasan retur")
 })
 it("retains an immutable attempt after uncertain response and retries the same identity", async () => {
  const w = create(); await draft(w)
  mocks.send.mockRejectedValueOnce(Object.assign(new Error("Koneksi terputus"), { uncertain: true }))
  await send(w)
  expect(w.find("fieldset").attributes("disabled")).toBeDefined()
  expect(w.text()).toContain("Coba kirim ulang")
  const first = structuredClone(mocks.send.mock.calls[0])
  await send(w)
  expect(mocks.send.mock.calls[1]).toEqual(first)
 })
 it("prevents double submission while waiting for the server", async () => {
  const w = create(); await draft(w); let release
  mocks.send.mockImplementationOnce(() => new Promise(r => { release = r }))
  await send(w); await send(w)
  expect(mocks.send).toHaveBeenCalledTimes(1)
  expect(w.get('[data-test="send-supplier-return"]').attributes("disabled")).toBeDefined()
  release({ name: "RET-A" }); await flushPromises()
 })
 it("preserves the draft while offline and does not send writes", async () => {
  const w = create(); await draft(w); await w.setProps({ offline: true }); await send(w)
  expect(mocks.send).not.toHaveBeenCalled(); expect(w.get('[data-test="return-reason"]').element.value).toBe("Kemasan rusak")
 })
 it("shows branch request status and progress without approval or finance buttons", async () => {
  mocks.read.mockImplementation(async method => method.endsWith("get_request") ? { ...history, note: "Mohon tunggu pengambilan" } : { rows: [history], has_more: false })
  const w = create(); await flushPromises()
  await w.findAll("button").find(b => b.text() === "Lihat pengajuan").trigger("click"); await flushPromises()
  expect(w.text()).toContain("Rusak"); expect(w.text()).toContain("Mohon tunggu pengambilan")
  expect(w.findAll("button").map(b => b.text()).join(" ")).not.toMatch(/Setujui|Debit|Bayar|Ambil supplier/)
 })
 it("rejects unsupported photo files before submitting", async () => {
  const w = create(); await draft(w)
  const input = w.get('input[type="file"]')
  Object.defineProperty(input.element, "files", { value: [new File(["text"], "bad.pdf", { type: "application/pdf" })], configurable: true })
  await input.trigger("change"); await flushPromises()
  expect(w.find('[role="alert"]').text()).toContain("Pilih foto JPG")
 })
 it("opens the new panel directly from the initial tab and hides it without capability", async () => {
  const w = create({ modelValue: true, initialTab: "supplierReturns" }, OperasionalToko); await flushPromises()
  const button = document.querySelector('[data-test="tab-supplier-returns"]')
  expect(button.getAttribute("aria-pressed")).toBe("true")
  expect(document.querySelector('[aria-label="Retur supplier"]')).not.toBeNull()
  w.unmount(); wrappers = wrappers.filter(r => r !== w)
  create({ modelValue: true, context: { capabilities: {} } }, OperasionalToko); await flushPromises()
  expect(document.querySelector('[data-test="tab-supplier-returns"]')).toBeNull()
 })
})
