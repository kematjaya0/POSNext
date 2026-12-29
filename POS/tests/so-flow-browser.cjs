/* Alur Sales Order Kepala Toko di browser sungguhan; API di-mock.
 * Jalankan dari POS/: OUT=/folder/hasil node tests/so-flow-browser.cjs
 * (butuh paket `playwright-core` di NODE_PATH). */
const assert = require("node:assert/strict")
const { spawn } = require("node:child_process")
const fs = require("node:fs")
const path = require("node:path")
const { chromium, selectors } = require("playwright-core")
selectors.setTestIdAttribute("data-test")

const root = path.resolve(__dirname, "..")
const origin = "http://127.0.0.1:8194"
const OUT = process.env.OUT || "/tmp/so-flow"
const BIN =
	process.env.CHROME_BIN ||
	`${process.env.HOME}/.cache/ms-playwright/chromium_headless_shell-1243/chrome-headless-shell-linux64/chrome-headless-shell`

// Terjemahan yang sama dengan situs: pos_next + nextend
function messages() {
	const out = {}
	for (const file of ["../pos_next/translations/id.csv", "../../nextend/nextend/translations/id.csv"]) {
		for (const line of fs.readFileSync(path.join(root, file), "utf8").split("\n")) {
			const cell = line.match(/^("(?:[^"]|"")*"|[^,]*),("(?:[^"]|"")*"|[^,]*)/)
			if (!cell) continue
			const clean = (v) => (v.startsWith('"') ? v.slice(1, -1).replace(/""/g, '"') : v)
			if (cell[2]) out[clean(cell[1])] = clean(cell[2])
		}
	}
	return out
}

const METHODS = [
	{ mode_of_payment: "Tunai", type: "Cash", default: 1 },
	{ mode_of_payment: "Transfer BCA", type: "Bank" },
	{ mode_of_payment: "QRIS", type: "Bank" },
]
const PT = "PT Cipta Warna"
const CV = "CV Bumi Jaya"
const SETUP = {
	modes: ["Transfer BCA"],
	perlu_cek: ["Transfer BCA"],
	today: "2026-12-28",
	rekening_mode: {
		"Transfer BCA": {
			[PT]: { name: "PT-BCA", bank: "BCA", nomor: "1234567890", atas_nama: PT },
			[CV]: { name: "CV-BCA", bank: "BCA", nomor: "9876543210", atas_nama: CV },
		},
	},
}
// Only the CV has a transfer account: a PT only sale cannot use it
const SETUP_CV = {
	...SETUP,
	rekening_mode: { "Transfer BCA": { [CV]: SETUP.rekening_mode["Transfer BCA"][CV] } },
}
const ringkas = (kode, extra) => ({
	kode_grup: kode,
	customer: "CUST-1",
	customer_name: "Toko Sinar Abadi Jaya Makmur Sentosa",
	dibuat_oleh_nama: "Budi (Kepala Toko)",
	delivery_date: "2026-12-30",
	po_no: "PO-2026/XII/0042",
	total: 2000000,
	approval_status: null,
	alasan: null,
	boleh_batal: true,
	...extra,
})
const DRAFTS = [
	ringkas("SOG-A1B2C3"),
	ringkas("SOG-D4E5F6", {
		approval_status: "Pending",
		alasan: "Menunggu persetujuan harga dari Sales Manager. Belum bisa dibayar.",
	}),
]
const order = (name, company, abbr, total, item) => ({
	name,
	company,
	abbr,
	discount_amount: 0,
	total_taxes_and_charges: 0,
	total,
	items: [{ item_code: name, item_name: item, qty: 5, uom: "Kaleng", rate: total / 5, amount: total }],
})
const detail = (kode) => ({
	...DRAFTS.find((d) => d.kode_grup === kode),
	boleh_bayar: kode === "SOG-A1B2C3",
	orders: [
		order("SO-PT", PT, "PT", 1665000, "Cat Tembok Avian 5 kg Putih Gading Super Cerah"),
		order("SO-CV", CV, "CV", 335000, "Thinner A Special 1 Liter"),
	],
})

async function mockApi(page, state) {
	await page.route("**/api/method/**", async (route) => {
		const url = new URL(route.request().url())
		const method = url.pathname.split("/api/method/")[1]
		let body = {}
		try {
			body = route.request().postDataJSON() || {}
		} catch {}
		const args = { ...Object.fromEntries(url.searchParams), ...body }
		let message = []
		if (method.endsWith("daftar_draft")) message = DRAFTS
		else if (method.endsWith("get_draft")) message = detail(args.kode_grup)
		else if (method.endsWith("get_payment_methods")) message = METHODS
		else if (method.endsWith("get_kasir_setup")) message = state.hash === "pay-refused" ? SETUP_CV : SETUP
		else if (method.endsWith("info_faktur")) message = { pkp: true, pkp_companies: [PT], customer: { umum: false } }
		else if (method.endsWith("bayar_draft")) {
			state.sent.push(args)
			message = { docstatus: 1, kode_grup: args.kode_grup, grand_total: 2000000, dibayar: 2100000, kembalian: 100000 }
		} else if (method.endsWith("daftar_pesanan_aktif")) message = []
		await route.fulfill({ contentType: "application/json", body: JSON.stringify({ message }) })
	})
}

const delay = (ms) => new Promise((r) => setTimeout(r, ms))

async function open(browser, hash, viewport) {
	const page = await (await browser.newContext({ viewport })).newPage()
	const state = { sent: [], errors: [], hash }
	page.on("pageerror", (e) => state.errors.push(String(e)))
	await page.addInitScript((m) => (window.__messages = m), messages())
	await mockApi(page, state)
	await page.goto(`${origin}/tests/fixtures/so-flow.html#${hash}`)
	await page.waitForSelector("#app *", { timeout: 90000 })
	await delay(1500)
	return { page, state }
}

const SIZES = { hp: { width: 390, height: 780 }, desktop: { width: 1280, height: 800 } }

async function main() {
	fs.mkdirSync(OUT, { recursive: true })
	const server = spawn(
		process.execPath,
		[path.join(root, "node_modules/vite/bin/vite.js"), "--config", "tests/so-flow.vite.config.mjs"],
		{ cwd: root, stdio: "pipe" },
	)
	let log = ""
	server.stdout.on("data", (d) => (log += d))
	server.stderr.on("data", (d) => (log += d))
	let browser
	try {
		for (let i = 0; i < 200 && !log.includes("Local:"); i++) await delay(300)
		assert.ok(log.includes("Local:"), log)
		browser = await chromium.launch({ executablePath: BIN })
		for (const [size, viewport] of Object.entries(SIZES)) {
			const shot = async (page, name) => page.screenshot({ path: path.join(OUT, `${name}-${size}.png`) })
			const run = async (hash, steps) => {
				const { page, state } = await open(browser, hash, viewport)
				try {
					await steps(page, state)
				} catch (error) {
					await shot(page, `GAGAL-${hash}`)
					console.log(hash, size, String(error).split("\n")[0], state.errors.slice(0, 3))
				}
				await page.context().close()
			}
			await run("spg-items", async (page) => shot(page, "01-spg-stok-kosong"))
			await run("spg-cap", async (page) => shot(page, "02-spg-batas-qty"))
			await run("kt-save", async (page) => {
				await page.getByTestId("step-2").click()
				await shot(page, "03-kt-simpan")
			})
			await run("kt-drafts", async (page) => {
				await shot(page, "04-kt-daftar")
				await page.getByTestId("dso-row").first().click()
				await delay(300)
				await shot(page, "05-kt-detail")
			})
			const custom = async (page, amount) => {
				await page.locator("input[placeholder]:visible").filter({ hasNot: page.locator("x") }).last().fill(amount)
				await page.getByRole("button", { name: "Tambah", exact: true }).filter({ visible: true }).first().click()
				await delay(500)
			}
			const bayar = async (page, amount) => {
				if (size === "hp") {
					await page.getByRole("button", { name: /Transfer B/ }).filter({ visible: true }).first().click()
					await delay(500)
					if (amount.length) await custom(page, amount.join(""))
					await delay(500)
					const row = page.getByTestId("transfer-nota").first()
					await row.evaluate((el) => el.scrollIntoView({ block: "start" })).catch(() => {})
					return
				}
				await page.locator("[data-add='transfer']").click()
				await delay(500)
				if (amount.length) {
					const remove = page.getByTestId("pay-remove")
					if ((await remove.count()) > 1) await remove.nth(1).click()
					await page.getByTestId("pay-amount").first().fill(amount.join(""))
				}
				await delay(800)
				// The phone width scrolls: show the row and what it says
				await page.getByTestId("pay-row").first().scrollIntoViewIfNeeded().catch(() => {})
			}
			await run("pay-one", async (page) => {
				await bayar(page, ["1", "2", "0", "000"])
				await shot(page, "11-lebih-satu-nota")
			})
			await run("pay-two", async (page) => {
				await bayar(page, ["2", "0", "0", "000"])
				await shot(page, "12-lebih-pt-cv")
			})
			await run("pay-refused", async (page) => {
				await bayar(page, [])
				await shot(page, "13-cara-bayar-ditolak")
			})
			await run("error", async (page) => shot(page, "14-pesan-gagal"))
			await run("cashier", async (page, state) => {
				await shot(page, "06-kasir-belum-dibayar")
				await page.getByTestId("dso-row").nth(1).click()
				await delay(300)
				await shot(page, "07-kasir-menunggu-persetujuan")
				await page.getByTestId("dso-back").click()
				await page.getByTestId("dso-row").first().click()
				await delay(300)
				await shot(page, "08-kasir-detail")
				await page.getByTestId("dso-pay").click()
				await delay(1500)
				if (size === "hp") {
					await custom(page, "500000")
					// Choose the method, then its "Bayar Rp ..." button takes what is still owed
					await page.getByRole("button", { name: /Transfer B/ }).filter({ visible: true }).first().click()
					await page.getByRole("button", { name: /^Bayar Rp/ }).filter({ visible: true }).first().click()
					await delay(800)
					await shot(page, "09-kasir-bayar-campuran")
					await page.getByRole("button", { name: /Selesaikan|Simpan dan/ }).filter({ visible: true }).last().click()
				} else {
					await page.locator("[data-add='tunai']").click()
					await page.getByTestId("pay-amount").first().fill("500000")
					await page.locator("[data-add='transfer']").click()
					await delay(500)
					await shot(page, "09-kasir-bayar-campuran")
					await page.getByTestId("pay-complete").filter({ visible: true }).first().click()
				}
				await delay(1000)
				await shot(page, "10-kasir-sudah-dibayar")
				console.log(size, "terkirim", JSON.stringify(state.sent[0]?.payments))
			})
		}
	} finally {
		await browser?.close()
		server.kill()
	}
}

main().catch((error) => {
	console.error(error)
	process.exit(1)
})
