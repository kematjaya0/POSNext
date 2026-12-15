// @vitest-environment jsdom
import { flushPromises, mount } from "@vue/test-utils"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

const call = vi.fn()
vi.mock("@/utils/apiWrapper", () => ({ call: (...args) => call(...args) }))
const showSuccess = vi.fn()
vi.mock("@/composables/useToast", () => ({ useToast: () => ({ showSuccess }) }))
const confirmAction = vi.fn()
vi.mock("@/composables/useConfirm", () => ({
	confirmAction: (...a) => confirmAction(...a),
}))
vi.mock("frappe-ui", () => ({
	Button: { template: "<button><slot /></button>" },
}))
globalThis.__ = (s, args = []) =>
	String(s).replace(/\{(\d+)\}/g, (_, i) => args[i])

import KasKecilPage from "@/components/mobile/kaskecil/KasKecilPage.vue"

const BRANCH = "Test KK Sudirman"
const PERIODE = "PKK-1"

function cabang(overrides = {}) {
	return {
		warehouse_group: BRANCH,
		label: "Sudirman",
		ada_pengaturan: true,
		plafon: 2_000_000,
		periode: PERIODE,
		status: "Terbuka",
		saldo_awal: 1_500_000,
		total_terima: 500_000,
		total_pengeluaran: 895_000,
		saldo_seharusnya: 1_105_000,
		uang_dihitung: 0,
		mutasi_menunggu: [],
		pengajuan: null,
		sisa_jatah: 895_000,
		...overrides,
	}
}

let ctx
let daftar
beforeEach(() => {
	call.mockReset()
	showSuccess.mockReset()
	confirmAction.mockReset()
	ctx = {
		allowed: true,
		cabang: [cabang()],
		jenis: [
			{ name: "Bensin", batas: 300_000 },
			{ name: "Parkir", batas: 0 },
		],
		periode_lalu: [],
	}
	daftar = []
	call.mockImplementation(async (method) => {
		if (method.endsWith("get_context")) return ctx
		if (method.endsWith("daftar")) return { rows: daftar }
		return {}
	})
})
afterEach(() => vi.unstubAllGlobals())

async function mountPage(props = {}) {
	const w = mount(KasKecilPage, {
		props,
		attachTo: document.body,
		global: { mocks: { __: globalThis.__ } },
	})
	await flushPromises()
	return w
}
const $ = (sel) => document.body.querySelector(sel)
const sheetText = (prefix) =>
	$(`[data-test='${prefix}-sheet']`)?.textContent || ""

async function typeMoney(sel, value) {
	const input = $(sel)
	input.value = value
	input.dispatchEvent(new Event("input"))
	await flushPromises()
}

async function chooseFoto() {
	vi.stubGlobal(
		"fetch",
		vi.fn(async () => ({
			ok: true,
			json: async () => ({ message: { file_url: "/files/nota.png" } }),
		})),
	)
	const input = $("[data-test='catat-foto'] input[type='file']")
	Object.defineProperty(input, "files", {
		value: [new File(["x"], "nota.png", { type: "image/png" })],
		configurable: true,
	})
	input.dispatchEvent(new Event("change"))
	await flushPromises()
}

describe("KasKecilPage", () => {
	it("shows the expected balance, money in, money used and plafon share", async () => {
		const w = await mountPage()
		expect(w.find("[data-test='kk-saldo-angka']").text()).toBe("Rp 1.105.000")
		expect(w.find("[data-test='kk-masuk']").text()).toBe("Rp 2.000.000")
		expect(w.find("[data-test='kk-terpakai']").text()).toBe("Rp 895.000")
		expect(w.find("[data-test='kk-saldo']").text()).toContain(
			"55% dari plafon Rp 2.000.000",
		)
		expect(w.find("[data-test='kk-status']").text()).toBe("Periode berjalan")
		expect(w.find("[data-test='kk-kosong']").exists()).toBe(true)
		w.unmount()
	})

	it("saves an expense only once every field is filled", async () => {
		const w = await mountPage()
		await w.find("[data-test='kk-catat']").trigger("click")
		await flushPromises()
		const simpan = () => $("[data-test='catat-simpan']")
		expect(simpan().disabled).toBe(true)
		expect($("[data-test='catat-kurang']").textContent).toContain(
			"jenis, nominal, penerima, keterangan, foto bukti",
		)

		$("[data-jenis='Bensin']").click()
		await typeMoney("[data-test='catat-nominal']", "150000")
		expect($("[data-test='catat-nominal']").value).toBe("150.000")
		const penerima = $("#catat-penerima")
		penerima.value = "SPBU Sudirman"
		penerima.dispatchEvent(new Event("input"))
		const ket = $("#catat-keterangan")
		ket.value = "Bensin motor antar barang"
		ket.dispatchEvent(new Event("input"))
		await chooseFoto()
		expect(simpan().disabled).toBe(false)

		$("[data-test='catat-form']").dispatchEvent(new Event("submit"))
		await flushPromises()
		const [, args] = call.mock.calls.find(([m]) => m.endsWith("simpan"))
		expect(args).toMatchObject({
			warehouse_group: BRANCH,
			jenis: "Bensin",
			total: 150000,
			cara_bayar: "Tunai",
			penerima: "SPBU Sudirman",
			bukti: "/files/nota.png",
		})
		expect(showSuccess).toHaveBeenCalledWith("Pengeluaran Rp 150.000 dicatat")
		expect($("[data-test='catat-form']")).toBeNull()
		w.unmount()
	})

	it("blocks an amount over the type's limit and says the limit", async () => {
		const w = await mountPage()
		await w.find("[data-test='kk-catat']").trigger("click")
		await flushPromises()
		$("[data-jenis='Bensin']").click()
		await typeMoney("[data-test='catat-nominal']", "350000")
		expect($("[data-test='catat-batas']").textContent).toContain(
			"Bensin maksimal Rp 300.000",
		)
		expect($("[data-test='catat-simpan']").disabled).toBe(true)
		w.unmount()
	})

	it("keeps the sheet open and shows the server's reason when saving fails", async () => {
		call.mockImplementation(async (method) => {
			if (method.endsWith("get_context")) return ctx
			if (method.endsWith("daftar")) return { rows: [] }
			if (method.endsWith("simpan"))
				throw { messages: ["Periode sudah ditutup."] }
		})
		const w = await mountPage()
		await w.find("[data-test='kk-catat']").trigger("click")
		await flushPromises()
		$("[data-jenis='Parkir']").click()
		await typeMoney("[data-test='catat-nominal']", "5000")
		for (const [id, v] of [
			["#catat-penerima", "Tukang parkir"],
			["#catat-keterangan", "Parkir bank"],
		]) {
			$(id).value = v
			$(id).dispatchEvent(new Event("input"))
		}
		await chooseFoto()
		$("[data-test='catat-form']").dispatchEvent(new Event("submit"))
		await flushPromises()
		expect($("[data-test='catat-error']").textContent).toContain(
			"Periode sudah ditutup.",
		)
		expect($("[data-test='catat-form']")).not.toBeNull()
		w.unmount()
	})

	it("closes the period with the counted amount and shows the shortfall first", async () => {
		const w = await mountPage()
		await w.find("[data-test='kk-tutup']").trigger("click")
		await flushPromises()
		expect($("[data-test='tutup-kirim']").disabled).toBe(true)
		await typeMoney("[data-test='tutup-nominal']", "1100000")
		expect($("[data-test='tutup-selisih']").textContent).toContain("Kurang")
		expect($("[data-test='tutup-selisih']").textContent).toContain("Rp 5.000")
		await typeMoney("[data-test='tutup-nominal']", "1105000")
		expect($("[data-test='tutup-selisih']").textContent).toContain(
			"Pas, tidak ada selisih",
		)

		$("[data-test='tutup-form']").dispatchEvent(new Event("submit"))
		await flushPromises()
		const [, args] = call.mock.calls.find(([m]) => m.endsWith("tutup_periode"))
		expect(args).toEqual({
			warehouse_group: BRANCH,
			uang_dihitung: 1105000,
			periode: PERIODE,
		})
		expect(showSuccess).toHaveBeenCalledWith(
			"Kas ditutup dan dikirim ke accounting",
		)
		w.unmount()
	})

	it("opens an expense, then deletes it after confirmation", async () => {
		daftar = [
			{
				name: "KK-1",
				posting_date: "2026-12-14",
				jenis: "Bensin",
				total: 50000,
				cara_bayar: "Tunai",
				penerima: "SPBU",
				keterangan: "Motor",
				status_validasi: "",
				docstatus: 0,
			},
		]
		confirmAction.mockResolvedValue(true)
		const w = await mountPage()
		expect(w.findAll("[data-test='kk-baris']")).toHaveLength(1)
		await w.find("[data-test='kk-baris']").trigger("click")
		await flushPromises()
		expect(sheetText("detail")).toContain("Belum diperiksa")
		$("[data-test='detail-hapus']").click()
		await flushPromises()
		expect(call).toHaveBeenCalledWith("nextend.kas_kecil.hapus", {
			name: "KK-1",
		})
		w.unmount()
	})

	it("offers no edit on an expense already accepted", async () => {
		daftar = [
			{
				name: "KK-2",
				posting_date: "2026-12-14",
				jenis: "Parkir",
				total: 5000,
				status_validasi: "Diterima",
				docstatus: 1,
			},
		]
		const w = await mountPage()
		await w.find("[data-test='kk-baris']").trigger("click")
		await flushPromises()
		expect($("[data-test='detail-ubah']")).toBeNull()
		w.unmount()
	})

	it("lets the head accept money sent by accounting", async () => {
		ctx.cabang = [
			cabang({ mutasi_menunggu: [{ name: "MKK-9", jumlah: 500000 }] }),
		]
		const w = await mountPage()
		const kartu = w.find("[data-test='kk-menunggu']")
		expect(kartu.text()).toContain("Rp 500.000")
		await kartu.find("button").trigger("click")
		await flushPromises()
		expect(call).toHaveBeenCalledWith("nextend.kas_kecil.terima_dana", {
			name: "MKK-9",
		})
		w.unmount()
	})

	it("hides record and close when the period is waiting for accounting", async () => {
		ctx.cabang = [cabang({ status: "Diajukan", periode: PERIODE })]
		const w = await mountPage()
		expect(w.find("[data-test='kk-catat']").exists()).toBe(false)
		expect(w.find("[data-test='kk-tutup']").exists()).toBe(false)
		expect(w.find("[data-test='kk-status']").text()).toBe("Menunggu accounting")
		w.unmount()
	})

	it("says why there is nothing for a user who heads no branch", async () => {
		ctx = { allowed: false }
		const w = await mountPage()
		expect(w.find("[data-test='kaskecil-bukan']").text()).toContain(
			"bukan kepala toko",
		)
		w.unmount()
	})

	it("asks for internet when offline and calls nothing", async () => {
		const w = await mountPage({ offline: true })
		expect(w.find("[data-test='kaskecil-offline']").exists()).toBe(true)
		expect(call).not.toHaveBeenCalled()
		w.unmount()
	})
	it("lists validated periods and opens one with its expenses and next step", async () => {
		ctx.periode_lalu = [
			{
				name: "PKK-0",
				warehouse_group: BRANCH,
				status: "Divalidasi",
				tanggal_buka: "2026-11-01",
				tanggal_tutup: "2026-11-30",
				saldo_awal: 2000000,
				total_terima: 0,
				total_setor: 0,
				total_pengeluaran: 100000,
				saldo_seharusnya: 1900000,
				uang_dihitung: 1890000,
				selisih: -10000,
				penanganan_selisih: "Beban Selisih Kas",
				mutasi_tindak_lanjut: {
					name: "MKK-5",
					jenis: "Kirim ke Cabang",
					jumlah: 110000,
					status: "Menunggu",
				},
				perlu_perbaikan: [],
				ditolak: [],
			},
		]
		call.mockImplementation(async (method, params) => {
			if (method.endsWith("get_context")) return ctx
			if (method.endsWith("daftar"))
				return {
					rows:
						params.periode === "PKK-0"
							? [
									{
										name: "KK-0",
										posting_date: "2026-11-05",
										jenis: "Bensin",
										total: 100000,
										penerima: "SPBU",
										status_validasi: "Diterima",
										docstatus: 1,
									},
								]
							: [],
				}
		})
		const w = await mountPage()
		const baris = w.find("[data-test='kk-riwayat-baris']")
		expect(baris.text()).toContain("Dana menunggu diterima")
		expect(baris.text()).toContain("Rp 100.000")
		await baris.trigger("click")
		await flushPromises()
		expect(call).toHaveBeenCalledWith("nextend.kas_kecil.daftar", {
			periode: "PKK-0",
		})
		expect($("[data-test='riwayat-langkah']").textContent).toContain(
			"tambahan dana Rp 110.000",
		)
		expect($("[data-test='riwayat-ringkasan']").textContent).toContain(
			"Kurang Rp 10.000",
		)
		expect(
			document.body.querySelectorAll("[data-test='riwayat-baris']"),
		).toHaveLength(1)
		expect(sheetText("riwayat")).toContain("Diterima")
		w.unmount()
	})

	it("tells the head to hand money back when accounting asked for it", async () => {
		ctx.cabang = [
			cabang({
				setor_menunggu: [{ name: "MKK-7", jumlah: 1995000, periode: "PKK-0" }],
			}),
		]
		const w = await mountPage()
		expect(w.find("[data-test='kk-setor']").text()).toContain(
			"Serahkan Rp 1.995.000 ke accounting",
		)
		w.unmount()
	})

	it("locks record, close and ask-for-funds while money is owed to accounting", async () => {
		ctx.cabang = [
			cabang({
				setor_menunggu: [{ name: "MKK-7", jumlah: 1980000, periode: "PKK-0" }],
			}),
		]
		const w = await mountPage()
		expect(w.find("[data-test='kk-catat']").exists()).toBe(false)
		expect(w.find("[data-test='kk-tutup']").exists()).toBe(false)
		expect(w.find("[data-test='ajukan-buka']").exists()).toBe(false)
		expect(w.find("[data-test='kk-saldo-angka']").text()).toBe("Rp 0")
		expect(w.find("[data-test='kk-saldo-belum-serah']").text()).toBe(
			"Rp 1.980.000 belum diserahkan ke accounting",
		)
		expect(w.find("[data-test='kk-kunci']").text()).toContain(
			"dibuka lagi setelah accounting menerima uangnya",
		)
		w.unmount()
	})

	it("keeps accepting money from accounting while locked", async () => {
		ctx.cabang = [
			cabang({
				mutasi_menunggu: [{ name: "MKK-9", jumlah: 100000 }],
				setor_menunggu: [{ name: "MKK-7", jumlah: 1980000, periode: "PKK-0" }],
			}),
		]
		const w = await mountPage()
		expect(w.find("[data-test='kk-menunggu']").exists()).toBe(true)
		w.unmount()
	})

	it("offers only Ajukan dana once the money went back to accounting", async () => {
		ctx.cabang = [
			cabang({
				saldo_awal: 0,
				total_terima: 0,
				total_pengeluaran: 0,
				saldo_seharusnya: 0,
				sisa_jatah: 2_000_000,
				dikembalikan: true,
			}),
		]
		const w = await mountPage()
		expect(w.find("[data-test='kk-status']").text()).toBe("Dana dikembalikan")
		expect(w.find("[data-test='kk-dikembalikan-info']").text()).toBe(
			"Dana kas kecil sudah dikembalikan ke accounting. Ajukan dana bila toko butuh kas kecil lagi.",
		)
		expect(w.find("[data-test='kk-catat']").exists()).toBe(false)
		expect(w.find("[data-test='kk-tutup']").exists()).toBe(false)
		const ajukan = w.find("[data-test='ajukan-buka']")
		expect(ajukan.exists()).toBe(true)
		expect(ajukan.classes()).toContain("bg-[#DC4C31]")
		w.unmount()
	})

	it("shows the server's reason when a period's expenses fail to load", async () => {
		ctx.periode_lalu = [
			{
				name: "PKK-0",
				warehouse_group: BRANCH,
				status: "Diajukan",
				perlu_perbaikan: [],
				ditolak: [],
			},
		]
		call.mockImplementation(async (method, params) => {
			if (method.endsWith("get_context")) return ctx
			if (method.endsWith("daftar")) {
				if (params.periode === "PKK-0")
					throw { messages: ["Tidak boleh membuka periode ini."] }
				return { rows: [] }
			}
		})
		const w = await mountPage()
		await w.find("[data-test='kk-riwayat-baris']").trigger("click")
		await flushPromises()
		expect(sheetText("riwayat")).toContain("Tidak boleh membuka periode ini.")
		expect($("[data-test='riwayat-langkah']").textContent).toContain(
			"Accounting sedang memeriksa",
		)
		w.unmount()
	})
})
