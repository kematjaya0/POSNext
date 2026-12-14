// @vitest-environment jsdom
import { flushPromises, mount } from "@vue/test-utils"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

globalThis.__ = (s) => s

const ANDROID_UA =
	"Mozilla/5.0 (Linux; Android 13; Pixel 7) AppleWebKit/537.36 Chrome/120.0 Mobile Safari/537.36"

const sheet = () => document.body.querySelector("[data-test='install-sheet']")

// Fresh module state per test: the early-captured offer is module-level
async function load() {
	vi.resetModules()
	const pwa = await import("@/composables/usePWAInstall")
	const { default: Sheet } = await import("@/components/mobile/MobileInstallSheet.vue")
	return { pwa, Sheet }
}

function mountSheet(Sheet) {
	return mount(Sheet, { attachTo: document.body, global: { mocks: { __: globalThis.__ } } })
}

beforeEach(() => {
	localStorage.clear()
	Object.defineProperty(window.navigator, "userAgent", { value: ANDROID_UA, configurable: true })
	window.matchMedia = vi.fn().mockReturnValue({ matches: false })
})
afterEach(() => {
	document.body.innerHTML = ""
})

describe("MobileInstallSheet - Chrome offer before the POS has loaded", () => {
	it("keeps the offer fired before mount and shows the sheet with the Pasang button", async () => {
		const { pwa, Sheet } = await load()
		pwa.captureInstallPromptEarly()
		const event = new Event("beforeinstallprompt", { cancelable: true })
		event.prompt = vi.fn()
		event.userChoice = Promise.resolve({ outcome: "accepted" })
		window.dispatchEvent(event)

		mountSheet(Sheet)
		await flushPromises()
		expect(sheet()).not.toBeNull()
		const pasang = sheet().querySelector("[data-action='pasang']")
		expect(pasang).not.toBeNull()
		pasang.click()
		await flushPromises()
		expect(event.prompt).toHaveBeenCalled()
	})

	it("without an offer, opening from the menu shows the manual Chrome steps and no Pasang button", async () => {
		const { Sheet } = await load()
		const w = mountSheet(Sheet)
		await flushPromises()
		expect(sheet()).toBeNull()
		expect(w.vm.canInstall).toBe(true)

		w.vm.open()
		await flushPromises()
		expect(sheet().textContent).toContain("titik tiga")
		expect(sheet().querySelector("[data-action='pasang']")).toBeNull()
	})
})
