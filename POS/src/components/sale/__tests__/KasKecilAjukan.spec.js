// @vitest-environment jsdom
import { flushPromises, mount } from "@vue/test-utils"
import { beforeEach, describe, expect, it, vi } from "vitest"

const call = vi.fn()
vi.mock("@/utils/apiWrapper", () => ({ call: (...args) => call(...args) }))
const showSuccess = vi.fn()
vi.mock("@/composables/useToast", () => ({ useToast: () => ({ showSuccess }) }))
const confirmAction = vi.fn()
vi.mock("@/composables/useConfirm", () => ({
	confirmAction: (...a) => confirmAction(...a),
}))
vi.mock("frappe-ui", () => ({
	Dialog: {
		props: ["options"],
		template: "<div><h2>{{ options.title }}</h2><slot name='body-content' /></div>",
	},
	Button: {
		props: ["disabled", "loading", "label"],
		template:
			'<button :disabled="disabled" @click="$emit(\'click\')">{{ label }}<slot /></button>',
		emits: ["click"],
	},
}))
globalThis.__ = (s, args = []) =>
	String(s).replace(/\{(\d+)\}/g, (_, i) => args[i])

import KasKecilAjukanForm from "@/components/sale/KasKecilAjukanForm.vue"
import KasKecilDialog from "@/components/sale/KasKecilDialog.vue"

const BRANCH = "Test KK Sudirman"

function cabang(overrides = {}) {
	return {
		warehouse_group: BRANCH,
		ada_pengaturan: true,
		plafon: 2_000_000,
		periode: "PKK-1",
		status: "Terbuka",
		saldo_seharusnya: 1_200_000,
		mutasi_menunggu: [],
		pengajuan: null,
		sisa_jatah: 800_000,
		...overrides,
	}
}

let ctx
beforeEach(() => {
	call.mockReset()
	showSuccess.mockReset()
	confirmAction.mockReset()
	ctx = { allowed: true, cabang: [cabang()], jenis: [], periode_lalu: [] }
	call.mockImplementation(async (method) => {
		if (method.endsWith("get_context")) return ctx
		if (method.endsWith("daftar")) return { rows: [] }
		return { name: "MKK-1" }
	})
})

async function open() {
	const wrapper = mount(KasKecilDialog, {
		props: { modelValue: false },
		global: { mocks: { __: globalThis.__ } },
	})
	await wrapper.setProps({ modelValue: true })
	await flushPromises()
	return wrapper
}

const t = (w, id) => w.find(`[data-test="${id}"]`)

describe("KasKecilAjukanForm", () => {
	const mountForm = (props = {}) =>
		mount(KasKecilAjukanForm, {
			props: { plafon: 2_000_000, sisaJatah: 800_000, ...props },
			global: { mocks: { __: globalThis.__ } },
		})

	it("formats the amount with thousand separators and needs amount and reason", async () => {
		const w = mountForm()
		expect(t(w, "ajukan-kirim").attributes("disabled")).toBeDefined()
		await t(w, "ajukan-jumlah").setValue("500000")
		expect(t(w, "ajukan-jumlah").element.value).toBe("500.000")
		expect(t(w, "ajukan-kirim").attributes("disabled")).toBeDefined()
		await t(w, "ajukan-alasan").setValue("Saldo awal")
		expect(t(w, "ajukan-kirim").attributes("disabled")).toBeUndefined()
		await t(w, "ajukan-kirim").trigger("click")
		expect(w.emitted("submit")[0][0]).toEqual({ jumlah: 500000, alasan: "Saldo awal" })
	})

	it("shows the allowance and blocks an amount above it", async () => {
		const w = mountForm()
		expect(t(w, "ajukan-jatah").text()).toContain("800.000")
		await t(w, "ajukan-jumlah").setValue("900000")
		await t(w, "ajukan-alasan").setValue("x")
		expect(t(w, "ajukan-melebihi").text()).toContain("800.000")
		expect(t(w, "ajukan-kirim").attributes("disabled")).toBeDefined()
		await t(w, "ajukan-semua").trigger("click")
		expect(t(w, "ajukan-jumlah").element.value).toBe("800.000")
		expect(t(w, "ajukan-melebihi").exists()).toBe(false)
	})

	it("says why nothing can be requested when the plafon is reached", () => {
		const w = mountForm({ sisaJatah: 0 })
		expect(t(w, "ajukan-jatah").text()).toContain("sudah mencapai plafon")
		expect(t(w, "ajukan-semua").exists()).toBe(false)
	})

	it("shows a server error unchanged and ignores a second submit while busy", async () => {
		const w = mountForm({ busy: true, error: "Pesan server apa adanya" })
		expect(t(w, "ajukan-error").text()).toBe("Pesan server apa adanya")
		await t(w, "ajukan-jumlah").setValue("1000")
		await t(w, "ajukan-alasan").setValue("x")
		await w.find("form").trigger("submit")
		expect(w.emitted("submit")).toBeUndefined()
	})
})

describe("KasKecilDialog pengajuan dana", () => {
	it("sends the request, toasts and reloads the context", async () => {
		const w = await open()
		await t(w, "ajukan-buka").trigger("click")
		await t(w, "ajukan-jumlah").setValue("500000")
		await t(w, "ajukan-alasan").setValue("Kas kecil hampir habis")
		await t(w, "ajukan-kirim").trigger("click")
		await flushPromises()
		expect(call).toHaveBeenCalledWith("nextend.kas_kecil.ajukan_dana", {
			warehouse_group: BRANCH,
			jumlah: 500000,
			alasan: "Kas kecil hampir habis",
		})
		expect(showSuccess).toHaveBeenCalled()
		expect(t(w, "ajukan-form").exists()).toBe(false)
	})

	it("keeps the form open and shows the server message when refused", async () => {
		call.mockImplementation(async (method) => {
			if (method.endsWith("get_context")) return ctx
			if (method.endsWith("daftar")) return { rows: [] }
			throw { messages: ["Dana yang diminta Rp 900.000 melebihi batas."] }
		})
		const w = await open()
		await t(w, "ajukan-buka").trigger("click")
		await t(w, "ajukan-jumlah").setValue("500000")
		await t(w, "ajukan-alasan").setValue("x")
		await t(w, "ajukan-kirim").trigger("click")
		await flushPromises()
		expect(t(w, "ajukan-error").text()).toBe("Dana yang diminta Rp 900.000 melebihi batas.")
		expect(t(w, "ajukan-form").exists()).toBe(true)
	})

	it("shows 'Diajukan' with cancel and hides the request button", async () => {
		ctx.cabang = [
			cabang({ pengajuan: { name: "MKK-9", status: "Diajukan", jumlah_diajukan: 500000, alasan: "Saldo awal" } }),
		]
		const w = await open()
		expect(t(w, "pengajuan-judul").text()).toContain("Diajukan Rp 500.000 · menunggu accounting")
		expect(t(w, "ajukan-buka").exists()).toBe(false)
		confirmAction.mockResolvedValue(true)
		await t(w, "pengajuan-batalkan").trigger("click")
		await flushPromises()
		expect(call).toHaveBeenCalledWith("nextend.kas_kecil.batalkan_pengajuan", { name: "MKK-9" })
	})

	it("does not cancel when the confirmation is declined", async () => {
		ctx.cabang = [cabang({ pengajuan: { name: "MKK-9", status: "Diajukan", jumlah_diajukan: 1000 } })]
		const w = await open()
		confirmAction.mockResolvedValue(false)
		await t(w, "pengajuan-batalkan").trigger("click")
		await flushPromises()
		expect(call).not.toHaveBeenCalledWith("nextend.kas_kecil.batalkan_pengajuan", expect.anything())
	})

	it("shows the rejection reason", async () => {
		ctx.cabang = [
			cabang({ pengajuan: { name: "MKK-9", status: "Ditolak", jumlah_diajukan: 500000, catatan: "Kas besar kosong" } }),
		]
		const w = await open()
		expect(t(w, "pengajuan-judul").text()).toContain("ditolak")
		expect(t(w, "pengajuan-alasan-tolak").text()).toContain("Kas besar kosong")
		expect(t(w, "ajukan-buka").exists()).toBe(true)
	})

	it("shows an approved partial amount and tells to press Terima", async () => {
		ctx.cabang = [
			cabang({
				pengajuan: {
					name: "MKK-9",
					status: "Menunggu",
					jumlah_diajukan: 1000000,
					jumlah_disetujui: 700000,
					no_referensi: "TRF-1",
					tanggal_bayar: "2026-12-10",
				},
				mutasi_menunggu: [{ name: "MKK-9", jumlah: 700000 }],
			}),
		]
		const w = await open()
		const judul = t(w, "pengajuan-judul").text()
		expect(judul).toContain("Disetujui Rp 700.000")
		expect(judul).toContain("dari Rp 1.000.000")
		expect(judul).toContain("tekan Terima")
		expect(t(w, "pengajuan-kartu").text()).toContain("TRF-1")
	})

	it("offers no request when offline or the branch has no settings", async () => {
		ctx.cabang = [cabang({ ada_pengaturan: false, label: "UTAMA" })]
		const w = await open()
		expect(t(w, "ajukan-buka").exists()).toBe(false)
		// The kepala toko is told why, instead of a missing button
		const info = t(w, "ajukan-belum-diatur")
		expect(info.exists()).toBe(true)
		expect(info.text()).toContain("UTAMA")
		expect(info.text()).toContain("Pengaturan Pengeluaran Kas")
		expect(w.text()).not.toContain("Tekan Ajukan dana di bawah")
	})

	it("disables the button when the plafon is already reached", async () => {
		ctx.cabang = [cabang({ sisa_jatah: 0 })]
		const w = await open()
		expect(t(w, "ajukan-buka").attributes("disabled")).toBeDefined()
	})
})
