// @vitest-environment jsdom
import { flushPromises, mount } from "@vue/test-utils"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
const call = vi.fn()
vi.mock("@/utils/apiWrapper", () => ({ call: (...args) => call(...args) }))
vi.mock("@/utils/currency", () => ({ formatCurrency: (n,c) => `${c} ${n}` }))
vi.hoisted(() => { globalThis.__ = s => s })
import BranchTaxStatus from "@/components/mobile/BranchTaxStatus.vue"
const record = (extra={}) => ({name:"TXPJR-001",customer_name:"Ibu Sari",posting_date:"2026-12-21",company:"PT A",currency:"IDR",grand_total:125000,status:"Dikembalikan",alasan:"Perbaiki nama pembeli",...extra})
let wrappers=[]
async function page() {
 const w=mount(BranchTaxStatus,{props:{posProfile:"POS A"},global:{mocks:{__:globalThis.__}}})
 wrappers.push(w); await flushPromises(); return w
}
beforeEach(()=>{call.mockReset();call.mockResolvedValue({rows:[record()],has_more:false,branch:"WG-0001",branch_label:"Cabang A"})})
afterEach(()=>{wrappers.forEach(w=>w.unmount());wrappers=[]})
describe("BranchTaxStatus",()=>{
 it("shows invoice facts, currency and return reason without editing actions",async()=>{
  const w=await page()
  for(const s of ["TXPJR-001","Ibu Sari","21-12-2026","PT A","IDR 125000","Perbaiki nama pembeli","Cabang A"])expect(w.text()).toContain(s)
  expect(w.text()).not.toContain("WG-0001")
  expect(w.findAll("a")).toHaveLength(0)
  expect(call).toHaveBeenCalledWith("nextend.tax_status.get_status",expect.objectContaining({pos_profile:"POS A",offset:0}))
 })
 it("distinguishes email queueing from customer delivery",async()=>{
  call.mockResolvedValue({rows:[record({status:"Terkirim",alasan:null,no_seri:"12345678901234567",dikirim_pada:"2026-12-21 10:30:00"})],branch:"A"})
  const w=await page()
  for(const s of ["12345678901234567","21-12-2026 10:30","belum berarti diterima pelanggan"])expect(w.text()).toContain(s)
 })
 it("applies search/status/date filters and resets pagination",async()=>{
  call.mockResolvedValueOnce({rows:[record()],has_more:true,branch:"A"})
  const w=await page()
  call.mockResolvedValueOnce({rows:[record({name:"TXPJR-002"})],has_more:false,branch:"A"})
  await w.findAll("button").find(b=>b.text()==="Muat lagi").trigger("click");await flushPromises()
  expect(call.mock.lastCall[1].offset).toBe(1);expect(w.findAll("[data-invoice]")).toHaveLength(2)
  await w.find('input[type="search"]').setValue("Sari");await w.find("select").setValue("Diminta")
  await w.findAll('input[type="date"]')[0].setValue("2026-12-01")
  await w.find("form").trigger("submit");await flushPromises()
  expect(call.mock.lastCall[1]).toMatchObject({search:"Sari",status:"Diminta",from_date:"2026-12-01",offset:0})
  expect(w.findAll("[data-invoice]")).toHaveLength(1)
 })
 it("rejects reversed dates without another API request",async()=>{
  const w=await page(),dates=w.findAll('input[type="date"]')
  await dates[0].setValue("2026-12-22");await dates[1].setValue("2026-12-21");await w.find("form").trigger("submit")
  expect(call).toHaveBeenCalledTimes(1);expect(w.find('[role="alert"]').text()).toContain("Tanggal awal")
 })
 it("ignores stale results after switching POS branches",async()=>{
  const w=await page();let release
  call.mockImplementationOnce(()=>new Promise(r=>{release=r}))
  await w.find("form").trigger("submit")
  call.mockResolvedValueOnce({rows:[],has_more:false,branch:"B"})
  await w.setProps({posProfile:"POS B"});await flushPromises()
  expect(w.findAll("[data-invoice]")).toHaveLength(0)
  release({rows:[record()],branch:"A"});await flushPromises()
  expect(w.text()).not.toContain("TXPJR-001")
 })
 it("shows permission errors and escapes returned notes on retry",async()=>{
  call.mockRejectedValueOnce({messages:["Cabang tidak diizinkan"]})
  const w=await page();expect(w.find('[role="alert"]').text()).toBe("Cabang tidak diizinkan")
  call.mockResolvedValueOnce({rows:[record({alasan:'<img src=x onerror="alert(1)">'})],branch:"A"})
  await w.find("form").trigger("submit");await flushPromises()
  expect(w.find("img").exists()).toBe(false);expect(w.text()).toContain("<img")
 })
})
