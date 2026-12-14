// @vitest-environment jsdom
import { flushPromises, mount } from "@vue/test-utils"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { nextTick, reactive } from "vue"

globalThis.__ = (s) => s

const { session } = vi.hoisted(() => ({ session: {} }))
vi.mock("frappe-ui", () => ({ FeatherIcon: { template: "<i />" } }))
vi.mock("vue-router", () => ({ useRouter: () => ({ push: vi.fn() }) }))
vi.mock("@/data/session", async () => {
	const { reactive } = await import("vue")
	Object.assign(
		session,
		reactive({
			isLoggedIn: false,
			login: { loading: false, error: null, submit: vi.fn(), reset() { this.error = null } },
		}),
	)
	return { session }
})
vi.mock("../../data/session", () => ({ session }))
vi.mock("../../composables/useSessionLock", () => ({ useSessionLock: () => ({ cachePasswordHashFromLogin: vi.fn() }) }))
vi.mock("../../utils/sessionCleanup", () => ({ cleanupUserSession: vi.fn() }))
vi.mock("../../utils/csrf", () => ({ ensureCSRFToken: vi.fn() }))
vi.mock("../../utils/offline/workerClient", () => ({ offlineWorker: { setCSRFToken: vi.fn() } }))
vi.mock("@/utils/logger", () => ({ logger: { create: () => ({ info: vi.fn(), error: vi.fn() }) } }))
vi.mock("../../components/ShiftOpeningDialog.vue", () => ({ default: { template: "<i />" } }))

import Login from "../Login.vue"

const setOnline = (v) => Object.defineProperty(navigator, "onLine", { value: v, configurable: true })

async function fill(w, user = "a@b.c", pass = "secret") {
	await w.find("#login-user").setValue(user)
	await w.find("#login-pass").setValue(pass)
}

beforeEach(() => {
	session.login.loading = false
	session.login.error = null
	session.login.submit.mockClear()
	setOnline(true)
})
afterEach(() => setOnline(true))

describe("Login page", () => {
	it("submits trimmed email and password when online", async () => {
		const w = mount(Login, { attachTo: document.body, global: { mocks: { __: (s) => s } } })
		await fill(w, "  a@b.c ")
		await w.find("form").trigger("submit")
		expect(session.login.submit).toHaveBeenCalledWith({ email: "a@b.c", password: "secret" })
		w.unmount()
	})

	it("offline: shows the message and does not submit", async () => {
		setOnline(false)
		const w = mount(Login, { attachTo: document.body, global: { mocks: { __: (s) => s } } })
		await fill(w)
		await w.find("form").trigger("submit")
		await nextTick()
		expect(session.login.submit).not.toHaveBeenCalled()
		expect(w.find("[data-test='login-offline']").text()).toBe(
			"Tidak ada internet. Periksa sinyal lalu coba lagi.",
		)
		w.unmount()
	})

	it("shows the server message unchanged and focuses the password", async () => {
		const w = mount(Login, { attachTo: document.body, global: { mocks: { __: (s) => s } } })
		await nextTick()
		session.login.error = { messages: ["Invalid login credentials"] }
		await flushPromises()
		expect(w.find("[data-test='login-error']").text()).toContain("Invalid login credentials")
		expect(document.activeElement.id).toBe("login-pass")
		expect(w.find("form").classes()).toContain("login-shake")
		w.unmount()
	})

	it("busy: button disabled with spinner, fields disabled", async () => {
		const w = mount(Login, { attachTo: document.body, global: { mocks: { __: (s) => s } } })
		session.login.loading = true
		await nextTick()
		const btn = w.find("[data-test='login-submit']")
		expect(btn.attributes("disabled")).toBeDefined()
		expect(btn.find("[data-test='spinner']").exists()).toBe(true)
		expect(w.find("#login-user").attributes("disabled")).toBeDefined()
		w.unmount()
	})

	it("Enter in the user field moves focus to password without submitting", async () => {
		const w = mount(Login, { attachTo: document.body, global: { mocks: { __: (s) => s } } })
		await fill(w)
		await w.find("#login-user").trigger("keydown", { key: "Enter" })
		expect(document.activeElement.id).toBe("login-pass")
		expect(session.login.submit).not.toHaveBeenCalled()
		w.unmount()
	})

	it("has the phone-friendly input attributes and a show/hide toggle", async () => {
		const w = mount(Login, { attachTo: document.body, global: { mocks: { __: (s) => s } } })
		const u = w.find("#login-user").attributes()
		expect(u.autocomplete).toBe("username")
		expect(u.autocapitalize).toBe("none")
		expect(u.spellcheck).toBe("false")
		expect(u.autocorrect).toBe("off")
		expect(u.enterkeyhint).toBe("next")
		const p = w.find("#login-pass")
		expect(p.attributes("autocomplete")).toBe("current-password")
		expect(p.attributes("enterkeyhint")).toBe("go")
		expect(p.attributes("type")).toBe("password")
		await w.find("[data-test='toggle-password']").trigger("click")
		expect(p.attributes("type")).toBe("text")
		w.unmount()
	})
})
