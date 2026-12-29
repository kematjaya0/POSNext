/* Job tinting dan kasus audit di browser sungguhan; API di-mock, tidak menulis database.
 * Jalankan dari POS/: OUT=/folder/hasil node tests/desk-browser.cjs */
const assert = require("node:assert/strict")
const { spawn } = require("node:child_process")
const fs = require("node:fs/promises")
const path = require("node:path")
const { chromium, selectors } = require("playwright-core")
selectors.setTestIdAttribute("data-test")

const root = path.resolve(__dirname, "..")
const origin = "http://127.0.0.1:8193"
const OUT = process.env.OUT || "/tmp/desk-pos"
const BIN =
	process.env.CHROME_BIN ||
	`${process.env.HOME}/.cache/ms-playwright/chromium_headless_shell-1243/chrome-headless-shell-linux64/chrome-headless-shell`
const server = spawn(
	process.execPath,
	[path.join(root, "node_modules/vite/bin/vite.js"), "--config", "tests/tutup.vite.config.mjs", "--port", "8193", "--strictPort"],
	{ cwd: root, stdio: "pipe" },
)
let log = ""
server.stdout.on("data", (d) => (log += d))
server.stderr.on("data", (d) => (log += d))
const delay = (ms) => new Promise((r) => setTimeout(r, ms))

const job = (no, lain) => ({ name: `LOG-${no}`, no_job: no, brand: "Dulux", warna: "Biru Laut", base_mesin: "Base A 2,5 L", jumlah_kaleng: 2, waktu: "2026-12-27 14:10:00", status_cocok: "Tanpa Nota", ...lain })
const JOBS = [job("10482"), job("10475", { brand: "Nippon", warna: "Krem Gading", status_cocok: "Selisih Biaya", biaya_tinta: 18500, hpp_nota: 12000, selisih_biaya: 6500, sales_invoice: "PT-00115" }), job("10461", { warna: "Merah Bata" })]
const CALON = [
	{ sales_invoice: "PT-00118", sales_invoice_item: "a", no_job: "10428", posting_date: "2026-12-27" },
	{ sales_invoice: "CV-00083", sales_invoice_item: "b", no_job: "1048", posting_date: "2026-12-27" },
]
const kasus = (name, jenis_masalah, status, tanggal_kejadian) => ({ name, jenis_masalah, status, tanggal_kejadian })
const DATA = {
	"nextend.tinting_import.api_kt.daftar_job": { rows: JOBS, jumlah: 3, jumlah_perlu: 3 },
	"nextend.tinting_import.api_kt.calon_nota": CALON,
	"nextend.kasus_audit.kasus_saya": {
		percakapan: [{ name: "AUD-26.12-0009", jenis_masalah: "Stok selisih", tanggal_kejadian: "2026-12-26", penanya: "Auditor", pertanyaan: "Dua pail cat putih 25 kg tidak ada di rak. Apakah sempat dipindah?", dijawab: false }],
		tugas: [{ baris: "t", kasus: "AUD-26.12-0007", jenis: "Perbaikan proses", catatan: "Pasang label rak cat 25 kg.", tenggat: "2026-12-30", selesai: 0, aktif: true }],
	},
	"nextend.kasus_audit.ringkasan_cabang": [
		kasus("AUD-26.12-0009", "Stok selisih", "Diperiksa", "2026-12-26"),
		kasus("AUD-26.12-0007", "Lainnya", "Tindak Lanjut", "2026-12-22"),
		kasus("AUD-26.12-0004", "Tinta atau kanister selisih", "Selesai", "2026-12-15"),
	],
	"nextend.kasus_audit.percakapan": {
		kasus: { name: "AUD-26.12-0009", jenis_masalah: "Stok selisih", tanggal_kejadian: "2026-12-26" },
		komentar: [{ oleh: "Auditor", saya: false, waktu: "2026-12-26 15:20:00", isi: "Dua pail cat putih 25 kg tidak ada di rak. Apakah sempat dipindah ke gudang belakang?" }],
	},
}
const KOSONG = {
	"nextend.tinting_import.api_kt.daftar_job": { rows: [], jumlah: 0, jumlah_perlu: 0 },
	"nextend.kasus_audit.kasus_saya": { percakapan: [], tugas: [] },
	"nextend.kasus_audit.ringkasan_cabang": [],
}

async function mock(page, data) {
	await page.route("**/api/method/**", async (route) => {
		const method = route.request().url().split("?")[0].split("/api/method/")[1]
		if (data === "galat") return route.abort()
		await route.fulfill({ contentType: "application/json", body: JSON.stringify({ message: data[method] ?? [] }) })
	})
}

// Tidak ada gulir mendatar dan tombol setinggi 44px ke atas.
async function periksa(page, label) {
	const masalah = await page.evaluate(() => {
		const W = document.documentElement.clientWidth
		const out = []
		for (const pop of document.querySelectorAll('[data-test="job-tinting"],[data-test="kasus-audit"],[data-test="alasan-sheet"]')) {
			if (pop.scrollWidth > pop.clientWidth + 1) out.push(`gulir mendatar ${pop.scrollWidth} > ${pop.clientWidth}`)
			for (const el of pop.querySelectorAll("*")) {
				const b = el.getBoundingClientRect()
				if (!b.width || !b.height) continue
				if (b.right > W + 1 || b.left < -1) out.push(`keluar layar: ${el.tagName}.${el.className}`)
				if (el.tagName === "BUTTON" && b.height < 43.5) out.push(`tombol pendek: ${el.textContent.trim()} ${b.height}`)
			}
		}
		return out
	})
	assert(masalah.length === 0, `${label}: ${masalah.slice(0, 6).join(" | ")}`)
}

;(async () => {
	let browser
	try {
		await fs.mkdir(OUT, { recursive: true })
		const url = `${origin}/tests/fixtures/desk.html`
		for (let i = 0; i < 100; i++) {
			try {
				if ((await fetch(url)).ok) break
			} catch {}
			if (server.exitCode !== null) throw Error(log)
			await delay(200)
		}
		browser = await chromium.launch({ executablePath: BIN, args: ["--no-sandbox"] })
		const errors = []
		const buka = async (query, data, width, height) => {
			const page = await browser.newPage({ viewport: { width, height } })
			page.setDefaultTimeout(60000)
			page.on("pageerror", (e) => errors.push(e.message))
			await mock(page, data)
			await page.goto(`${url}?${query}`)
			return page
		}
		const shot = async (page, apa) => {
			await delay(600)
			await periksa(page, apa)
			await page.screenshot({ path: `${OUT}/${apa}.png` })
		}

		for (const [w, h] of [[360, 780], [390, 844]]) {
			let page = await buka("view=job", DATA, w, h)
			await page.getByTestId("job").first().waitFor()
			await shot(page, `${w}-1-job`)
			await page.getByTestId("isi-alasan").first().click()
			await page.getByTestId("alasan-ketik").click()
			await page.getByTestId("calon").first().click()
			await shot(page, `${w}-2-alasan`)
			await page.close()

			page = await buka("view=kasus", DATA, w, h)
			await page.getByTestId("kasus").first().waitFor()
			await shot(page, `${w}-3-kasus`)
			await page.getByTestId("jawab").click()
			await page.getByTestId("komentar").waitFor()
			await shot(page, `${w}-4-jawab`)
			await page.close()

			for (const view of ["job", "kasus"]) {
				page = await buka(`view=${view}`, KOSONG, w, h)
				await page.getByTestId(view === "job" ? "kosong" : "tidak-ada-tugas").waitFor()
				await shot(page, `${w}-5-kosong-${view}`)
				await page.close()
				page = await buka(`view=${view}`, "galat", w, h)
				await page.getByTestId("error").waitFor()
				await shot(page, `${w}-6-galat-${view}`)
				await page.close()
			}
		}
		const page = await buka("view=dialog", DATA, 1280, 900)
		await page.getByTestId("pertanyaan").waitFor()
		await shot(page, "1280-dialog-kasir")
		assert(errors.length === 0, errors.join("\n"))
		console.log("OK")
	} finally {
		await browser?.close()
		server.kill()
	}
})().catch((e) => {
	console.error(e.message)
	process.exitCode = 1
	server.kill()
})
