/* Popup Riwayat Sales Invoice di browser sungguhan; API di-mock, tidak menulis database.
 * Jalankan dari POS/: OUT=/folder/hasil node tests/riwayat-nota-browser.cjs
 * (butuh paket `playwright` atau `playwright-core` di NODE_PATH). */
const assert = require("node:assert/strict")
const { spawn } = require("node:child_process")
const fs = require("node:fs/promises")
const path = require("node:path")
const { chromium, selectors } = require("playwright-core")
selectors.setTestIdAttribute("data-test")

const root = path.resolve(__dirname, "..")
const origin = "http://127.0.0.1:8192"
const OUT = process.env.OUT || "/tmp/riwayat-nota"
const BIN =
	process.env.CHROME_BIN ||
	`${process.env.HOME}/.cache/ms-playwright/chromium_headless_shell-1243/chrome-headless-shell-linux64/chrome-headless-shell`
const server = spawn(
	process.execPath,
	[path.join(root, "node_modules/vite/bin/vite.js"), "--config", "tests/tutup.vite.config.mjs", "--port", "8192", "--strictPort"],
	{ cwd: root, stdio: "pipe" },
)
let log = ""
server.stdout.on("data", (d) => (log += d))
server.stderr.on("data", (d) => (log += d))
const delay = (ms) => new Promise((r) => setTimeout(r, ms))

const nota = (name, total, lain = {}) => ({ name, company: name.startsWith("CV") ? "CV" : "PT", grand_total: total, docstatus: 1, status: "Paid", outstanding_amount: 0, posa_pos_opening_shift: "SHIFT-1", is_return: 0, nextend_minta_faktur: 0, ...lain })
const baris = (customer, jam, invoices) => ({ names: invoices.map((i) => i.name), invoices, customer_name: customer, posting_date: "2026-12-28", posting_time: jam, grand_total: invoices.reduce((s, i) => s + i.grand_total, 0), cara_bayar: "Cash" })
const tahan = (names, customer, total, keadaan) => ({ name: names[0], keadaan, jenis: "nota", doctype: "Sales Invoice", invoices: names.map((name) => ({ name })), customer_name: customer, grand_total: total, dibayar: total, cek: [{ transfer: `TRF-${names[0]}`, keadaan, status: keadaan === "ditolak" ? "Ditolak" : "Belum dicek", nominal: total, alasan: keadaan === "ditolak" ? "uang belum masuk ke rekening" : null, sejak: "2026-12-28 14:10:00" }] })
const DATA = {
	hitung: { ditolak: 1, menunggu: 2, cetak: 2, semua: 8 },
	tertahan: [tahan(["PT-00121", "CV-00087"], "Toko Makmur", 450000, "ditolak"), tahan(["CV-00088"], "Bu Rina", 157000, "menunggu"), tahan(["PT-00122"], "CV Karya Jaya", 1250000, "menunggu")],
	siap_cetak: [baris("Pak Andi", "13:55:00", [nota("PT-00119", 326000)]), baris("Toko Sinar", "14:02:00", [nota("PT-00120", 500000), nota("CV-00086", 190000)])],
	riwayat: [baris("Umum", "13:40:00", [nota("CV-00085", 36000)]), baris("Bu Sari", "13:21:00", [nota("PT-00118", 163000)]), baris("Pak Dedi", "13:05:00", [nota("PT-00117", 90000, { docstatus: 2 })])],
	ada_lagi: true,
}
const KOSONG = { hitung: { ditolak: 0, menunggu: 0, cetak: 0, semua: 0 }, tertahan: [], siap_cetak: [], riwayat: [], ada_lagi: false }

async function mock(page, data) {
	await page.route("**/api/method/**", async (route) => {
		const method = route.request().url().split("?")[0].split("/api/method/")[1]
		let result = []
		if (method === "nextend.riwayat_nota.daftar") result = data
		else if (method === "nextend.tax_portal.info_faktur") result = { pkp_companies: ["PT"] }
		else if (method === "nextend.batal_nota.keterangan_nota") result = { "PT-00117": { alasan: "Pelanggan membatalkan", disetujui_oleh: "Hendra", uang: "Tunai Rp 90.000 dikembalikan dari laci" } }
		else if (method.includes("unpaid_summary")) result = {}
		await route.fulfill({ contentType: "application/json", body: JSON.stringify({ message: result }) })
	})
}

// Tidak ada gulir mendatar dan semua tombol di popup setinggi 44px ke atas.
async function periksa(page, label) {
	const r = await page.evaluate(() => {
		const W = document.documentElement.clientWidth
		const pop = document.querySelector('[data-test="riwayat-nota"]')
		const masalah = []
		if (!pop) return { masalah }
		for (const el of pop.querySelectorAll("*")) {
			const b = el.getBoundingClientRect()
			if (!b.width || !b.height) continue
			if (b.right > W + 1 || b.left < -1) masalah.push(`keluar layar: ${el.tagName}.${el.className}`)
			if (el.tagName === "BUTTON" && b.height < 43.5) masalah.push(`tombol pendek: ${el.textContent.trim()} ${b.height}`)
		}
		const gulir = pop.parentElement
		if (gulir.scrollWidth > gulir.clientWidth + 1) masalah.push(`gulir mendatar ${gulir.scrollWidth} > ${gulir.clientWidth}`)
		return { masalah }
	})
	assert(r.masalah.length === 0, `${label}: ${r.masalah.slice(0, 6).join(" | ")}`)
}

;(async () => {
	let browser
	try {
		await fs.mkdir(OUT, { recursive: true })
		const url = `${origin}/tests/fixtures/riwayat.html`
		for (let i = 0; i < 100; i++) {
			try {
				if ((await fetch(url)).ok) break
			} catch {}
			if (server.exitCode !== null) throw Error(log)
			await delay(200)
		}
		browser = await chromium.launch({ executablePath: BIN, args: ["--no-sandbox"] })

		for (const [name, width, height] of [["desktop", 1280, 900], ["hp360", 360, 780], ["hp", 390, 844]]) {
			const errors = []
			const buka = async (query, data) => {
				const page = await browser.newPage({ viewport: { width, height } })
				page.setDefaultTimeout(60000)
				page.on("pageerror", (e) => errors.push(e.message))
				await mock(page, data)
				await page.goto(`${url}?${query}`)
				await page.getByTestId("riwayat-card").waitFor()
				return page
			}
			const shot = async (page, apa) => {
				await delay(600) // transisi popup
				await page.screenshot({ path: `${OUT}/${name}-${apa}.png` })
			}

			let page = await buka("ditolak=1&menunggu=2", DATA)
			await shot(page, "1-tombol")
			await page.getByTestId("riwayat-card").click()
			await page.getByTestId("baris-ditolak").waitFor()
			await periksa(page, `${name} daftar`)
			await shot(page, "2-daftar")
			await page.getByTestId("kartu-cetak").click()
			assert.equal(await page.getByTestId("baris-cetak").count(), 2)
			assert.equal(await page.getByTestId("baris-selesai").count(), 0)
			await periksa(page, `${name} filter`)
			await shot(page, "3-filter")
			await page.getByTestId("kartu-cetak").click()
			await page.getByTestId("baris-ditolak").getByTestId("batalkan").click()
			await page.getByTestId("konfirmasi-batal").waitFor()
			await periksa(page, `${name} konfirmasi`)
			await shot(page, "4-konfirmasi")
			await page.close()

			page = await buka("offline=1", DATA)
			await page.getByTestId("riwayat-card").click()
			await page.getByTestId("offline").waitFor()
			await periksa(page, `${name} offline`)
			await shot(page, "5-offline")
			await page.close()

			page = await buka("", KOSONG)
			await page.getByTestId("riwayat-card").click()
			await page.getByTestId("kosong").waitFor()
			await periksa(page, `${name} kosong`)
			await shot(page, "6-kosong")
			await page.close()
			assert(errors.length === 0, errors.join("\n"))
			console.log("OK", name)
		}
	} finally {
		await browser?.close()
		server.kill()
	}
})().catch((e) => {
	console.error(e.message)
	process.exitCode = 1
	server.kill()
})
