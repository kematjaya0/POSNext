// @vitest-environment jsdom
import { mount } from "@vue/test-utils"
import { describe, expect, it } from "vitest"

globalThis.__ = (s) => s

import KtPesananTab from "@/components/mobile/KtPesananTab.vue"

const mountTab = (props = {}) =>
	mount(KtPesananTab, {
		props: { modelValue: "pesanan", pesananCount: 2, soCount: 1, ...props },
		slots: { default: "<p data-test='daftar' />" },
		global: { mocks: { __: globalThis.__ } },
	})
const segment = (w, key) => w.find(`[data-test='kt-segment-${key}']`)

describe("KtPesananTab", () => {
	it("one button and two lists with their counts, the chosen one pressed", () => {
		const w = mountTab()
		expect(w.find("[data-test='kt-buat-pesanan']").text()).toBe("Buat pesanan")
		expect(segment(w, "pesanan").text()).toBe("Pesanan (2)")
		expect(segment(w, "so").text()).toBe("Sales Order (1)")
		expect(segment(w, "pesanan").attributes("aria-pressed")).toBe("true")
		expect(segment(w, "so").attributes("aria-pressed")).toBe("false")
		expect(w.find("[data-test='daftar']").exists()).toBe(true)
	})

	it("switches the list and keeps the hint in step", async () => {
		const w = mountTab()
		await segment(w, "so").trigger("click")
		expect(w.emitted("update:modelValue")[0]).toEqual(["so"])
		await w.setProps({ modelValue: "so" })
		expect(w.find("[data-test='kt-segment-hint']").text()).toContain("barang tanpa stok")
		await w.find("[data-test='kt-buat-pesanan']").trigger("click")
		expect(w.emitted("buat")).toHaveLength(1)
	})

	it("empty lists count zero", () => {
		const w = mountTab({ pesananCount: 0, soCount: 0 })
		expect(segment(w, "so").text()).toBe("Sales Order (0)")
	})
})
