// @vitest-environment jsdom
import { flushPromises, mount } from "@vue/test-utils"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

globalThis.__ = (s) => s

import MobileInstallSheet from "@/components/mobile/MobileInstallSheet.vue"

const KEY = "pwa-install-dismissed"
const ANDROID_UA =
	"Mozilla/5.0 (Linux; Android 13; Pixel 7) AppleWebKit/537.36 Chrome/120.0 Mobile Safari/537.36"
const IOS_UA =
	"Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 Version/17.0 Mobile/15E148 Safari/604.1"
const IOS_CHROME_UA =
	"Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 CriOS/120.0 Mobile/15E148 Safari/604.1"

function setEnv({ ua = ANDROID_UA, standalone = false } = {}) {
	Object.defineProperty(window.navigator, "userAgent", {
		value: ua,
		configurable: true,
	})
	window.matchMedia = vi.fn().mockReturnValue({ matches: standalone })
	Object.defineProperty(window.navigator, "standalone", {
		value: undefined,
		configurable: true,
	})
}

async function mountSheet() {
	const w = mount(MobileInstallSheet, {
		attachTo: document.body,
		global: { mocks: { __: globalThis.__ } },
	})
	await flushPromises()
	return w
}

function fireInstallPrompt() {
	const event = new Event("beforeinstallprompt")
	event.prompt = vi.fn()
	event.userChoice = Promise.resolve({ outcome: "dismissed" })
	window.dispatchEvent(event)
	return event
}

const sheet = () => document.body.querySelector("[data-test='install-sheet']")

beforeEach(() => localStorage.clear())
afterEach(() => {
	document.body.innerHTML = ""
})

describe("MobileInstallSheet", () => {
	it("shows once the browser offers installation", async () => {
		setEnv()
		const w = await mountSheet()
		expect(sheet()).toBeNull()
		fireInstallPrompt()
		await flushPromises()
		expect(sheet()).not.toBeNull()
		expect(sheet().textContent).toContain("Pasang")
		w.unmount()
	})

	it("stays hidden in standalone mode", async () => {
		setEnv({ standalone: true })
		const w = await mountSheet()
		fireInstallPrompt()
		await flushPromises()
		expect(sheet()).toBeNull()
		w.unmount()
	})

	it("stays hidden within 7 days of a snooze, shows again after", async () => {
		setEnv()
		localStorage.setItem(KEY, new Date(Date.now() - 2 * 86400000).toISOString())
		let w = await mountSheet()
		fireInstallPrompt()
		await flushPromises()
		expect(sheet()).toBeNull()
		w.unmount()

		localStorage.setItem(KEY, new Date(Date.now() - 8 * 86400000).toISOString())
		w = await mountSheet()
		fireInstallPrompt()
		await flushPromises()
		expect(sheet()).not.toBeNull()
		w.unmount()
	})

	it("'Nanti saja' hides it and remembers for 7 days", async () => {
		setEnv()
		const w = await mountSheet()
		fireInstallPrompt()
		await flushPromises()
		sheet().querySelector("[data-action='nanti']").click()
		await flushPromises()
		expect(sheet()).toBeNull()
		expect(localStorage.getItem(KEY)).toBeTruthy()
		w.unmount()
	})

	it("iOS Safari shows the Share instruction and no install button", async () => {
		setEnv({ ua: IOS_UA })
		const w = await mountSheet()
		expect(sheet()).not.toBeNull()
		expect(sheet().textContent).toContain(
			"Ketuk Bagikan lalu Tambah ke Layar Utama",
		)
		expect(sheet().querySelector("[data-action='pasang']")).toBeNull()
		w.unmount()
	})

	it("iOS: hidden when standalone, when snoozed, and not offered in iOS Chrome", async () => {
		setEnv({ ua: IOS_UA, standalone: true })
		let w = await mountSheet()
		expect(sheet()).toBeNull()
		w.unmount()

		setEnv({ ua: IOS_UA })
		localStorage.setItem(KEY, new Date().toISOString())
		w = await mountSheet()
		expect(sheet()).toBeNull()
		w.unmount()

		localStorage.clear()
		setEnv({ ua: IOS_CHROME_UA })
		w = await mountSheet()
		expect(sheet()).toBeNull()
		w.unmount()
	})

	it("open() from the menu shows it even after a snooze", async () => {
		setEnv()
		localStorage.setItem(KEY, new Date().toISOString())
		const w = await mountSheet()
		fireInstallPrompt()
		await flushPromises()
		expect(sheet()).toBeNull()
		expect(w.vm.canInstall).toBe(true)
		w.vm.open()
		await flushPromises()
		expect(sheet()).not.toBeNull()
		w.unmount()
	})
})
