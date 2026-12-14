// @vitest-environment jsdom
import { mount } from "@vue/test-utils"
import { describe, expect, it } from "vitest"

globalThis.__ = (s) => s

import MobileMenuList from "@/components/mobile/MobileMenuList.vue"

const GROUPS = [
	{
		title: "Tinta",
		items: [
			{ key: "tuang", label: "Tuang tinta", icon: "droplet" },
			{ key: "unggah", label: "Unggah", icon: "upload", show: false },
		],
	},
	{
		title: "Kosong",
		items: [{ key: "x", label: "X", icon: "x", show: false }],
	},
	{
		title: "Aplikasi",
		items: [{ key: "keluar", label: "Keluar", icon: "log-out", badge: 2 }],
	},
]

describe("MobileMenuList", () => {
	it("renders groups in order and hides items without permission", () => {
		const w = mount(MobileMenuList, {
			props: { groups: GROUPS },
			global: { mocks: { __: globalThis.__ } },
		})
		expect(w.findAll("h2").map((h) => h.text())).toEqual(["Tinta", "Aplikasi"])
		expect(
			w.findAll("[data-item]").map((b) => b.attributes("data-item")),
		).toEqual(["tuang", "keluar"])
	})

	it("shows a badge only when positive", () => {
		const w = mount(MobileMenuList, {
			props: { groups: GROUPS },
			global: { mocks: { __: globalThis.__ } },
		})
		expect(w.find("[data-item='keluar'] [data-test='badge']").text()).toBe("2")
		expect(w.find("[data-item='tuang'] [data-test='badge']").exists()).toBe(
			false,
		)
	})

	it("emits select with the item key", async () => {
		const w = mount(MobileMenuList, {
			props: { groups: GROUPS },
			global: { mocks: { __: globalThis.__ } },
		})
		await w.find("[data-item='keluar']").trigger("click")
		expect(w.emitted("select")).toEqual([["keluar"]])
	})
})
