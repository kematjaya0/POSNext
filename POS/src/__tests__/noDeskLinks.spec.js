// @vitest-environment jsdom
import { readdirSync, readFileSync } from "node:fs"
import { join, relative, resolve } from "node:path"
import { describe, expect, it } from "vitest"
import { isDeskLink, tanpaTautanDesk } from "@/utils/deskLink"

const SRC = resolve(__dirname, "..")
// A string that starts a Desk / Beranda Kerja address: "/desk", '/app/...', `/beranda-kerja`
const DESK = /["'`]\/(desk|app|beranda-kerja)(\/|["'`?#])/

function berkas(dir) {
	return readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
		const path = join(dir, e.name)
		if (e.isDirectory()) return e.name === "__tests__" ? [] : berkas(path)
		return /\.(vue|js|ts)$/.test(e.name) ? [path] : []
	})
}

describe("no Desk navigation in POS", () => {
	it("has no /desk, /app or /beranda-kerja address in the source", () => {
		const temuan = berkas(SRC).flatMap((path) =>
			readFileSync(path, "utf8")
				.split("\n")
				.map((line, i) => (DESK.test(line) ? `${relative(SRC, path)}:${i + 1}` : ""))
				.filter(Boolean),
		)
		expect(temuan).toEqual([])
	})

	it("turns Desk links in guides into plain text and keeps the others", () => {
		for (const href of ["/desk", "/app/item", "/beranda-kerja", `${window.location.origin}/desk/x?a=1`]) {
			expect(isDeskLink(href), href).toBe(true)
		}
		for (const href of ["/apps", "/nextend/docs/a", "https://contoh.com/app/x", "#bagian", "/pos/"]) {
			expect(isDeskLink(href), href).toBe(false)
		}
		const html = tanpaTautanDesk('<a href="/desk/item">Item <b>A</b></a> <a href="/nextend/docs/b">B</a>')
		expect(html).toBe('Item <b>A</b> <a href="/nextend/docs/b">B</a>')
	})
})
