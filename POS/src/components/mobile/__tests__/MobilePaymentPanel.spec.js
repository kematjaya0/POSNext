// @vitest-environment jsdom
import { mount } from "@vue/test-utils"
import { describe, expect, it } from "vitest"

globalThis.__ = (s, args = []) => String(s).replace(/\{(\d+)\}/g, (_, i) => args[i])

import MobilePaymentPanel from "@/components/mobile/MobilePaymentPanel.vue"
import { applyKey, noteAmounts, rupiah } from "@/components/mobile/paymentKeypad"

const mk = (props = {}) =>
	mount(MobilePaymentPanel, {
		props: { total: 87000, methodName: "Tunai", due: 87000, remaining: 87000, isCash: true, ...props },
		global: { mocks: { __: globalThis.__ } },
	})
const t = (w, n) => w.find(`[data-test="${n}"]`)

describe("keypad helpers", () => {
	it("appends digits, 000 and backspace", () => {
		expect(applyKey(0, "1")).toBe(1)
		expect(applyKey(12, "3")).toBe(123)
		expect(applyKey(100, "000")).toBe(100000)
		expect(applyKey(100000, "back")).toBe(10000)
		expect(applyKey(5, "back")).toBe(0)
		expect(applyKey(0, "back")).toBe(0)
	})
	it("ignores unknown keys and caps the amount at 12 digits", () => {
		expect(applyKey(7, "x")).toBe(7)
		expect(applyKey(999999999999, "9")).toBe(999999999999)
		expect(applyKey(999999999, "000")).toBe(999999999000)
	})
	it("offers the next notes above the bill, never the bill itself", () => {
		expect(noteAmounts(87000)).toEqual([90000, 100000])
		expect(noteAmounts(100000)).toEqual([105000, 110000, 150000])
		expect(noteAmounts(0)).toEqual([])
	})
	it("formats whole rupiah with dots", () => {
		expect(rupiah(1234567)).toBe("Rp 1.234.567")
	})
})

describe("MobilePaymentPanel", () => {
	it("keys are at least 56 px and there are twelve of them", () => {
		const w = mk()
		const keys = w.findAll(".pay-key")
		expect(keys).toHaveLength(12)
		expect(keys.every((k) => k.classes().includes("h-14"))).toBe(true)
	})
	it("a key emits the new amount", async () => {
		const w = mk({ amount: 10 })
		await w.find('[data-key="5"]').trigger("click")
		expect(w.emitted("set-amount")[0]).toEqual([105])
	})
	it("Uang pas emits pas; quick notes emit their amount", async () => {
		const w = mk()
		await t(w, "pay-pas").trigger("click")
		expect(w.emitted("pas")).toHaveLength(1)
		await w.findAll('[data-test="pay-note"]')[0].trigger("click")
		expect(w.emitted("set-amount")[0]).toEqual([90000])
	})
	it("change is success coloured, a shortfall uses the accent", () => {
		const ok = mk({ amount: 100000, remaining: 0, change: 13000 })
		expect(t(ok, "pay-status").text()).toBe("Kembalian Rp 13.000")
		expect(t(ok, "pay-status").classes()).toContain("text-[#2F6B4F]")
		const short = mk({ amount: 5000, remaining: 82000 })
		expect(t(short, "pay-status").text()).toBe("Kurang Rp 82.000")
		expect(t(short, "pay-status").classes()).toContain("text-[#DC4C31]")
	})
	it("overpay on a method that may not give change says so instead of Kembalian", () => {
		const w = mk({ amount: 100000, remaining: 0, change: 13000, overpayAllowed: false })
		expect(t(w, "pay-status").text()).toContain("Kelebihan")
		expect(t(w, "pay-status").attributes("data-tone")).toBe("due")
	})
	it("exact-only method: keypad and notes off, Uang pas still works, reason shown", async () => {
		const w = mk({ exactOnly: true })
		expect(w.findAll(".pay-key").every((k) => k.attributes("disabled") !== undefined)).toBe(true)
		expect(t(w, "pay-exact-note").exists()).toBe(true)
		expect(t(w, "pay-pas").attributes("disabled")).toBeUndefined()
		await w.find('[data-key="1"]').trigger("click")
		expect(w.emitted("set-amount")).toBeUndefined()
	})
	it("no method selected: keypad off with a prompt", () => {
		const w = mk({ methodName: "" })
		expect(t(w, "pay-display-label").text()).toContain("Pilih metode")
		expect(w.findAll(".pay-key").every((k) => k.attributes("disabled") !== undefined)).toBe(true)
	})
	it("Bayar: off until allowed, spinner and no emit while busy, emits once when ready", async () => {
		const off = mk({ canPay: false, hint: "Isi alamat pengiriman di bagian bawah." })
		expect(t(off, "pay-submit").attributes("disabled")).toBeDefined()
		expect(t(off, "pay-hint").text()).toContain("alamat")
		const busy = mk({ canPay: true, busy: true })
		expect(busy.find('[data-test="spinner"]').exists()).toBe(true)
		await t(busy, "pay-submit").trigger("click")
		expect(busy.emitted("pay")).toBeUndefined()
		const ok = mk({ canPay: true })
		await t(ok, "pay-submit").trigger("click")
		expect(ok.emitted("pay")).toHaveLength(1)
	})
	it("the pay bar is sticky and keeps the safe area", () => {
		const cls = t(mk(), "pay-bar").classes().join(" ")
		expect(cls).toContain("sticky")
		expect(cls).toContain("safe-area-inset-bottom")
	})
	it("credit button only when offered", async () => {
		expect(t(mk(), "pay-credit").exists()).toBe(false)
		const w = mk({ allowCredit: true })
		await t(w, "pay-credit").trigger("click")
		expect(w.emitted("credit")).toHaveLength(1)
	})
})
