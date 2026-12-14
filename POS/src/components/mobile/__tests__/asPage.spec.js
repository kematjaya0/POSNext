// @vitest-environment jsdom
import { flushPromises, mount } from "@vue/test-utils"
import { beforeEach, describe, expect, it, vi } from "vitest"

const call = vi.fn()
vi.mock("@/utils/apiWrapper", () => ({ call: (...a) => call(...a) }))
vi.mock("frappe-ui", () => ({
	FeatherIcon: { template: "<i />" },
	Dialog: {
		template: "<div data-test='real-dialog'><slot name='body-content' /></div>",
	},
	Button: { template: "<button><slot /></button>" },
}))
globalThis.__ = (s, args = []) =>
	String(s).replace(/\{(\d+)\}/g, (_, i) => args[i])

import KasKecilDialog from "@/components/sale/KasKecilDialog.vue"
import PersetujuanDialog from "@/components/sale/PersetujuanDialog.vue"

const mocks = { __: globalThis.__ }

beforeEach(() => {
	call.mockReset()
	call.mockImplementation(async (method) => {
		if (method === "nextend.persetujuan.ringkasan")
			return { penyetuju: true, total: 0, jenis: [] }
		if (method === "nextend.kas_kecil.get_context")
			return { allowed: true, cabang: [], jenis: [] }
		return null
	})
})

describe("dialogs rendered as a page (asPage)", () => {
	it("PersetujuanDialog loads on mount and skips the Dialog frame", async () => {
		const w = mount(PersetujuanDialog, {
			props: { modelValue: true, asPage: true },
			global: { mocks },
		})
		await flushPromises()
		expect(call).toHaveBeenCalledWith("nextend.persetujuan.ringkasan")
		expect(w.find("[data-test='page-frame']").exists()).toBe(true)
		expect(w.find("[data-test='real-dialog']").exists()).toBe(false)
	})

	it("KasKecilDialog loads on mount and skips the Dialog frame", async () => {
		const w = mount(KasKecilDialog, {
			props: { modelValue: true, asPage: true },
			global: { mocks },
		})
		await flushPromises()
		expect(call).toHaveBeenCalledWith("nextend.kas_kecil.get_context")
		expect(w.find("[data-test='page-frame']").exists()).toBe(true)
		expect(w.find("[data-test='real-dialog']").exists()).toBe(false)
	})

	it("without asPage they still use the Dialog (desktop unchanged)", async () => {
		const w = mount(PersetujuanDialog, {
			props: { modelValue: false },
			global: { mocks },
		})
		await flushPromises()
		expect(w.find("[data-test='real-dialog']").exists()).toBe(true)
		expect(call).not.toHaveBeenCalled()
	})
})
