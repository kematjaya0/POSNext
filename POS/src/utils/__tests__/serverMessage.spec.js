// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest"

globalThis.__ = (s) => s

import { serverMessage } from "@/utils/errorHandler"

const SENTENCE =
	"POS UTAMA RETUR tidak diizinkan untuk menjual atas nama Anda: POS ini milik cabang UTAMA, sedangkan Anda ditugaskan di cabang DKB."

describe("serverMessage", () => {
	it("takes the first server message, HTML removed", () => {
		const e = new Error("PermissionError for url: /api/method/nextend.sales_approval.pos_next_bridge.check_cart_approval")
		e.messages = [`<div>${SENTENCE}</div>`]
		expect(serverMessage(e)).toBe(SENTENCE)
	})
	it("reads _server_messages when messages is absent", () => {
		const e = new Error("x")
		e._server_messages = JSON.stringify([JSON.stringify({ message: SENTENCE })])
		expect(serverMessage(e)).toBe(SENTENCE)
	})
	it("is empty when the error carries none, or is broken", () => {
		expect(serverMessage(new Error("boom"))).toBe("")
		expect(serverMessage(null)).toBe("")
		expect(serverMessage({ _server_messages: "{not json" })).toBe("")
	})
})

describe("cart pre-check error (useSalesApprovalPreview)", () => {
	async function run(error) {
		vi.resetModules()
		vi.doMock("frappe-ui", () => ({ createResource: () => ({ submit: async () => { throw error } }) }))
		vi.doMock("@/utils/offline", () => ({ isOffline: () => false }))
		vi.useFakeTimers()
		const { useSalesApprovalPreview } = await import("@/composables/useSalesApprovalPreview")
		const { effectScope } = await import("vue")
		let preview
		effectScope().run(() => {
			preview = useSalesApprovalPreview({ items: [{ a: 1 }], posProfile: "P" }, (i) => i)
		})
		await vi.advanceTimersByTimeAsync(600)
		vi.useRealTimers()
		return preview.value
	}
	it("shows the server sentence instead of the ExcType for url text", async () => {
		const e = new Error("PermissionError for url: /api/method/nextend.x")
		e.messages = [SENTENCE]
		expect((await run(e)).error).toBe(SENTENCE)
	})
	it("falls back to the old text when there is no server message", async () => {
		expect((await run(new Error("Network down"))).error).toBe("Network down")
	})
})
