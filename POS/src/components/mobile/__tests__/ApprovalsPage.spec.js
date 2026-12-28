// @vitest-environment jsdom
import { flushPromises, mount } from "@vue/test-utils"
import { beforeEach, describe, expect, it, vi } from "vitest"

const call = vi.fn()
const confirmAction = vi.fn(async () => true)
vi.mock("@/utils/apiWrapper", () => ({ call: (...a) => call(...a) }))
vi.mock("@/composables/useConfirm", () => ({ confirmAction: (...a) => confirmAction(...a) }))
vi.mock("frappe-ui", () => ({
	FeatherIcon: { template: "<i />" },
	Dialog: { template: "<div><slot name='body-content' /></div>" },
	Button: { template: "<button @click=\"$emit('click')\"><slot /></button>", emits: ["click"] },
}))
globalThis.__ = (s, args = []) => String(s).replace(/\{(\d+)\}/g, (_, i) => args[i])

import ApprovalsPage from "@/components/mobile/approvals/ApprovalsPage.vue"
import PersetujuanDialog from "@/components/sale/PersetujuanDialog.vue"

const JENIS = [
	{ key: "tuang_tinta", label: "Tuang Tinta", jumlah: 2 },
	{ key: "batal_nota", label: "Batal Nota", jumlah: 1 },
	{ key: "dana_batal", label: "Uang Transaksi Batal", jumlah: 0 },
]
const TUANG = {
	name: "TT-1", brand: "PROPAN", cabang: "Utama", status: "Baru", posting_date: "2026-12-14", posting_time: "09:15:00",
	diajukan_oleh: "Siti", tinta: [{ item_code: "A", item_name: "TINTA PROPAN BLUE", qty_kemasan: 2, uom: "Liter" }],
	foto: ["/files/a.jpg"], bisa_setujui: true, bisa_batal: true, perlu_alasan: false,
}
const BATAL = {
	name: "BN-1", creation: "2026-12-14 09:00:00", cabang: "Utama", kasir: "Dewi", alasan: "Salah input", keterangan: "Keterangan panjang",
	nota: [{ name: "N1", company: "PT", customer_name: "CV Abadi", grand_total: 87000 }],
	barang: [{ item_name: "Cat", qty: 1, uom: "Pail", stok_komputer: 4, stock_uom: "Pail" }],
	total_tunai: 87000, total_non_tunai: 0, perlu_pilihan_dana: false, foto: [],
}
const BATAL_TRF = { ...BATAL, name: "BN-2", total_non_tunai: 50000, perlu_pilihan_dana: true }
const DANA = {
	name: "T1", asal: "T1", creation: "2026-12-14 09:00:00", cabang: "Utama", kasir: "Dewi", customer_name: "Toko Sinar", total: 1500000, keterangan: "",
	uang: [{ payment_entry: "P1", company: "PT", mode_of_payment: "BCA", amount: 1500000 }],
}
const TUTUP = {
	name: "G-1", kode_grup: "G-1", customer: "C1", customer_name: "Toko Sinar", cabang: "Utama", alasan: "Barang tidak ada lagi",
	diajukan_oleh: "Dewi", diajukan_pada: "2026-12-14 10:00:00", sisa_uang_muka: 400000, perlu_pilihan_dana: true,
	orders: [{ name: "SO-1", company: "PT", grand_total: 1000000 }],
	barang: [{ item_name: "Cat", uom: "Pail", qty: 5, terkirim: 3, sisa: 2 }],
}
const DOBEL = {
	name: "TRF-1", creation: "2026-12-14 09:00:00", cabang: "Utama", kasir: "Dewi", customer_name: "Sumber", total: 250000, no_referensi: "X1",
	dokumen: ["N1"], pesan: "Sudah dipakai", catatan_kasir: "", transfer_lama: "TRF-0", status_lama: "Diterima",
}
const OPNAME = {
	name: "OPN-1", brand: "PROPAN", cabang: "Utama", posting_date: "2026-12-14", posting_time: "09:00:00", diajukan_oleh: "Siti",
	tinta: [{ item_code: "A", item_name: "TINTA PROPAN BLUE", sisa_ml: 500 }], foto: [], bisa_setujui: true,
}

const body = document.body

async function mountPage(active, items, props = {}) {
	const w = mount(ApprovalsPage, {
		props: { jenisList: JENIS, active, items, loading: false, ...props },
		global: { mocks: { __: globalThis.__ } },
		attachTo: body,
	})
	await flushPromises()
	return w
}
const t = (w, sel) => w.find(`[data-test='${sel}']`)
const openCard = async (w, id) => {
	await t(w, `appr-card-${id}`).trigger("click")
	await flushPromises()
}

beforeEach(() => {
	call.mockReset()
	call.mockResolvedValue({})
	confirmAction.mockClear()
	confirmAction.mockResolvedValue(true)
	body.innerHTML = ""
})

describe("ApprovalsPage (phone)", () => {
	it("shows chips with count badges only when there is something waiting", async () => {
		const w = await mountPage("tuang_tinta", [TUANG])
		const chips = w.findAll("[role='tab']")
		expect(chips).toHaveLength(2)
		expect(w.find("[data-test='jenis-dana_batal']").exists()).toBe(false)
		expect(chips[0].find("[data-test='chip-badge']").text()).toBe("2")
		expect(chips[1].find("[data-test='chip-badge']").text()).toBe("1")
		expect(chips[0].classes()).toContain("bg-[#DC4C31]")
		await chips[1].trigger("click")
		expect(w.emitted("update:active")[0]).toEqual(["batal_nota"])
		await t(w, "appr-refresh").trigger("click")
		expect(w.emitted("refresh")).toHaveLength(1)
	})

	it("all jenis at 0: no chips, only the empty state and refresh", async () => {
		const w = await mountPage("", [], { jenisList: JENIS.map((j) => ({ ...j, jumlah: 0 })) })
		expect(w.findAll("[role='tab']")).toHaveLength(0)
		expect(t(w, "appr-chips").exists()).toBe(false)
		expect(t(w, "appr-empty").text()).toContain("Tidak ada yang menunggu")
		expect(t(w, "appr-refresh").exists()).toBe(true)
	})

	it("card shows what is asked, subject, Rp amount, meta and no table", async () => {
		const w = await mountPage("batal_nota", [BATAL])
		const card = t(w, "appr-card-BN-1")
		expect(card.element.tagName).toBe("BUTTON")
		expect(t(w, "appr-title").text()).toBe("Batal nota")
		expect(t(w, "appr-subject").text()).toBe("CV Abadi")
		expect(t(w, "appr-amount").text()).toBe("Rp 87.000")
		expect(t(w, "appr-meta").text()).toBe("Dewi · Utama")
		expect(t(w, "appr-snippet").text()).toBe("Salah input")
		expect(w.find("table").exists()).toBe(false)
	})

	it("empty state per jenis and skeleton while loading", async () => {
		const w = await mountPage("tuang_tinta", [])
		expect(t(w, "appr-empty").text()).toContain("Tidak ada yang menunggu")
		expect(t(w, "appr-empty").text()).toContain("tuang tinta")
		await w.setProps({ loading: true })
		expect(t(w, "setujui-skeleton").exists()).toBe(true)
		expect(t(w, "appr-empty").exists()).toBe(false)
	})

	it("shows the load error text unchanged", async () => {
		const w = await mountPage("tuang_tinta", [], { error: "Gagal memuat: sesi habis" })
		expect(t(w, "kotak-error").text()).toBe("Gagal memuat: sesi habis")
	})

	it("detail sheet lists every field of the row (facts, tinta, foto, paragraph)", async () => {
		const w = await mountPage("tuang_tinta", [TUANG])
		expect(t(w, "appr-detail-sheet").exists()).toBe(false)
		await openCard(w, "TT-1")
		const sheet = t(w, "appr-detail-sheet")
		expect(sheet.exists()).toBe(true)
		expect(t(w, "detail-subject").text()).toBe("PROPAN")
		const text = sheet.text()
		for (const s of ["Cabang", "Utama", "Diajukan oleh", "Siti", "No. dokumen", "TT-1", "BLUE", "2 Liter"]) expect(text).toContain(s)
		expect(w.find("[data-test='detail-foto'] a").attributes("href")).toBe("/files/a.jpg")
	})

	it("detail sheet tuang tinta memutar video bukti", async () => {
		const w = await mountPage("tuang_tinta", [{ ...TUANG, foto: [], video: ["/private/files/a.mp4"] }])
		await openCard(w, "TT-1")
		expect(w.find("[data-test='detail-video'] video").attributes("src")).toBe("/private/files/a.mp4#t=0.1")
		expect(w.find("[data-test='detail-foto']").exists()).toBe(false)
	})

	it("batal_nota detail shows nota, barang, stock comparison and the keterangan", async () => {
		const w = await mountPage("batal_nota", [BATAL])
		await openCard(w, "BN-1")
		const text = t(w, "appr-detail-sheet").text()
		for (const s of ["Keterangan panjang", "N1", "PT · CV Abadi", "Rp 87.000", "Terjual 1 Pail", "Stok komputer 4 Pail"]) expect(text).toContain(s)
	})

	it("approve sends the same call as the desktop list and tells the parent", async () => {
		const w = await mountPage("tuang_tinta", [TUANG])
		await openCard(w, "TT-1")
		await t(w, "aksi-setujui").trigger("click")
		await flushPromises()
		expect(call).toHaveBeenCalledWith("nextend.tuang_tinta.setujui", { name: "TT-1" })
		expect(w.emitted("done")[0][0]).toMatchObject({ id: "TT-1", message: "Tuang TT-1 disetujui, stok sudah dipotong." })
		expect(t(w, "appr-card-TT-1").exists()).toBe(false)
	})

	it("reject opens a reason sheet; empty reason keeps the button disabled when required", async () => {
		const w = await mountPage("batal_nota", [BATAL])
		await openCard(w, "BN-1")
		await t(w, "aksi-tolak").trigger("click")
		await flushPromises()
		expect(t(w, "reason-title").text()).toBe("Tolak permohonan")
		expect(t(w, "reason-submit").attributes("disabled")).toBeDefined()
		await t(w, "reason-input").setValue("   ")
		expect(t(w, "reason-submit").attributes("disabled")).toBeDefined()
		await t(w, "reason-input").setValue("Barang masih ada")
		expect(t(w, "reason-submit").attributes("disabled")).toBeUndefined()
		await t(w, "reason-submit").trigger("click")
		await flushPromises()
		expect(call).toHaveBeenCalledWith("nextend.batal_nota.tolak", { name: "BN-1", alasan: "Barang masih ada" })
		expect(w.emitted("done")[0][0].message).toBe("Permohonan BN-1 ditolak.")
	})

	it("tuang tinta cancel without a required reason may be sent empty", async () => {
		const w = await mountPage("tuang_tinta", [TUANG])
		await openCard(w, "TT-1")
		expect(t(w, "aksi-tolak").text()).toBe("Batalkan")
		await t(w, "aksi-tolak").trigger("click")
		await flushPromises()
		expect(t(w, "reason-submit").attributes("disabled")).toBeUndefined()
		await t(w, "reason-submit").trigger("click")
		await flushPromises()
		expect(call).toHaveBeenCalledWith("nextend.tuang_tinta.batalkan", { name: "TT-1", alasan: "" })
	})

	it("tuang tinta cancel requires a reason when the server says so", async () => {
		const w = await mountPage("tuang_tinta", [{ ...TUANG, status: "Disetujui", bisa_setujui: false, perlu_alasan: true }])
		await openCard(w, "TT-1")
		expect(t(w, "aksi-setujui").exists()).toBe(false)
		await t(w, "aksi-tolak").trigger("click")
		await flushPromises()
		expect(t(w, "reason-submit").attributes("disabled")).toBeDefined()
		expect(t(w, "reason-submit").text()).toBe("Batalkan & kembalikan stok")
	})

	it("batal nota with transfer money: Setujui stays off until Dikembalikan/Dititip is picked, asks for confirmation", async () => {
		const w = await mountPage("batal_nota", [BATAL_TRF])
		await openCard(w, "BN-2")
		expect(t(w, "aksi-setujui").attributes("disabled")).toBeDefined()
		expect(t(w, "detail-nonaktif").text()).toBe("Pilih dulu uang transfer pelanggan dikembalikan atau dititip.")
		await t(w, "pilih-Dititip").trigger("click")
		expect(t(w, "aksi-setujui").attributes("disabled")).toBeUndefined()
		await t(w, "aksi-setujui").trigger("click")
		await flushPromises()
		expect(confirmAction).toHaveBeenCalledTimes(1)
		expect(call).toHaveBeenCalledWith("nextend.batal_nota.setujui", { name: "BN-2", perlakuan: "Dititip" })
	})

	it("batal nota approve without money sends perlakuan null; cancelled confirmation sends nothing", async () => {
		const w = await mountPage("batal_nota", [BATAL])
		await openCard(w, "BN-1")
		confirmAction.mockResolvedValueOnce(false)
		await t(w, "aksi-setujui").trigger("click")
		await flushPromises()
		expect(call).not.toHaveBeenCalled()
		await t(w, "aksi-setujui").trigger("click")
		await flushPromises()
		expect(call).toHaveBeenCalledWith("nextend.batal_nota.setujui", { name: "BN-1", perlakuan: null })
	})

	it("dana batal: only Simpan keputusan, needs a choice, same params", async () => {
		const w = await mountPage("dana_batal", [DANA])
		await openCard(w, "T1")
		expect(t(w, "aksi-tolak").exists()).toBe(false)
		expect(t(w, "aksi-setujui").text()).toBe("Simpan keputusan")
		expect(t(w, "aksi-setujui").attributes("disabled")).toBeDefined()
		await t(w, "pilih-Dikembalikan").trigger("click")
		await t(w, "aksi-setujui").trigger("click")
		await flushPromises()
		expect(call).toHaveBeenCalledWith("nextend.dana_batal.putuskan", { asal: "T1", perlakuan: "Dikembalikan" })
		expect(w.emitted("done")[0][0].message).toBe("Uang Rp 1.500.000 akan dikembalikan bagian keuangan ke pelanggan.")
	})

	it("tutup SO dengan sisa uang muka: Setujui nonaktif sampai dana dipilih, lalu memanggil setujui_tutup", async () => {
		const w = await mountPage("tutup_so", [TUTUP])
		await openCard(w, "G-1")
		expect(t(w, "aksi-setujui").attributes("disabled")).toBeDefined()
		expect(t(w, "detail-nonaktif").text()).toBe("Pilih dulu sisa uang muka dikembalikan atau dititip.")
		await t(w, "pilih-Dikembalikan").trigger("click")
		await t(w, "aksi-setujui").trigger("click")
		await flushPromises()
		expect(call).toHaveBeenCalledWith("nextend.penjualan_grup.tutup.setujui_tutup", { kode_grup: "G-1", perlakuan: "Dikembalikan" })
		expect(w.emitted("done")[0][0].message).toBe("Pesanan G-1 ditutup. Sisa uang muka sudah diatur.")
	})

	it("tutup SO tanpa sisa uang muka langsung bisa disetujui (perlakuan null)", async () => {
		const w = await mountPage("tutup_so", [{ ...TUTUP, sisa_uang_muka: 0, perlu_pilihan_dana: false }])
		await openCard(w, "G-1")
		expect(t(w, "aksi-setujui").attributes("disabled")).toBeUndefined()
		await t(w, "aksi-setujui").trigger("click")
		await flushPromises()
		expect(call).toHaveBeenCalledWith("nextend.penjualan_grup.tutup.setujui_tutup", { kode_grup: "G-1", perlakuan: null })
	})

	it("tutup SO ditolak wajib alasan dan meneruskan penolakan server apa adanya", async () => {
		const w = await mountPage("tutup_so", [TUTUP])
		await openCard(w, "G-1")
		await t(w, "aksi-tolak").trigger("click")
		await flushPromises()
		expect(t(w, "reason-submit").attributes("disabled")).toBeDefined()
		await t(w, "reason-input").setValue("Barang datang besok")
		await t(w, "reason-submit").trigger("click")
		await flushPromises()
		expect(call).toHaveBeenCalledWith("nextend.penjualan_grup.tutup.tolak_tutup", { kode_grup: "G-1", alasan: "Barang datang besok" })
		expect(w.emitted("done")[0][0].message).toBe("Pengajuan tutup pesanan G-1 ditolak, kasir sudah diberi tahu.")
	})

	it("referensi dobel: setuju and tolak (reason required) use putuskan", async () => {
		const w = await mountPage("referensi_dobel", [DOBEL])
		await openCard(w, "TRF-1")
		await t(w, "aksi-setujui").trigger("click")
		await flushPromises()
		expect(call).toHaveBeenCalledWith("nextend.referensi_dobel.putuskan", { name: "TRF-1", keputusan: "setuju", alasan: "" })
		call.mockClear()
		await w.setProps({ items: [{ ...DOBEL }] }) // a refreshed list brings the card back
		await openCard(w, "TRF-1")
		await t(w, "aksi-tolak").trigger("click")
		await t(w, "reason-input").setValue("bukan transfer ini")
		await t(w, "reason-submit").trigger("click")
		await flushPromises()
		expect(call).toHaveBeenCalledWith("nextend.referensi_dobel.putuskan", { name: "TRF-1", keputusan: "tolak", alasan: "bukan transfer ini" })
	})

	it("approval penjualan loads the price detail into the sheet and approves/rejects with the desktop params", async () => {
		call.mockImplementation(async (method) =>
			method === "nextend.sales_approval.api.get_request_detail"
				? { items: [{ name: "r1", item_name: "Cat Putih", qty: 2, uom: "Pail", sell_price: 100000, rate: 90000, discount_percent: 10, reason: "proyek" }] }
				: {},
		)
		const row = { name: "SAR-1", sales_docname: "N-30", customer: "CV Abadi", cabang: "Utama", creation: "2026-12-14 09:00:00", requested_by_name: "Dewi", requested_by_role: "Kasir", max_discount_percent: 10, grand_total: 180000, seconds_left: 300, item_count: 1, item_preview: [{ item_code: "A", item_name: "Cat Putih", qty: 2, uom: "Pail" }] }
		const w = await mountPage("approval_penjualan", [row])
		await openCard(w, "SAR-1")
		expect(call).toHaveBeenCalledWith("nextend.sales_approval.api.get_request_detail", { name: "SAR-1" })
		const text = t(w, "appr-detail-sheet").text()
		expect(text).toContain("normal Rp 100.000, jual Rp 90.000")
		expect(text).toContain("proyek")
		expect(text).toContain("Sisa 5 menit")
		await t(w, "aksi-tolak").trigger("click")
		await t(w, "reason-input").setValue("Diskon terlalu besar")
		await t(w, "reason-submit").trigger("click")
		await flushPromises()
		expect(call).toHaveBeenCalledWith("nextend.sales_approval.api.reject", { name: "SAR-1", reason: "Diskon terlalu besar" })
		call.mockClear()
		await w.setProps({ items: [{ ...row }] })
		await openCard(w, "SAR-1")
		await t(w, "aksi-setujui").trigger("click")
		await flushPromises()
		expect(call).toHaveBeenCalledWith("nextend.sales_approval.api.approve", { name: "SAR-1" })
	})

	it("busy state: a second tap does not send a second request", async () => {
		let release
		call.mockImplementation(() => new Promise((r) => (release = r)))
		const w = await mountPage("tuang_tinta", [TUANG])
		await openCard(w, "TT-1")
		await t(w, "aksi-setujui").trigger("click")
		await t(w, "aksi-setujui").trigger("click")
		await flushPromises()
		expect(call).toHaveBeenCalledTimes(1)
		expect(t(w, "aksi-setujui").attributes("aria-busy")).toBe("true")
		expect(t(w, "aksi-tolak").attributes("disabled")).toBeDefined()
		release({})
		await flushPromises()
		expect(w.emitted("done")).toHaveLength(1)
	})

	it("error stays inline in the sheet with the server text, nothing is removed", async () => {
		call.mockRejectedValue({ messages: ["Anda bukan penyetuju cabang ini."] })
		const w = await mountPage("tuang_tinta", [TUANG])
		await openCard(w, "TT-1")
		await t(w, "aksi-setujui").trigger("click")
		await flushPromises()
		expect(t(w, "detail-error").text()).toBe("Anda bukan penyetuju cabang ini.")
		expect(w.emitted("done")).toBeUndefined()
		expect(t(w, "appr-card-TT-1").exists()).toBe(true)
		expect(t(w, "aksi-setujui").attributes("disabled")).toBeUndefined()
	})

	it("opname: Periksa loads the preview, Setujui needs HPP/notes like the desktop list", async () => {
		const preview = {
			hambatan: [], ambang_persen: 2,
			items: [{ item_code: "A", item_name: "TINTA PROPAN BLUE", sisa_ml: 500, saldo_ml: 400, susut_ml: -100, susut_persen: 0, rp_reklas: 0, hpp_per_ml: 0, perlu_hpp: true, saldo_awal: false, perlu_catatan: true }],
		}
		call.mockImplementation(async (method) => (method.endsWith(".pratinjau") ? preview : {}))
		const w = await mountPage("opname_kanister", [OPNAME])
		await openCard(w, "OPN-1")
		expect(t(w, "aksi-setujui").text()).toBe("Periksa")
		await t(w, "aksi-setujui").trigger("click")
		await flushPromises()
		expect(call).toHaveBeenCalledWith("nextend.opname_kanister.pratinjau", { name: "OPN-1" })
		expect(t(w, "aksi-setujui").text()).toBe("Setujui")
		expect(t(w, "aksi-setujui").attributes("disabled")).toBeDefined()
		expect(t(w, "detail-nonaktif").text()).toContain("HPP per ml")
		await t(w, "hpp-A").setValue("52,5")
		expect(t(w, "detail-nonaktif").text()).toContain("catatan")
		await t(w, "catatan-A").setValue("fisik lebih")
		expect(t(w, "aksi-setujui").attributes("disabled")).toBeUndefined()
		await t(w, "aksi-setujui").trigger("click")
		await flushPromises()
		const [method, args] = call.mock.calls.at(-1)
		expect(method).toBe("nextend.opname_kanister.setujui")
		expect(args.name).toBe("OPN-1")
		expect(JSON.parse(args.items)).toEqual([{ item_code: "A", hpp_per_ml: 52.5, catatan: "fisik lebih" }])
		expect(w.emitted("done")[0][0].message).toBe("Opname OPN-1 disetujui.")
	})

	it("opname reject uses batalkan with the reason", async () => {
		const w = await mountPage("opname_kanister", [OPNAME])
		await openCard(w, "OPN-1")
		await t(w, "aksi-tolak").trigger("click")
		await t(w, "reason-input").setValue("salah ukur")
		await t(w, "reason-submit").trigger("click")
		await flushPromises()
		expect(call).toHaveBeenCalledWith("nextend.opname_kanister.batalkan", { name: "OPN-1", alasan: "salah ukur" })
	})

	it("opname the server forbids deciding shows the reason and no buttons", async () => {
		const w = await mountPage("opname_kanister", [{ ...OPNAME, bisa_setujui: false, alasan_tidak_bisa: "Diajukan oleh Anda sendiri" }])
		await openCard(w, "OPN-1")
		expect(t(w, "detail-notice").text()).toBe("Diajukan oleh Anda sendiri")
		expect(t(w, "detail-actions").exists()).toBe(false)
	})
})

describe("PersetujuanDialog layouts", () => {
	beforeEach(() => {
		call.mockImplementation(async (method) => {
			if (method === "nextend.persetujuan.ringkasan") return { penyetuju: true, total: 1, jenis: [{ key: "tuang_tinta", label: "Tuang Tinta", jumlah: 1 }] }
			if (method === "nextend.persetujuan.daftar") return [TUANG]
			return {}
		})
	})

	it("asPage renders the phone cards, not the desktop list", async () => {
		const w = mount(PersetujuanDialog, { props: { modelValue: true, asPage: true }, global: { mocks: { __: globalThis.__ } } })
		await flushPromises()
		expect(w.find("[data-test='appr-page']").exists()).toBe(true)
		expect(w.find("[data-test='daftar-tuang']").exists()).toBe(false)
		expect(w.find("[data-test='appr-card-TT-1']").exists()).toBe(true)
	})

	it("without asPage the desktop dialog keeps the old list", async () => {
		const w = mount(PersetujuanDialog, { props: { modelValue: true }, global: { mocks: { __: globalThis.__ } } })
		await flushPromises()
		expect(w.find("[data-test='appr-page']").exists()).toBe(false)
		expect(w.find("[data-test='kotak-persetujuan']").exists()).toBe(true)
		expect(w.find("[data-test='daftar-tuang']").exists()).toBe(true)
	})

	const dua = (a, b) => ({ penyetuju: true, total: a + b, jenis: [
		{ key: "tuang_tinta", label: "Tuang Tinta", jumlah: a },
		{ key: "batal_nota", label: "Batal Nota", jumlah: b },
		{ key: "dana_batal", label: "Uang Transaksi Batal", jumlah: 0 },
	] })
	const mountDua = async (ring, props = {}) => {
		let ringkasan = ring
		const daftar = { tuang_tinta: [TUANG], batal_nota: [BATAL] }
		call.mockImplementation(async (method, args) => {
			if (method === "nextend.persetujuan.ringkasan") return ringkasan
			if (method === "nextend.persetujuan.daftar") return daftar[args.jenis] || []
			return {}
		})
		const w = mount(PersetujuanDialog, { props: { modelValue: true, asPage: true, ...props }, global: { mocks: { __: globalThis.__ } } })
		await flushPromises()
		return { w, set: (r) => (ringkasan = r) }
	}

	it("asPage hides jenis at 0 and opens the first one with a queue", async () => {
		const { w } = await mountDua(dua(0, 1))
		expect(w.findAll("[role='tab']").map((c) => c.attributes("data-key"))).toEqual(["batal_nota"])
		expect(w.find("[data-test='appr-card-BN-1']").exists()).toBe(true)
	})

	it("asPage opens at initialJenis when it still has a queue, else the first with a queue", async () => {
		const a = await mountDua(dua(2, 1), { initialJenis: "batal_nota" })
		expect(a.w.find("[data-test='appr-card-BN-1']").exists()).toBe(true)
		expect(a.w.find("[data-test='appr-card-TT-1']").exists()).toBe(false)
		const b = await mountDua(dua(2, 0), { initialJenis: "batal_nota" })
		expect(b.w.find("[data-test='appr-card-TT-1']").exists()).toBe(true)
	})

	it("asPage follows initialJenis changing while open", async () => {
		const { w } = await mountDua(dua(2, 1))
		expect(w.find("[data-test='appr-card-TT-1']").exists()).toBe(true)
		await w.setProps({ initialJenis: "batal_nota" })
		await flushPromises()
		expect(w.find("[data-test='appr-card-BN-1']").exists()).toBe(true)
		expect(w.find("[data-test='appr-card-TT-1']").exists()).toBe(false)
	})

	it("active jenis drops to 0 after the last decision: moves to the next jenis, never shows the old rows there", async () => {
		const { w, set } = await mountDua(dua(1, 1))
		expect(w.find("[data-test='appr-card-TT-1']").exists()).toBe(true)
		set(dua(0, 1))
		await w.find("[data-test='appr-refresh']").trigger("click")
		await flushPromises()
		expect(w.find("[data-test='jenis-tuang_tinta']").exists()).toBe(false)
		expect(w.find("[data-test='appr-card-BN-1']").exists()).toBe(true)
		expect(w.find("[data-test='appr-card-TT-1']").exists()).toBe(false)
	})

	it("all jenis at 0 after a decision: empty state without chips", async () => {
		const { w, set } = await mountDua(dua(1, 0))
		set(dua(0, 0))
		await w.find("[data-test='appr-refresh']").trigger("click")
		await flushPromises()
		expect(w.findAll("[role='tab']")).toHaveLength(0)
		expect(w.find("[data-test='appr-empty']").exists()).toBe(true)
		expect(w.find("[data-test='appr-card-TT-1']").exists()).toBe(false)
	})

	it("desktop dialog keeps every tab, including 0", async () => {
		const { w } = await mountDua(dua(0, 1), { asPage: false })
		expect(w.findAll("[role='tab']")).toHaveLength(3)
	})
})
