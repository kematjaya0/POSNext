/* Ganti pembayaran (transfer ditolak treasury) di browser sungguhan; API di-mock.
 * Jalankan dari POS/: OUT=/folder/hasil node tests/ganti-bayar-browser.cjs */
const assert = require("node:assert/strict")
const { spawn } = require("node:child_process")
const fs = require("node:fs/promises")
const path = require("node:path")
const { chromium, selectors } = require("playwright-core")
selectors.setTestIdAttribute("data-test")

const root = path.resolve(__dirname, "..")
const url = "http://127.0.0.1:8193/tests/fixtures/ganti.html"
const OUT = process.env.OUT || "/tmp/ganti-bayar"
const BIN =
	process.env.CHROME_BIN ||
	`${process.env.HOME}/.cache/ms-playwright/chromium_headless_shell-1243/chrome-headless-shell-linux64/chrome-headless-shell`
const server = spawn(
	process.execPath,
	[path.join(root, "node_modules/vite/bin/vite.js"), "--config", "tests/tutup.vite.config.mjs", "--port", "8193", "--strictPort"],
	{ cwd: root, stdio: "ignore" },
)
const rek = (nomor, nama) => ({ name: nama, bank: "BCA", nomor, atas_nama: nama })
const JAWAB = {
	"pos_next.api.pos_profile.get_payment_methods": [{ mode_of_payment: "Cash", type: "Cash", default: 1 }, { mode_of_payment: "Transfer" }, { mode_of_payment: "QRIS" }],
	"nextend.treasury.transfer.get_kasir_setup": {
		modes: ["Transfer"], rute_modes: ["QRIS", "Transfer"], perlu_cek: ["Transfer"], today: "2026-12-29",
		rute_company: { Transfer: ["MAJU JAYA, PT", "BUANA, CV"], QRIS: ["MAJU JAYA, PT", "BUANA, CV"] },
		rekening_mode: { Transfer: { "MAJU JAYA, PT": rek("0011223344", "MAJU JAYA"), "BUANA, CV": rek("9988776655", "BUANA") } },
	},
	"nextend.cek_bayar.info_ganti": {
		transfer: "TRF-1", urutan: 1, nominal: 450000, company: "MAJU JAYA, PT", mode: "Transfer", alasan: "uang belum masuk ke rekening", kurang: 450000,
		per_company: [{ company: "MAJU JAYA, PT", kurang: 300000, is_pkp: 1 }, { company: "BUANA, CV", kurang: 150000, is_pkp: 0 }],
	},
}
;(async () => {
	let browser
	try {
		await fs.mkdir(OUT, { recursive: true })
		for (let i = 0; i < 100; i++) {
			if (await fetch(url).then((r) => r.ok, () => false)) break
			await new Promise((r) => setTimeout(r, 100))
		}
		browser = await chromium.launch({ executablePath: BIN })
		for (const [nama, width, height] of [["1366", 1366, 768], ["1024", 1024, 768], ["390", 390, 844]]) {
			const page = await browser.newPage({ viewport: { width, height } })
			const galat = []
			page.on("pageerror", (e) => galat.push(e.message))
			await page.route("**/api/method/**", (route) => {
				const m = route.request().url().split("?")[0].split("/api/method/")[1]
				return route.fulfill({ contentType: "application/json", body: JSON.stringify({ message: JAWAB[m] ?? [] }) })
			})
			await page.goto(url)
			await page.getByTestId("pay-bayar").waitFor()
			await page.waitForTimeout(500)
			await page.screenshot({ path: `${OUT}/${nama}-1-kosong.png` })
			await page.locator('[data-add="transfer"]').click()
			assert.equal(await page.getByTestId("pay-jam").count(), 2)
			assert.equal(await page.getByTestId("pay-proof").count(), 2)
			await page.getByTestId("pay-amount").first().fill("350000")
			await page.waitForTimeout(200)
			await page.screenshot({ path: `${OUT}/${nama}-2-transfer.png` })
			const lebar = await page.evaluate(() => {
				const el = document.querySelector('[data-test="ganti-pembayaran"]')
				return [...el.querySelectorAll("button,input:not([type=file]),b,span")].filter((x) => {
					const r = x.getBoundingClientRect()
					return r.width && (r.right > innerWidth + 1 || r.left < -1)
				}).length
			})
			assert.equal(lebar, 0, `${nama}: isi keluar layar`)
			await page.getByTestId("pay-complete").scrollIntoViewIfNeeded()
			assert(await page.getByTestId("pay-complete").isEnabled())
			assert.deepEqual(galat, [])
			await page.close()
		}
		console.log("OK")
	} finally {
		await browser?.close()
		server.kill()
	}
})().catch((e) => {
	console.error(e)
	process.exitCode = 1
})
