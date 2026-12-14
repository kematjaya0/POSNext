/* Real Vue components + browser layout; every API is mocked, no database writes. */
const assert = require("node:assert/strict")
const { spawn } = require("node:child_process")
const fs = require("node:fs/promises")
const path = require("node:path")
const { chromium, selectors } = require("playwright")
selectors.setTestIdAttribute("data-test")

const root = path.resolve(__dirname, "..")
const origin = "http://127.0.0.1:8083"
const server = spawn(
	process.execPath,
	[
		path.join(root, "node_modules/vite/bin/vite.js"),
		"--config",
		"tests/operations.vite.config.mjs",
	],
	{ cwd: root, stdio: "pipe" },
)
let log = ""
server.stdout.on("data", (data) => (log += data))
server.stderr.on("data", (data) => (log += data))
const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
const item = {
	name: "CAT-001",
	item_name: "Cat interior putih 5 liter",
	stock_uom: "Kaleng",
	purchase_uom: "Kaleng",
	uoms: [{ uom: "Kaleng", conversion_factor: 1, must_be_whole_number: 1 }],
}
const order = {
	name: "PO-001",
	supplier_name: "Supplier Cat Utama",
	warehouse: "WH-A",
	warehouse_name: "Gudang Toko A",
	today: "2026-12-14",
	modified: "2026-12-14 09:00:00",
	items: [
		{
			row_name: "ROW-1",
			item_code: item.name,
			item_name: item.item_name,
			uom: "Kaleng",
			available_qty: 6,
		},
	],
}
async function noOverflow(page) {
	const result = await page.locator(".ops-screen").evaluate((el) => ({
		width: el.clientWidth,
		content: el.scrollWidth,
		overflow: [
			...el.querySelectorAll(".ops-content,.ops-card,input,select,textarea"),
		]
			.filter(
				(n) =>
					n.getClientRects().length &&
					n.getBoundingClientRect().right >
						el.getBoundingClientRect().right + 1,
			)
			.map((n) => n.tagName),
	}))
	assert(result.content <= result.width + 1, JSON.stringify(result))
	assert.deepEqual(result.overflow, [])
}
;(async () => {
	let browser
	try {
		let ready = false
		for (let i = 0; i < 100; i++) {
			try {
				ready = (await fetch(origin + "/tests/fixtures/operations-mobile.html"))
					.ok
			} catch {}
			if (ready) break
			if (server.exitCode !== null) throw Error(log)
			await delay(200)
		}
		if (!ready) throw Error("Vite did not start: " + log)
		browser = await chromium.launch({
			executablePath: "/usr/bin/chromium-headless-shell",
			args: ["--no-sandbox"],
		})
		const labelDirectory = path.resolve(
			root,
			"../../nextend/nextend/public/dist/js",
		)
		const labelBundle = (await fs.readdir(labelDirectory)).find((name) =>
			/^receiving_barcode\.bundle\.[^.]+\.js$/.test(name),
		)
		assert(
			labelBundle,
			"Build nextend's receiving_barcode bundle before this test",
		)
		for (const width of [320, 360, 390]) {
			const page = await browser.newPage({
				viewport: { width, height: 800 },
				isMobile: true,
				hasTouch: true,
			})
			page.setDefaultTimeout(7000)
			page.setDefaultNavigationTimeout(30000)
			const errors = [],
				calls = []
			let generated = 0
			await page.addInitScript(() => {
				window.print = () => {}
			})
			await page.route("**/assets/nextend/test-receiving-barcode.js", (route) =>
				route.fulfill({
					path: path.join(labelDirectory, labelBundle),
					contentType: "application/javascript",
				}),
			)
			page.on("pageerror", (e) => {
				errors.push(e.message)
				console.error("Browser:", e.message)
			})
			page.on("console", (message) => {
				if (message.type() === "error")
					console.error("Console:", message.text())
			})
			await page.route("**/api/method/**", async (route) => {
				const method = route.request().url().split("?")[0].split("/").at(-1),
					raw = route.request().postData() || ""
				calls.push({ method, raw })
				let result = { rows: [], has_more: false }
				if (method.endsWith("api.search")) result = [item]
				if (method.endsWith("receiving.get_orders"))
					result = { rows: [{ ...order, item_count: 1 }], has_more: false }
				if (method.endsWith("receiving.get_order")) result = order
				if (method.endsWith("api.create_request")) result = { name: "MR-001" }
				if (method === "nextend.barcode_nota.buat")
					result = [`SJ-BC-${++generated}`]
				if (method.endsWith("receiving.submit_check"))
					result = { checks: [{ name: "CHECK-001" }, { name: "CHECK-002" }] }
				await route.fulfill({
					contentType: "application/json",
					body: JSON.stringify({ message: result }),
				})
			})
			await page.goto(origin + "/tests/fixtures/operations-mobile.html")
			assert.deepEqual(
				await page.evaluate(() => window.nativePosStyles()),
				await page.evaluate(() => window.nativePosBaseline),
				"Opening Operasional must preserve native POS font sizes, spacing and scale",
			)
			assert.equal(
				await page
					.locator(".ops-screen")
					.evaluate((element) => getComputedStyle(element).fontSize),
				"12.8px",
			)
			await page.getByTestId("new-request").click()
			await page.getByTestId("request-item-search").fill("Cat")
			await page.getByTestId("choose-request-item").click()
			await page.getByTestId("request-qty").fill("6")
			await noOverflow(page)
			if (process.env.OPERATIONS_SCREENSHOTS) {
				await fs.mkdir(process.env.OPERATIONS_SCREENSHOTS, { recursive: true })
				await page.screenshot({
					path: path.join(
						process.env.OPERATIONS_SCREENSHOTS,
						`permintaan-${width}.png`,
					),
				})
			}
			await page.getByTestId("back-pos").click()
			assert.deepEqual(
				await page.evaluate(() => window.nativePosStyles()),
				await page.evaluate(() => window.nativePosBaseline),
				"Returning to POS must retain its original typography and spacing",
			)
			assert.equal(
				await page.getByTestId("cart").inputValue(),
				"Cat putih · 3 kaleng",
			)
			await page
				.getByRole("button", { name: "Operasional", exact: true })
				.click()
			assert.equal(await page.getByTestId("request-qty").inputValue(), "6")
			await page.getByTestId("send-request").click()
			await page.getByTestId("request-success").waitFor()
			await page.getByTestId("tab-receiving").click()
			const tabs = await page
				.getByTestId("receiving-list-tabs")
				.getByRole("button")
				.evaluateAll((buttons) =>
					buttons.map((button) => ({
						top: button.getBoundingClientRect().top,
						height: button.getBoundingClientRect().height,
						whiteSpace: getComputedStyle(button).whiteSpace,
					})),
				)
			assert.equal(
				tabs[0].top,
				tabs[1].top,
				"Receiving tabs must fit on one row",
			)
			assert(
				tabs.every((tab) => tab.height >= 44 && tab.whiteSpace === "nowrap"),
			)
			await noOverflow(page)
			await page.getByTestId("open-order").click()
			await page.getByTestId("order-items").waitFor({ state: "visible" })
			assert(await page.getByTestId("order-items").isVisible())
			assert.equal(await page.locator("details").count(), 0)
			assert(
				(await page.getByTestId("order-items").innerText()).includes(
					"6 Kaleng",
				),
			)
			await page.getByTestId("delivery-number").fill("SJ-001")
			await page.getByTestId("print-delivery-barcode").click()
			await page.waitForFunction(
				() =>
					document.querySelector('[data-test="delivery-barcode"]')?.value ===
					"SJ-BC-1",
			)
			await page
				.frameLocator("#cb-print")
				.locator("svg")
				.first()
				.waitFor({ state: "attached" })
			assert.equal(
				await page.getByTestId("delivery-barcode").inputValue(),
				"SJ-BC-1",
			)
			assert.equal(
				await page.frameLocator("#cb-print").locator("svg").count(),
				2,
			)
			await page.getByTestId("print-delivery-barcode").click()
			assert.equal(generated, 1, "Reprinting must retain the generated barcode")
			assert.equal(
				await page
					.getByTestId("verdict-match")
					.evaluate((button) => getComputedStyle(button).backgroundColor),
				"rgb(240, 253, 244)",
			)
			assert.equal(
				await page
					.getByTestId("verdict-excess")
					.evaluate((button) => getComputedStyle(button).backgroundColor),
				"rgb(254, 242, 242)",
			)
			await page.getByTestId("verdict-match").click()
			assert.equal(
				await page
					.getByTestId("verdict-match")
					.evaluate((button) => getComputedStyle(button).backgroundColor),
				"rgb(21, 128, 61)",
			)
			await page.getByTestId("delivery-files").setInputFiles({
				name: "surat-jalan.pdf",
				mimeType: "application/pdf",
				buffer: Buffer.from("test PDF only"),
			})
			await noOverflow(page)
			if (process.env.OPERATIONS_SCREENSHOTS)
				await page.screenshot({
					path: path.join(
						process.env.OPERATIONS_SCREENSHOTS,
						`cek-barang-${width}.png`,
					),
				})
			await page.getByTestId("add-delivery").click()
			await page.getByTestId("delivery-number").nth(1).fill("SJ-002")
			await page.getByTestId("print-delivery-barcode").nth(1).click()
			await page.waitForFunction(
				() =>
					document.querySelectorAll('[data-test="delivery-barcode"]')[1]
						?.value === "SJ-BC-2",
			)
			await page.getByTestId("verdict-excess").nth(1).click()
			assert.equal(
				await page
					.getByTestId("verdict-excess")
					.nth(1)
					.evaluate((button) => getComputedStyle(button).backgroundColor),
				"rgb(185, 28, 28)",
			)
			await page
				.getByTestId("delivery-files")
				.nth(1)
				.setInputFiles({
					name: "surat-jalan-2.pdf",
					mimeType: "application/pdf",
					buffer: Buffer.from("test PDF only"),
				})
			await noOverflow(page)
			await page.getByTestId("send-check").click()
			await page.getByTestId("receiving-success").waitFor()
			const upload = calls.find((c) =>
				c.method.endsWith("receiving.submit_check"),
			)
			assert(upload.raw.includes('name="photos"'))
			assert(upload.raw.includes('name="photos_1"'))
			assert(upload.raw.includes("SJ-001") && upload.raw.includes("SJ-002"))
			assert.deepEqual(errors, [])
			await page.close()
			console.log(
				`PASS ${width}px: native POS typography/scale unchanged before and after opening Operasional; 20%-compact operations only, single-row tabs, visible PO items, verdicts and printing; no database writes.`,
			)
		}
	} finally {
		await browser?.close()
		server.kill("SIGTERM")
	}
})().catch((error) => {
	console.error(error)
	process.exitCode = 1
})
