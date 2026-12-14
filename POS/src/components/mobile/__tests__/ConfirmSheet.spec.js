// @vitest-environment jsdom
import { mount } from "@vue/test-utils"
import { describe, expect, it } from "vitest"

import ConfirmSheet from "@/components/mobile/ConfirmSheet.vue"

const mountSheet = (props = {}) =>
	mount(ConfirmSheet, {
		props: {
			modelValue: true,
			title: "Batalkan pesanan SPO-1?",
			message: "Stok dilepas.",
			confirmLabel: "Ya, batalkan",
			cancelLabel: "Tidak",
			danger: true,
			...props,
		},
	})

describe("ConfirmSheet", () => {
	it("renders nothing when closed", () => {
		expect(mountSheet({ modelValue: false }).find("[data-test='confirm-sheet']").exists()).toBe(false)
	})

	it("shows title, message and both labels, danger colour on confirm", () => {
		const w = mountSheet()
		expect(w.find("[data-test='confirm-title']").text()).toBe("Batalkan pesanan SPO-1?")
		expect(w.find("[data-test='confirm-message']").text()).toBe("Stok dilepas.")
		expect(w.find("[data-test='confirm-cancel']").text()).toBe("Tidak")
		expect(w.find("[data-test='confirm-ok']").text()).toBe("Ya, batalkan")
		expect(w.find("[data-test='confirm-ok']").classes()).toContain("bg-[#B83A23]")
		expect(w.find("[data-test='confirm-sheet']").classes()).toContain("rounded-t-[22px]")
	})

	it("confirm emits confirm and closes", async () => {
		const w = mountSheet()
		await w.find("[data-test='confirm-ok']").trigger("click")
		expect(w.emitted("confirm")).toHaveLength(1)
		expect(w.emitted("update:modelValue")[0]).toEqual([false])
	})

	it("cancel and backdrop close without confirm", async () => {
		const w = mountSheet()
		await w.find("[data-test='confirm-cancel']").trigger("click")
		await w.find("[data-test='confirm-sheet-overlay']").trigger("click")
		expect(w.emitted("confirm")).toBeUndefined()
		expect(w.emitted("update:modelValue")).toHaveLength(2)
	})
})
