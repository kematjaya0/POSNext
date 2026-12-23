// @vitest-environment jsdom
import { mount } from "@vue/test-utils"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { nextTick } from "vue"

globalThis.__ = (s, args = []) => String(s).replace(/\{(\d+)\}/g, (_, i) => args[i])

vi.mock("frappe-ui", () => ({ FeatherIcon: { template: "<i />" } }))

import Toast from "@/components/common/Toast.vue"
import { toastPolicy, useToast } from "@/composables/useToast"

const setPhone = (on) => document.body.classList.toggle("pos-mobile-ui", on)

beforeEach(() => {
	vi.useFakeTimers()
	useToast().clearAllToasts()
})
afterEach(() => {
	useToast().clearAllToasts()
	setPhone(false)
	vi.useRealTimers()
})

describe("toast policy (T6.7)", () => {
	it("phone: errors and warnings persist, success and info do not", () => {
		expect(toastPolicy({ type: "error", mobile: true }).persistent).toBe(true)
		expect(toastPolicy({ type: "warning", mobile: true }).persistent).toBe(true)
		expect(toastPolicy({ type: "success", mobile: true }).persistent).toBe(false)
		expect(toastPolicy({ type: "info", mobile: true }).persistent).toBe(false)
	})
	it("desktop: nothing persists and nothing is flagged phone", () => {
		expect(toastPolicy({ type: "error", mobile: false })).toEqual({ mobile: false, persistent: false })
	})
})

describe("toast timing (T6.7)", () => {
	it("phone error stays until closed, with the server text unchanged", () => {
		setPhone(true)
		const t = useToast()
		t.showError("Stok tidak cukup: BRG-1 tersisa 2")
		vi.advanceTimersByTime(60000)
		expect(t.showToast.value).toBe(true)
		expect(t.toastNotification.value.message).toBe("Stok tidak cukup: BRG-1 tersisa 2")
		t.hideToast()
		expect(t.showToast.value).toBe(false)
	})
	it("phone success auto-hides after the usual time", () => {
		setPhone(true)
		const t = useToast()
		t.showSuccess("Pesanan tersimpan")
		expect(t.toastNotification.value.mobile).toBe(true)
		vi.advanceTimersByTime(3900)
		expect(t.showToast.value).toBe(true)
		vi.advanceTimersByTime(200)
		expect(t.showToast.value).toBe(false)
	})
	it("desktop error still auto-hides", () => {
		const t = useToast()
		t.showError("Gagal")
		expect(t.toastNotification.value.mobile).toBe(false)
		vi.advanceTimersByTime(4100)
		expect(t.showToast.value).toBe(false)
	})
	it("a success queued behind a persistent error shows after it is closed", () => {
		setPhone(true)
		const t = useToast()
		t.showError("Ditolak")
		t.showSuccess("Tersimpan")
		expect(t.toastQueue.value).toHaveLength(1)
		t.hideToast()
		vi.advanceTimersByTime(700)
		expect(t.toastNotification.value.message).toBe("Tersimpan")
	})
})

describe("Toast.vue placement (T6.7)", () => {
	it("renders the snackbar (not the desktop corner toast) on the phone and closes by button", async () => {
		setPhone(true)
		const w = mount(Toast, { attachTo: document.body, global: { mocks: { __: globalThis.__ }, stubs: { teleport: true } } })
		useToast().showError("Pesan\nbaris dua")
		await nextTick()
		const bar = document.querySelector("[data-test='snackbar']")
		expect(bar).not.toBeNull()
		expect(document.querySelector("[data-test='snackbar-message']").className).not.toContain("line-clamp-2")
		document.querySelector("[data-test='snackbar-close']").click()
		await nextTick()
		expect(useToast().showToast.value).toBe(false)
		w.unmount()
	})
	it("success is clamped to two lines; desktop has no snackbar", async () => {
		setPhone(true)
		const w = mount(Toast, { attachTo: document.body, global: { mocks: { __: globalThis.__ }, stubs: { teleport: true } } })
		useToast().showSuccess("ok")
		await nextTick()
		expect(document.querySelector("[data-test='snackbar-message']").className).toContain("line-clamp-2")
		useToast().clearAllToasts()
		setPhone(false)
		useToast().showSuccess("desktop")
		await nextTick()
		expect(document.querySelector("[data-test='snackbar']")).toBeNull()
		w.unmount()
	})
})

describe("snackbar and an open popup", () => {
	it("moves above the popup's buttons when it opens, and back when it closes", async () => {
		vi.useRealTimers()
		setPhone(true)
		const w = mount(Toast, { attachTo: document.body, global: { mocks: { __: globalThis.__ } } })
		useToast().showWarning("Item Tidak Ditemukan")
		await nextTick()
		await nextTick()
		const bottom = () => document.querySelector("[data-test='snackbar-host']").style.bottom
		const before = bottom()
		const nav = document.createElement("div")
		nav.dataset.test = "mobile-nav"
		nav.getBoundingClientRect = () => ({ top: window.innerHeight - 60 })
		const popup = document.createElement("div")
		popup.className = "dialog-content"
		popup.innerHTML = "<div>isi</div><div>tombol</div>"
		popup.lastChild.getBoundingClientRect = () => ({ top: window.innerHeight - 100 })
		document.body.append(nav, popup)
		await new Promise((r) => setTimeout(r, 320))
		expect(bottom()).toBe("108px")
		expect(bottom()).not.toBe(before)
		popup.remove()
		await new Promise((r) => setTimeout(r, 320))
		expect(bottom()).toBe("68px")
		nav.remove()
		w.unmount()
	})
})

describe("cart add/update toast (A.2)", () => {
	it("phone: no success toast for a cart change", () => {
		setPhone(true)
		const t = useToast()
		t.showCartSuccess("Cat updated")
		expect(t.toastNotification.value).toBe(null)
	})
	it("desktop: the success toast still shows", () => {
		const t = useToast()
		t.showCartSuccess("Cat updated")
		expect(t.toastNotification.value.message).toBe("Cat updated")
	})
	it("phone: a cart error (stock not enough) still shows and persists", () => {
		setPhone(true)
		const t = useToast()
		t.showError("Stok tidak cukup")
		expect(t.toastNotification.value.message).toBe("Stok tidak cukup")
		expect(t.toastNotification.value.persistent).toBe(true)
	})
})
