// @vitest-environment jsdom
import { mount } from "@vue/test-utils"
import { describe, expect, it } from "vitest"

globalThis.__ = (s, args = []) =>
	String(s).replace(/\{(\d+)\}/g, (_, i) => args[i])

import MobileShell from "@/components/mobile/MobileShell.vue"

const mountShell = (props) =>
	mount(MobileShell, {
		props,
		global: { mocks: { __: globalThis.__ } },
		slots: { default: "<p id='body'>isi</p>" },
	})
const labels = (w) => w.findAll("[data-tab]").map((b) => b.text())

describe("MobileShell", () => {
	it("spg shows exactly Jual / Pesanan Saya / Omset / Lainnya (no Riwayat)", () => {
		const w = mountShell({ role: "spg", active: "jual" })
		expect(labels(w)).toEqual(["Jual", "Pesanan Saya", "Omset", "Lainnya"])
		expect(w.find("#body").exists()).toBe(true)
	})

	it("kt shows exactly Beranda / Pesanan / Kas Kecil / Setujui / Lainnya", () => {
		const w = mountShell({ role: "kt", active: "beranda" })
		expect(labels(w)).toEqual(["Beranda", "Pesanan", "Kas Kecil", "Setujui", "Lainnya"])
	})

	it("the Kepala Toko's Pesanan tab is called Sales Order", () => {
		const w = mountShell({ role: "kt", active: "beranda", salesOrder: true })
		expect(labels(w)).toEqual(["Beranda", "Sales Order", "Kas Kecil", "Setujui", "Lainnya"])
	})

	it("marks only the active tab with aria-current=page", () => {
		const w = mountShell({ role: "spg", active: "pesanan" })
		const current = w.findAll("[aria-current='page']")
		expect(current).toHaveLength(1)
		expect(current[0].attributes("data-tab")).toBe("pesanan")
	})

	it("hides a badge of 0 and shows 3", () => {
		const w = mountShell({
			role: "spg",
			active: "jual",
			badges: { pesanan: 3, omset: 0 },
		})
		expect(w.find("[data-tab='pesanan'] [data-test='badge']").text()).toBe("3")
		expect(w.find("[data-tab='omset'] [data-test='badge']").exists()).toBe(
			false,
		)
		expect(w.find("[data-tab='jual'] [data-test='badge']").exists()).toBe(false)
	})

	it("emits navigate with the tab key", async () => {
		const w = mountShell({ role: "kt", active: "beranda" })
		await w.find("[data-tab='setujui']").trigger("click")
		expect(w.emitted("navigate")).toEqual([["setujui"]])
	})
})
