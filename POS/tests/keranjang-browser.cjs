/* Keranjang POS dengan beberapa baris satu base di browser sungguhan; API di-mock.
 * Jalankan dari POS/: OUT=/folder/hasil node tests/keranjang-browser.cjs
 * (butuh paket `playwright-core` di NODE_PATH). */
const assert = require("node:assert/strict")
const { spawn } = require("node:child_process")
const fs = require("node:fs/promises")
const path = require("node:path")
const { chromium, selectors } = require("playwright-core")
selectors.setTestIdAttribute("data-test")

const root = path.resolve(__dirname, "..")
const origin = "http://127.0.0.1:8192"
const OUT = process.env.OUT || "/tmp/keranjang"
const BIN =
	process.env.CHROME_BIN ||
	`${process.env.HOME}/.cache/ms-playwright/chromium_headless_shell-1243/chrome-headless-shell-linux64/chrome-headless-shell`
const server = spawn(
	process.execPath,
	[path.join(root, "node_modules/vite/bin/vite.js"), "--config", "tests/keranjang.vite.config.mjs", "--port", "8192", "--strictPort"],
	{ cwd: root, stdio: "pipe" },
)
let log = ""
server.stdout.on("data", (d) => (log += d))
server.stderr.on("data", (d) => (log += d))
const delay = (ms) => new Promise((r) => setTimeout(r, ms))

async function mockApi(page) {
	await page.route("**/api/method/**", (route) =>
		route.fulfill({ contentType: "application/json", body: JSON.stringify({ message: [] }) }),
	)
}

async function open(browser, hash, viewport) {
	const page = await (await browser.newContext({ viewport })).newPage()
	const errors = []
	page.on("pageerror", (e) => errors.push(String(e)))
	await mockApi(page)
	await page.goto(`${origin}/tests/fixtures/keranjang.html${hash}`)
	await page.waitForSelector(".cart-row", { timeout: 60000 })
	return { page, errors }
}

async function main() {
	await fs.mkdir(OUT, { recursive: true })
	for (let i = 0; i < 100; i++) {
		if (log.includes("Local:")) break
		await delay(300)
	}
	const browser = await chromium.launch({ executablePath: BIN })
	const sizes = { desktop: { width: 1100, height: 760 }, mobile: { width: 390, height: 780 } }
	for (const [name, viewport] of Object.entries(sizes)) {
		const flag = name === "mobile" ? "mobile" : "desktop"
		// cart: two tinted lines of one base + a plain line
		const { page, errors } = await open(browser, `#${flag}`, viewport)
		const rows = page.locator(".cart-row")
		assert.equal(await rows.count(), 3, "tiga baris untuk satu base")
		const badges = await page.getByTestId("cart-tinting-badge").allInnerTexts()
		assert.deepEqual(badges, ["Bertinta · job J1", "Bertinta · job J2"])
		const text = await rows.allInnerTexts()
		assert.ok(text[2].indexOf("Bertinta") < 0, "baris polos tanpa label tinta")
		// no horizontal overflow
		const over = await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth + 1)
		assert.equal(over, false, "tidak ada overflow horizontal")
		await page.screenshot({ path: path.join(OUT, `keranjang-${name}.png`) })
		assert.deepEqual(errors, [])
		await page.context().close()

		// the question "same colour or another"
		const choice = await open(browser, `#${flag}-choice`, viewport)
		await choice.page.getByTestId("tint-choice").waitFor()
		const same = choice.page.getByTestId("tint-choice-same")
		const other = choice.page.getByTestId("tint-choice-new")
		assert.match(await same.innerText(), /Tambah ke baris yang sama \(warna sama\)/)
		assert.match(await other.innerText(), /Baris baru \(warna\/campuran lain\)/)
		await choice.page.screenshot({ path: path.join(OUT, `pilihan-${name}.png`) })
		await other.click()
		await choice.page.waitForFunction(() => document.querySelectorAll(".cart-row").length === 4)
		assert.deepEqual(choice.errors, [])
		await choice.page.context().close()
	}
	await browser.close()
	console.log("OK: keranjang beberapa baris", OUT)
}
main()
	.catch((e) => {
		console.error(e, log.slice(-1500))
		process.exitCode = 1
	})
	.finally(() => server.kill())
