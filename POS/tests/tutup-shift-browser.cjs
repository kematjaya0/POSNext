/* Layar Tutup Shift di browser sungguhan; API di-mock, tidak menulis database.
 * Jalankan dari POS/: OUT=/folder/hasil node tests/tutup-shift-browser.cjs
 * (butuh paket `playwright` atau `playwright-core` di NODE_PATH). */
const assert = require("node:assert/strict")
const { spawn } = require("node:child_process")
const fs = require("node:fs/promises")
const path = require("node:path")
const { chromium, selectors } = require("playwright-core")
selectors.setTestIdAttribute("data-test")
const data = require("./fixtures/tutup-shift-data.cjs")

const root = path.resolve(__dirname, "..")
const origin = "http://127.0.0.1:8191"
const OUT = process.env.OUT || "/tmp/tutup-shift"
const BIN =
	process.env.CHROME_BIN ||
	`${process.env.HOME}/.cache/ms-playwright/chromium_headless_shell-1243/chrome-headless-shell-linux64/chrome-headless-shell`
const server = spawn(
	process.execPath,
	[path.join(root, "node_modules/vite/bin/vite.js"), "--config", "tests/tutup.vite.config.mjs", "--port", "8191", "--strictPort"],
	{ cwd: root, stdio: "pipe" },
)
let log = ""
server.stdout.on("data", (d) => (log += d))
server.stderr.on("data", (d) => (log += d))
const delay = (ms) => new Promise((r) => setTimeout(r, ms))

async function novel(page, { menunggu = 0, hp = { status: "" } } = {}) {
	const calls = []
	const state = { hp }
	await page.route("**/api/method/**", async (route) => {
		const method = route.request().url().split("?")[0].split("/api/method/")[1]
		const raw = route.request().postData() || ""
		calls.push({ method, raw })
		let result = {}
		if (method === "nextend.tutup_shift.get_data") result = data
		else if (method === "nextend.cek_bayar.daftar_menunggu")
			result = menunggu
				? { jumlah: menunggu, rows: [{ name: "SI-PT-08812", customer_name: "Budi Santoso", grand_total: 1200000, status: "Belum dicek" }] }
				: { jumlah: 0, rows: [] }
		else if (method.endsWith("get_shift_held_summary"))
			result = { count: 1, total: 845000, rows: [{ invoice: "SI-CV-03320", customer: "Toko Maju", grand_total: 845000, pending_role: "Kepala Toko" }] }
		else if (method === "nextend.tutup_shift.penyetuju")
			result = { penyetuju: [{ user: "kt@example.com", full_name: "Hendra Kepala Toko" }], ada_penyetuju_cabang: true, pin_length: 4 }
		else if (method === "nextend.tutup_shift.minta_setuju")
			result = JSON.parse(raw).pin === "1234"
				? { authorized: true, grant_token: "tok", approved_by: "kt@example.com", approved_by_name: "Hendra Kepala Toko", expires_in: 180 }
				: { authorized: false, message: "PIN salah." }
		else if (method === "nextend.tutup_shift.status_permohonan") result = state.hp
		else if (method === "nextend.tutup_shift.ajukan_hp") {
			const a = JSON.parse(raw)
			state.hp = { status: "Menunggu", total_tunai: a.total_tunai, bagian: JSON.parse(a.bagian), catatan_selisih: a.catatan_selisih }
			result = state.hp
		} else if (method === "nextend.tutup_shift.batalkan_permohonan") {
			state.hp = { status: "Dibatalkan", alasan: "Dibatalkan kasir." }
			result = state.hp
		} else if (method === "pos_next.api.shifts.submit_closing_shift") result = { names: [], status: "success" }
		else if (method.includes("settings") || method.includes("pos_settings")) result = { hide_expected_amount: 0 }
		await route.fulfill({ contentType: "application/json", body: JSON.stringify({ message: result }) })
	})
	calls.state = state
	return calls
}

async function noOverflow(page, label) {
	const r = await page.evaluate(() => ({ w: document.documentElement.clientWidth, c: document.documentElement.scrollWidth }))
	assert(r.c <= r.w + 1, `${label}: halaman melebar ${JSON.stringify(r)}`)
}

;(async () => {
	let browser
	try {
		await fs.mkdir(OUT, { recursive: true })
		for (let i = 0; i < 100; i++) {
			try {
				if ((await fetch(`${origin}/tests/fixtures/tutup-shift.html`)).ok) break
			} catch {}
			if (server.exitCode !== null) throw Error(log)
			await delay(200)
		}
		browser = await chromium.launch({ executablePath: BIN, args: ["--no-sandbox"] })

		for (const [name, width, height] of [["desktop", 1280, 900], ["hp", 390, 844]]) {
			const page = await browser.newPage({ viewport: { width, height } })
			page.setDefaultTimeout(20000)
			const errors = []
			page.on("pageerror", (e) => errors.push(e.message))
			const calls = await novel(page, { menunggu: 1 })
			await page.goto(`${origin}/tests/fixtures/tutup-shift.html`)
			await page.getByTestId("buka").click()
			await page.getByTestId("step-hitung").waitFor()

			// Langkah 1: hitung buta. Angka seharusnya tidak terlihat.
			const teks1 = await page.locator("body").innerText()
			assert(!teks1.includes("9.120.000") && !teks1.includes("6.350.000"), "angka seharusnya bocor di langkah 1: " + teks1)
			assert(await page.getByTestId("tutup-lanjut").isDisabled(), "Lanjut harus mati sebelum total diisi")
			assert((await page.getByTestId("alasan-lanjut").innerText()).length > 0, "alasan Lanjut harus tampil")
			assert(await page.getByTestId("hitung-held").isVisible(), "info nota menunggu approval harga")
			await page.getByTestId("total-tunai").fill("9100000")
			assert.equal(await page.getByTestId("total-tunai").inputValue(), "9.100.000")
			await page.screenshot({ path: `${OUT}/${name}-1-hitung.png`, fullPage: true })
			await page.getByTestId("tutup-lanjut").click()

			// Langkah 2: pembagian otomatis, PT dulu.
			await page.getByTestId("step-ringkasan").waitFor()
			assert.equal(await page.getByTestId("bagian-MAJU JAYA PT").inputValue(), "6.350.000")
			assert.equal(await page.getByTestId("bagian-BUANA INDAH SENTOSA, CV").inputValue(), "2.750.000")
			assert(await page.getByTestId("closing-cek-menunggu").isVisible(), "blokir transfer menunggu")
			assert((await page.getByTestId("kartu-kembalian").innerText()).includes("1.630.000"), "total kembalian")
			assert((await page.getByTestId("kartu-selisih").innerText()).includes("20.000"), "selisih tunai")
			await noOverflow(page, `${name} ringkasan`)
			await page.screenshot({ path: `${OUT}/${name}-2-ringkasan.png`, fullPage: true })

			// Bagian diubah hingga tidak cocok -> peringatan dan Kirim mati.
			await page.getByTestId("bagian-MAJU JAYA PT").fill("6.000.000")
			assert(await page.getByTestId("bagian-tidak-cocok").isVisible(), "bagian tidak cocok harus ditandai")
			await page.getByTestId("bagian-MAJU JAYA PT").fill("6.350.000")
			assert(!(await page.getByTestId("bagian-tidak-cocok").isVisible().catch(() => false)))

			await page.getByTestId("tutup-lanjut").click()
			await page.getByTestId("step-rekap").waitFor()
			await page.screenshot({ path: `${OUT}/${name}-3-rekap-pt.png`, fullPage: true })
			// collapse: tunai terbuka, transfer tertutup, bisa dibuka
			const transfer = page.getByTestId("rincian-Transfer BCA")
			assert(!(await transfer.evaluate((el) => el.open)), "transfer tertutup awalnya")
			await transfer.locator("summary").click()
			assert(await transfer.evaluate((el) => el.open))
			assert((await transfer.innerText()).includes("TRX-55120"), "no. referensi transfer")
			assert((await page.getByTestId("rincian-Cash").innerText()).includes("Kembalian"), "kolom kembalian tunai")
			await noOverflow(page, `${name} rekap`)
			await page.screenshot({ path: `${OUT}/${name}-3b-rekap-pt-transfer.png`, fullPage: true })

			await page.getByTestId("tutup-lanjut").click()
			await page.getByTestId("step-rekap").waitFor()
			assert((await page.locator("h2").first().innerText()).includes("BUANA"), "rekap CV")
			await page.screenshot({ path: `${OUT}/${name}-4-rekap-cv.png`, fullPage: true })

			// Kembali ke tab lama lewat klik; tab depan (melewati Lanjut) tidak bisa.
			await page.getByTestId("step-1").click()
			await page.getByTestId("step-ringkasan").waitFor()
			await page.getByTestId("step-3").click()
			await page.getByTestId("step-rekap").waitFor()
			await page.getByTestId("tutup-lanjut").click()

			// Langkah 5: blokir transfer + alasan tombol mati.
			await page.getByTestId("step-kirim").waitFor()
			assert(await page.getByTestId("tutup-kirim").isDisabled())
			assert((await page.getByTestId("alasan-kirim").innerText()).includes("1 transfer"), "alasan: transfer menunggu")
			await page.screenshot({ path: `${OUT}/${name}-5-kirim-blokir.png`, fullPage: true })
			assert(errors.length === 0, errors.join("\n"))
			assert(calls.some((c) => c.method === "nextend.tutup_shift.get_data"))
			await page.close()
		}

		// Alur penuh tanpa blokir: catatan wajib, PIN, kirim, payload.
		{
			const page = await browser.newPage({ viewport: { width: 1280, height: 900 } })
			page.setDefaultTimeout(20000)
			const errors = []
			page.on("pageerror", (e) => errors.push(e.message))
			const calls = await novel(page)
			await page.goto(`${origin}/tests/fixtures/tutup-shift.html`)
			await page.getByTestId("buka").click()
			await page.getByTestId("total-tunai").fill("9100000")
			await page.getByTestId("tutup-lanjut").click()
			await page.getByTestId("tutup-lanjut").click()
			await page.getByTestId("tutup-lanjut").click()
			await page.getByTestId("tutup-lanjut").click()
			await page.getByTestId("step-kirim").waitFor()
			assert((await page.getByTestId("alasan-kirim").innerText()).includes("Tunai CV"), "catatan wajib, menyebut Tunai CV")
			assert(await page.getByTestId("kirim-hp").isDisabled(), "kirim HP mati tanpa catatan")
			assert((await page.getByTestId("alasan-hp").innerText()).includes("catatan"), "kirim HP menyebut alasannya")
			await page.getByTestId("catatan-selisih").fill("Pecahan 20.000 terselip")
			assert((await page.getByTestId("alasan-kirim").innerText()).includes("persetujuan"), "perlu persetujuan")
			assert(await page.getByTestId("tombol-pin").isDisabled())
			assert(await page.getByTestId("kirim-hp").isEnabled(), "kirim HP aktif setelah catatan diisi")
			assert(!(await page.locator("body").innerText()).includes("Saldo awal"), "saldo awal tersembunyi")
			await page.getByTestId("pin").fill("0000")
			await page.getByTestId("tombol-pin").click()
			assert((await page.getByTestId("pin-galat").innerText()).includes("PIN salah"))
			await page.getByTestId("pin").fill("1234")
			await page.getByTestId("tombol-pin").click()
			await page.getByTestId("sudah-disetujui").waitFor()
			assert(await page.getByTestId("tutup-kirim").isEnabled(), "Kirim aktif setelah disetujui")
			await page.screenshot({ path: `${OUT}/desktop-5-kirim-siap.png`, fullPage: true })
			// Ubah catatan membatalkan persetujuan.
			await page.getByTestId("catatan-selisih").fill("Pecahan 20.000 terselip!")
			assert(await page.getByTestId("tutup-kirim").isDisabled(), "ubah catatan mencabut persetujuan")
			await page.getByTestId("pin").fill("1234")
			await page.getByTestId("tombol-pin").click()
			await page.getByTestId("sudah-disetujui").waitFor()
			await page.getByTestId("tutup-kirim").click()
			await page.getByTestId("closed").waitFor()
			const kirim = calls.find((c) => c.method === "pos_next.api.shifts.submit_closing_shift")
			assert(kirim, "submit terkirim")
			const payload = JSON.parse(JSON.parse(kirim.raw).closing_shift)
			assert.equal(payload.tutup.total_tunai, 9100000)
			assert.equal(payload.tutup.grant_token, "tok")
			assert.equal(payload.tutup.catatan_selisih, "Pecahan 20.000 terselip!")
			const tunai = payload.companies.map((c) => c.payment_reconciliation[0].closing_amount)
			assert.deepEqual(tunai, [6350000, 2750000])
			assert.equal(payload.companies[0].rincian, undefined)

			// Hitung ulang: kembali ke langkah 1, isian kosong, riwayat disimpan.
			await page.getByTestId("buka").click()
			await page.getByTestId("total-tunai").fill("9100000")
			for (let i = 0; i < 4; i++) await page.getByTestId("tutup-lanjut").click()
			await page.getByTestId("catatan-selisih").fill("catatan lama")
			await page.getByTestId("hitung-ulang").click()
			await page.getByTestId("step-hitung").waitFor()
			assert.equal(await page.getByTestId("total-tunai").inputValue(), "")
			const riwayat = calls.find((c) => c.method === "nextend.tutup_shift.catat_hitung_ulang")
			assert(riwayat && JSON.parse(riwayat.raw).catatan === "catatan lama", "catatan lama disimpan")
			assert(errors.length === 0, errors.join("\n"))
			await page.close()
		}

		// Persetujuan dari HP: menunggu, batal, dibatalkan otomatis, ditolak, disetujui lalu kirim.
		for (const [name, width, height] of [["desktop", 1280, 900], ["hp", 390, 844]]) {
			const page = await browser.newPage({ viewport: { width, height } })
			page.setDefaultTimeout(20000)
			const errors = []
			page.on("pageerror", (e) => errors.push(e.message))
			const calls = await novel(page)
			await page.goto(`${origin}/tests/fixtures/tutup-shift.html`)
			await page.getByTestId("buka").click()
			await page.getByTestId("total-tunai").fill("9100000")
			for (let i = 0; i < 4; i++) await page.getByTestId("tutup-lanjut").click()
			await page.getByTestId("catatan-selisih").fill("Pecahan 20.000 terselip")
			await page.getByTestId("kirim-hp").click()
			await page.getByTestId("hp-menunggu").waitFor()
			assert(await page.getByTestId("tutup-kirim").isDisabled(), "kirim mati selama menunggu")
			assert((await page.getByTestId("alasan-kirim").innerText()).includes("HP"), "alasan: menunggu HP")
			const ajukan = calls.find((c) => c.method === "nextend.tutup_shift.ajukan_hp")
			assert.deepEqual(JSON.parse(JSON.parse(ajukan.raw).bagian), { "MAJU JAYA PT": 6350000, "BUANA INDAH SENTOSA, CV": 2750000 })
			await noOverflow(page, `${name} menunggu`)
			await page.screenshot({ path: `${OUT}/${name}-6-hp-menunggu.png`, fullPage: true })

			// Kasir membatalkan sendiri.
			await page.getByTestId("batal-hp").click()
			await page.getByTestId("hp-dibatalkan").waitFor()
			await page.screenshot({ path: `${OUT}/${name}-7-hp-dibatalkan.png`, fullPage: true })

			// Ditolak penyetuju: alasan terlihat, bisa kirim lagi.
			await page.getByTestId("kirim-hp").click()
			await page.getByTestId("hp-menunggu").waitFor()
			calls.state.hp = { ...calls.state.hp, status: "Ditolak", alasan: "Hitung lagi laci kiri", diputuskan_oleh_nama: "Hendra Kepala Toko" }
			await page.getByTestId("hp-ditolak").waitFor({ timeout: 8000 })
			assert((await page.getByTestId("hp-ditolak").innerText()).includes("Hitung lagi laci kiri"))
			await page.screenshot({ path: `${OUT}/${name}-8-hp-ditolak.png`, fullPage: true })

			// Transaksi baru: dibatalkan otomatis, kasir diberi tahu.
			await page.getByTestId("kirim-hp").click()
			await page.getByTestId("hp-menunggu").waitFor()
			calls.state.hp = { ...calls.state.hp, status: "Dibatalkan", alasan: "Ada transaksi baru, hitung ulang lalu kirim lagi." }
			await page.getByTestId("hp-dibatalkan").waitFor({ timeout: 8000 })
			assert((await page.getByTestId("hp-dibatalkan").innerText()).includes("transaksi baru"))
			await page.screenshot({ path: `${OUT}/${name}-9-hp-batal-otomatis.png`, fullPage: true })

			// Disetujui: kirim memakai persetujuan HP (tanpa token PIN).
			await page.getByTestId("kirim-hp").click()
			await page.getByTestId("hp-menunggu").waitFor()
			calls.state.hp = { ...calls.state.hp, status: "Disetujui", diputuskan_oleh: "kt@example.com", diputuskan_oleh_nama: "Hendra Kepala Toko" }
			await page.getByTestId("sudah-disetujui").waitFor({ timeout: 8000 })
			assert((await page.getByTestId("sudah-disetujui").innerText()).includes("HP"))
			assert(await page.getByTestId("tutup-kirim").isEnabled())
			await page.screenshot({ path: `${OUT}/${name}-10-hp-disetujui.png`, fullPage: true })
			// Mengubah catatan membatalkan permohonan.
			await page.getByTestId("catatan-selisih").fill("Pecahan 20.000 terselip!")
			await page.getByTestId("hp-dibatalkan").waitFor()
			assert(await page.getByTestId("tutup-kirim").isDisabled())
			await page.getByTestId("kirim-hp").click()
			await page.getByTestId("hp-menunggu").waitFor()
			calls.state.hp = { ...calls.state.hp, status: "Disetujui", diputuskan_oleh: "kt@example.com", diputuskan_oleh_nama: "Hendra Kepala Toko" }
			await page.getByTestId("sudah-disetujui").waitFor({ timeout: 8000 })
			await page.getByTestId("tutup-kirim").click()
			await page.getByTestId("closed").waitFor()
			const kirim = calls.find((c) => c.method === "pos_next.api.shifts.submit_closing_shift")
			const payload = JSON.parse(JSON.parse(kirim.raw).closing_shift)
			assert.equal(payload.tutup.permohonan, true)
			assert.equal(payload.tutup.grant_token, undefined)
			assert(errors.length === 0, errors.join("\n"))
			await page.close()
		}

		// Layar persetujuan di HP penyetuju (Beranda / Kotak Persetujuan).
		{
			const page = await browser.newPage({ viewport: { width: 390, height: 844 } })
			page.setDefaultTimeout(20000)
			const errors = []
			page.on("pageerror", (e) => errors.push(e.message))
			await novel(page)
			await page.goto(`${origin}/tests/fixtures/tutup-shift.html#setujui`)
			await page.getByTestId("appr-card-POS-OPE-2026-01842").click()
			await page.getByTestId("detail-header").waitFor()
			const teks = await page.getByTestId("detail-header").locator("xpath=ancestor::*[1]").innerText()
			assert(teks.includes("Rina Puspita"), "nama kasir")
			assert(teks.includes("9.100.000") && teks.includes("terselip"), "total dan catatan")
			await noOverflow(page, "setujui")
			await page.screenshot({ path: `${OUT}/hp-11-setujui.png`, fullPage: true })
			assert(errors.length === 0, errors.join("\n"))
			await page.close()
		}
		console.log("tutup-shift-browser: OK, screenshot di", OUT)
	} finally {
		if (browser) await browser.close()
		server.kill()
	}
})().catch((e) => {
	console.error(e)
	console.error(log.slice(-1500))
	process.exitCode = 1
	server.kill()
})
