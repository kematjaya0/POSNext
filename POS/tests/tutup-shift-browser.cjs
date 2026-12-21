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

// Tidak ada elemen yang keluar layar / terpotong, dan angka rupiah tidak pecah baris.
// Isi area yang sengaja bisa digeser ke samping (overflow-x auto/scroll) dilewati, tetapi
// areanya sendiri harus muat di layar.
async function noOverflow(page, label) {
	const r = await page.evaluate(() => {
		const W = document.documentElement.clientWidth
		const masalah = []
		const area = (el) => {
			for (let p = el.parentElement; p && p !== document.body; p = p.parentElement) {
				const o = getComputedStyle(p).overflowX
				if ((o === "auto" || o === "scroll") && p.scrollWidth > p.clientWidth + 1) return p
			}
			return null
		}
		const nama = (el) => `${el.tagName.toLowerCase()}[${el.getAttribute("data-test") || ""}]${(el.className && el.className.toString().slice(0, 40)) || ""}`
		for (const el of document.querySelectorAll("body *")) {
			const cs = getComputedStyle(el)
			if (cs.display === "none" || cs.visibility === "hidden" || el.closest("[hidden]")) continue
			const b = el.getBoundingClientRect()
			if (!b.width || !b.height) continue
			if (!area(el) && (b.right > W + 1 || b.left < -1)) masalah.push(`keluar layar: ${nama(el)} ${Math.round(b.left)}..${Math.round(b.right)} dari ${W}`)
			const ortu = el.parentElement
			if (!area(el) && ortu && ortu !== document.body && cs.position !== "absolute" && cs.position !== "fixed" && parseFloat(cs.marginRight) >= 0 && parseFloat(cs.marginLeft) >= 0 && ortu.getBoundingClientRect().width > 0) {
				const o = ortu.getBoundingClientRect()
				if (b.right > o.right + 1.5 && getComputedStyle(ortu).display !== "contents") masalah.push(`keluar dari kotaknya: ${nama(el)} ${Math.round(b.right)} > ${Math.round(o.right)}`)
			}
			if (!area(el) && el.children.length === 0 && (cs.overflowX === "hidden" || cs.textOverflow === "ellipsis") && el.scrollWidth > el.clientWidth + 1)
				masalah.push(`teks terpotong: ${nama(el)} "${(el.textContent || "").trim().slice(0, 40)}"`)
		}
		const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT)
		for (let n = walker.nextNode(); n; n = walker.nextNode()) {
			if (!n.parentElement || n.parentElement.closest("[hidden]") || getComputedStyle(n.parentElement).display === "none") continue
			for (const m of n.textContent.matchAll(/Rp[\s\u00a0]?-?[\d.]+/g)) {
				const rng = document.createRange()
				rng.setStart(n, m.index)
				rng.setEnd(n, m.index + m[0].length)
				const baris = new Set([...rng.getClientRects()].map((x) => Math.round(x.top)))
				if (baris.size > 1) masalah.push(`rupiah pecah baris: "${m[0]}"`)
			}
		}
		return { w: W, c: document.documentElement.scrollWidth, masalah }
	})
	const galat = []
	if (r.c > r.w + 1) galat.push(`${label}: halaman melebar ${JSON.stringify({ w: r.w, c: r.c })}`)
	if (r.masalah.length) galat.push(`${label}: ${r.masalah.slice(0, 8).join(" | ")}`)
	// SOFT=1: hanya catat (untuk mengukur kondisi sebelum perbaikan)
	if (process.env.SOFT) galat.forEach((g) => console.log("TERPOTONG", g))
	else assert(galat.length === 0, galat.join("\n"))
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

		for (const [name, width, height] of [["desktop", 1280, 900], ["hp360", 360, 780], ["hp", 390, 844], ["hp412", 412, 915]]) {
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
			assert(!/9\.420\.000|6\.850\.000|6\.350\.000|15\.970\.000|Selisih/.test(teks1), "angka seharusnya bocor di langkah 1: " + teks1)
			assert(await page.getByTestId("tutup-lanjut").isDisabled(), "Lanjut harus mati sebelum total diisi")
			assert((await page.getByTestId("alasan-lanjut").innerText()).length > 0, "alasan Lanjut harus tampil")
			assert(await page.getByTestId("hitung-held").isVisible(), "info nota menunggu approval harga")
			await page.getByTestId("total-tunai").fill("9400000")
			assert.equal(await page.getByTestId("total-tunai").inputValue(), "9.400.000")
			await noOverflow(page, `${name} hitung`)
			await page.screenshot({ path: `${OUT}/${name}-1-hitung.png`, fullPage: true })
			await page.getByTestId("tutup-lanjut").click()

			// Langkah 2: empat kartu, tabel per metode, blokir; tanpa kotak pembagian.
			await page.getByTestId("step-ringkasan").waitFor()
			const rp = (t) => t.replace(/\u00a0/g, " ")
			assert(rp(await page.getByTestId("kartu-omset-angka").innerText()).includes("15.970.000"), "omset")
			const subOmset = rp(await page.getByTestId("kartu-omset-sub").innerText())
			assert(subOmset.includes("PT") && subOmset.includes("11.650.000") && subOmset.includes("CV") && subOmset.includes("4.320.000"), "sub omset " + subOmset)
			assert(rp(await page.getByTestId("kartu-cash-angka").innerText()).includes("9.420.000"), "total cash akhir")
			assert(rp(await page.getByTestId("kartu-cash-sub").innerText()).includes("500.000"), "saldo awal shift")
			assert(rp(await page.getByTestId("kartu-nontunai-angka").innerText()).includes("7.050.000"), "non tunai")
			const selisih = rp(await page.getByTestId("kartu-selisih").innerText())
			assert(selisih.includes("20.000") && selisih.includes("9.400.000") && selisih.includes("9.420.000"), "selisih " + selisih)
			assert.equal(await page.locator('[data-test="step-ringkasan"] input').count(), 0, "tidak ada kotak pembagian")
			assert(!(await page.locator("body").innerText()).includes("Kembalian ke pelanggan"), "kartu kembalian dihapus")
			assert(await page.getByTestId("closing-cek-menunggu").isVisible(), "blokir transfer menunggu")
			assert(await page.getByTestId("belum-masuk").isVisible(), "tabel transaksi tertahan")
			const totalMetode = rp(await page.getByTestId("metode-total").innerText())
			assert(totalMetode.includes("15.970.000"), "total tabel = omset: " + totalMetode)
			await noOverflow(page, `${name} ringkasan`)
			await page.screenshot({ path: `${OUT}/${name}-2-ringkasan.png`, fullPage: true })

			await page.getByTestId("tutup-lanjut").click()
			await page.getByTestId("step-rekap").waitFor()
			await noOverflow(page, `${name} rekap pt`)
			await page.screenshot({ path: `${OUT}/${name}-3-rekap-pt.png`, fullPage: true })
			// collapse: tunai terbuka, transfer tertutup, bisa dibuka
			const transfer = page.getByTestId("rincian-0-Transfer BCA")
			assert(await page.getByTestId("rincian-0-Cash").evaluate((el) => el.open), "tunai terbuka awalnya")
			assert(!(await transfer.evaluate((el) => el.open)), "transfer tertutup awalnya")
			await transfer.locator("summary").click()
			assert(await transfer.evaluate((el) => el.open))
			assert((await transfer.innerText()).includes("TRX-55120"), "no. referensi transfer")
			assert((await page.getByTestId("rincian-0-Cash").innerText()).includes("Kembalian"), "kolom kembalian tunai")
			assert((await page.getByTestId("rekap-tab-0").innerText()).includes("11.650.000"), "total company di label tab")
			await noOverflow(page, `${name} rekap`)
			await page.screenshot({ path: `${OUT}/${name}-3b-rekap-pt-transfer.png`, fullPage: true })

			await page.getByTestId("rekap-tab-1").click()
			assert(await page.getByTestId("rekap-panel-1").isVisible(), "tab CV")
			assert(!(await page.getByTestId("rekap-panel-0").isVisible()), "tab PT tersembunyi")
			await noOverflow(page, `${name} rekap cv`)
			await page.screenshot({ path: `${OUT}/${name}-4-rekap-cv.png`, fullPage: true })

			// Kembali ke langkah lama lewat klik.
			await page.getByTestId("step-1").click()
			await page.getByTestId("step-ringkasan").waitFor()
			await page.getByTestId("step-2").click()
			await page.getByTestId("step-rekap").waitFor()
			await page.getByTestId("tutup-lanjut").click()

			// Langkah 4: blokir transfer + kartu + alasan tombol mati.
			await page.getByTestId("step-kirim").waitFor()
			assert(await page.getByTestId("kartu-ringkasan").isVisible(), "kartu juga di langkah kirim")
			assert(await page.getByTestId("tutup-kirim").isDisabled())
			assert((await page.getByTestId("alasan-kirim").innerText()).includes("1 transfer"), "alasan: transfer menunggu")
			await noOverflow(page, `${name} kirim`)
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
			await page.getByTestId("total-tunai").fill("9400000")
			await page.getByTestId("tutup-lanjut").click()
			await page.getByTestId("tutup-lanjut").click()
			await page.getByTestId("tutup-lanjut").click()
			await page.getByTestId("step-kirim").waitFor()
			assert((await page.getByTestId("alasan-kirim").innerText()).includes("Tunai CV"), "catatan wajib, menyebut Tunai CV (selisih laci selalu di CV)")
			assert(await page.getByTestId("alasan-hp").isVisible(), "alasan kirim HP tampil dekat tombol")
			assert(await page.getByTestId("kirim-hp").isDisabled(), "kirim HP mati tanpa catatan")
			assert((await page.getByTestId("alasan-hp").innerText()).includes("catatan"), "kirim HP menyebut alasannya")
			await page.getByTestId("catatan-selisih").fill("Pecahan 20.000 terselip")
			assert((await page.getByTestId("alasan-kirim").innerText()).includes("persetujuan"), "perlu persetujuan")
			assert(await page.getByTestId("tombol-pin").isDisabled())
			assert(await page.getByTestId("kirim-hp").isEnabled(), "kirim HP aktif setelah catatan diisi")
			assert((await page.locator("body").innerText()).includes("Saldo awal shift"), "saldo awal asli tampil di kartu cash")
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
			assert.equal(payload.tutup.total_tunai, 9400000)
			assert.equal(payload.tutup.grant_token, "tok")
			assert.equal(payload.tutup.catatan_selisih, "Pecahan 20.000 terselip!")
			const tunai = payload.companies.map((c) => c.payment_reconciliation[0].closing_amount)
			assert.deepEqual(tunai, [6850000, 2550000])
			assert.equal(payload.companies[0].rincian, undefined)

			// Hitung ulang: kembali ke langkah 1, isian kosong, riwayat disimpan.
			await page.getByTestId("buka").click()
			await page.getByTestId("total-tunai").fill("9400000")
			for (let i = 0; i < 3; i++) await page.getByTestId("tutup-lanjut").click()
			await page.getByTestId("catatan-selisih").fill("catatan lama")
			await page.getByTestId("hitung-ulang").click()
			await page.getByTestId("step-hitung").waitFor()
			assert.equal(await page.getByTestId("total-tunai").inputValue(), "")
			const riwayat = calls.find((c) => c.method === "nextend.tutup_shift.catat_hitung_ulang")
			assert(riwayat && JSON.parse(riwayat.raw).catatan === "catatan lama", "catatan lama disimpan")
			assert(errors.length === 0, errors.join("\n"))
			await page.close()
		}

		// Langkah 4 (kotak PIN, catatan, tombol bawah) di HP: tidak ada yang terpotong.
		for (const [name, width, height] of [["hp360", 360, 780], ["hp", 390, 844], ["hp412", 412, 915]]) {
			const page = await browser.newPage({ viewport: { width, height } })
			page.setDefaultTimeout(20000)
			await novel(page)
			await page.goto(`${origin}/tests/fixtures/tutup-shift.html`)
			await page.getByTestId("buka").click()
			await page.getByTestId("total-tunai").fill("9400000")
			for (let i = 0; i < 3; i++) await page.getByTestId("tutup-lanjut").click()
			await page.getByTestId("step-kirim").waitFor()
			await noOverflow(page, `${name} kirim kosong`)
			await page.getByTestId("catatan-selisih").fill("Pecahan 20.000 terselip")
			await page.getByTestId("pin").fill("1234")
			await noOverflow(page, `${name} kirim catatan+pin`)
			await page.screenshot({ path: `${OUT}/${name}-5b-kirim-pin.png`, fullPage: true })
			await page.getByTestId("tombol-pin").click()
			await page.getByTestId("sudah-disetujui").waitFor()
			await noOverflow(page, `${name} kirim siap`)
			await page.screenshot({ path: `${OUT}/${name}-5c-kirim-siap.png`, fullPage: true })
			await page.close()
		}

		// Persetujuan dari HP: menunggu, batal, dibatalkan otomatis, ditolak, disetujui lalu kirim.
		for (const [name, width, height] of [["desktop", 1280, 900], ["hp360", 360, 780], ["hp", 390, 844], ["hp412", 412, 915]]) {
			const page = await browser.newPage({ viewport: { width, height } })
			page.setDefaultTimeout(20000)
			const errors = []
			page.on("pageerror", (e) => errors.push(e.message))
			const calls = await novel(page)
			await page.goto(`${origin}/tests/fixtures/tutup-shift.html`)
			await page.getByTestId("buka").click()
			await page.getByTestId("total-tunai").fill("9400000")
			for (let i = 0; i < 3; i++) await page.getByTestId("tutup-lanjut").click()
			await page.getByTestId("catatan-selisih").fill("Pecahan 20.000 terselip")
			await page.getByTestId("kirim-hp").click()
			await page.getByTestId("hp-menunggu").waitFor()
			assert(await page.getByTestId("tutup-kirim").isDisabled(), "kirim mati selama menunggu")
			assert((await page.getByTestId("alasan-kirim").innerText()).includes("HP"), "alasan: menunggu HP")
			const ajukan = calls.find((c) => c.method === "nextend.tutup_shift.ajukan_hp")
			assert.deepEqual(JSON.parse(JSON.parse(ajukan.raw).bagian), { "MAJU JAYA PT": 6850000, "BUANA INDAH SENTOSA, CV": 2550000 })
			await noOverflow(page, `${name} menunggu`)
			await page.screenshot({ path: `${OUT}/${name}-6-hp-menunggu.png`, fullPage: true })

			// Kasir membatalkan sendiri.
			await page.getByTestId("batal-hp").click()
			await page.getByTestId("hp-dibatalkan").waitFor()
			await noOverflow(page, `${name} hp dibatalkan`)
			await page.screenshot({ path: `${OUT}/${name}-7-hp-dibatalkan.png`, fullPage: true })

			// Kepala Toko minta hitung ulang dari HP: kasir kembali ke langkah 1 dan membaca alasannya.
			await page.getByTestId("kirim-hp").click()
			await page.getByTestId("hp-menunggu").waitFor()
			calls.state.hp = { ...calls.state.hp, status: "Ditolak", alasan: "Hitung lagi laci kiri", diputuskan_oleh: "kt@example.com", diputuskan_oleh_nama: "Hendra Kepala Toko" }
			await page.getByTestId("hitung-ulang-alasan").waitFor({ timeout: 8000 })
			const alasanTeks = await page.getByTestId("hitung-ulang-alasan").innerText()
			assert(alasanTeks.includes("Hitung lagi laci kiri") && alasanTeks.includes("Hendra Kepala Toko"), "alasan hitung ulang tampil di langkah 1")
			assert(await page.getByTestId("step-hitung").isVisible(), "kasir kembali ke langkah 1")
			const riwayat = calls.find((c) => c.method === "nextend.tutup_shift.catat_hitung_ulang")
			assert(riwayat && riwayat.raw.includes("kt@example.com"), "riwayat hitung ulang mencatat peminta")
			await noOverflow(page, `${name} hp minta hitung ulang`)
			await page.screenshot({ path: `${OUT}/${name}-8-hp-hitung-ulang.png`, fullPage: true })
			// Hitung lagi sampai langkah kirim; alasan tetap terlihat sampai permohonan baru dikirim.
			await page.getByTestId("total-tunai").fill("9400000")
			for (let i = 0; i < 3; i++) await page.getByTestId("tutup-lanjut").click()
			await page.getByTestId("catatan-selisih").fill("Pecahan 20.000 terselip")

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
			await noOverflow(page, `${name} hp disetujui`)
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
			assert(teks.includes("9.400.000") && teks.includes("terselip"), "total dan catatan")
			const kartu = (await page.getByTestId("detail-kartu").innerText()).replace(/\u00a0/g, " ")
			assert(kartu.includes("15.970.000") && kartu.includes("9.420.000") && kartu.includes("500.000") && kartu.includes("7.050.000"), "kartu HP: " + kartu)
			assert(kartu.includes("9.400.000") && kartu.includes("terselip"), "selisih: dihitung, sistem, catatan kasir")
			const rincian = page.getByTestId("detail-collapse")
			assert(!(await rincian.evaluate((el) => el.open)), "rincian per metode tertutup awalnya")
			await rincian.locator("summary").click()
			assert((await rincian.innerText()).includes("Transfer BCA"), "rincian per metode terbuka")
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
