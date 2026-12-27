// @vitest-environment jsdom
import { flushPromises, mount } from "@vue/test-utils"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

const call = vi.fn()
vi.mock("@/utils/apiWrapper", () => ({ call: (...a) => call(...a) }))
vi.mock("@/utils/csrf", () => ({ forceRefreshCSRFToken: vi.fn(async () => true) }))
vi.mock("@/utils/kompresFoto", () => ({ kompresFoto: async (file) => file }))
globalThis.__ = (s, args = []) => String(s).replace(/\{(\d+)\}/g, (_, i) => args[i])

import ReturPage from "@/components/mobile/retur/ReturPage.vue"

const NOTA = {
	nota: "POS-1",
	pelanggan: "Pak Budi",
	tanggal: "2026-12-26",
	batas: "2026-12-30",
	perusahaan: "CV",
	total: 300000,
	hutang: 0,
	dari_pesanan: false,
	faktur_diminta: false,
	tolak: null,
}
const DITOLAK = {
	...NOTA,
	nota: "POS-2",
	pelanggan: "Bu Sari",
	tolak: {
		pendek: "Lewat 3 hari kerja",
		pesan: "Nota POS-2 dibeli 20 Desember, batas retur 3 hari kerja sudah lewat.",
	},
}
const BARANG = {
	baris: "row-1",
	kode: "CAT",
	nama: "Cat Tembok",
	satuan: "Pail",
	dibeli: 3,
	sudah_retur: 0,
	sisa: 3,
	harga: 100000,
	bulat: true,
	bonus: 0,
	add_on: false,
	alasan: null,
}
const RINCIAN = {
	...NOTA,
	barang: [BARANG],
	alasan: ["Barang cacat", "Salah warna"],
	alasan_cacat: "Barang cacat",
}
const HITUNG = {
	nilai: 200000,
	diskon: 0,
	ppn: 0,
	potong_hutang: 0,
	saldo: 200000,
	gudang: "UTAMA",
	faktur_dibatalkan: false,
	pesanan: null,
	barang: [{ nama: "Cat Tembok", qty: 2, satuan: "Pail", nilai: 200000 }],
}
const HASIL = { ...HITUNG, name: "RET-1", pelanggan: "Pak Budi", nota: "POS-1", cacat: false }

let daftar
let rincian
let hitung
const fetchMock = vi.fn()

const jawab = (message, ok = true) => ({ ok, json: async () => ({ message }) })
const gagal = (pesan) => ({
	ok: false,
	json: async () => ({ _server_messages: JSON.stringify([JSON.stringify({ message: pesan })]) }),
})

beforeEach(() => {
	daftar = [NOTA, DITOLAK]
	rincian = RINCIAN
	hitung = HITUNG
	call.mockReset()
	call.mockImplementation(async (method) => {
		if (method.endsWith("daftar_nota")) return daftar
		if (method.endsWith("rincian_nota")) return rincian
		if (method.endsWith("pratinjau")) return hitung
	})
	fetchMock.mockReset()
	fetchMock.mockResolvedValue(jawab(HASIL))
	vi.stubGlobal("fetch", fetchMock)
	URL.createObjectURL = vi.fn(() => "blob:foto")
	URL.revokeObjectURL = vi.fn()
})
afterEach(() => vi.unstubAllGlobals())

const t = (w, name) => w.find(`[data-test="${name}"]`)

async function buka(props = {}) {
	const wrapper = mount(ReturPage, {
		props,
		global: {
			mocks: { __: globalThis.__ },
			stubs: {
				BottomSheet: {
					props: ["modelValue"],
					template: '<div v-if="modelValue" data-test="sheet"><slot /></div>',
				},
			},
		},
	})
	await flushPromises()
	return wrapper
}

async function bukaNota(props) {
	const wrapper = await buka(props)
	await t(wrapper, "retur-nota").trigger("click")
	await flushPromises()
	return wrapper
}

async function pasangFoto(wrapper, file = new File(["x"], "a.jpg", { type: "image/jpeg" })) {
	const input = t(wrapper, "retur-input-foto")
	Object.defineProperty(input.element, "files", { value: [file], configurable: true })
	await input.trigger("change")
	await flushPromises()
}

async function lanjut(wrapper) {
	await t(wrapper, "retur-lanjut").trigger("click")
	await flushPromises()
}

async function sampaiPeriksa(props) {
	const wrapper = await bukaNota(props)
	await t(wrapper, "qty-tambah").trigger("click")
	await t(wrapper, "qty-tambah").trigger("click")
	await t(wrapper, "retur-alasan").trigger("click")
	await pasangFoto(wrapper)
	await lanjut(wrapper)
	return wrapper
}

describe("Retur barang: cari nota", () => {
	it("memisahkan nota yang bisa dan tidak bisa diretur, dengan alasan di bawahnya", async () => {
		const wrapper = await buka()
		expect(t(wrapper, "retur-nota").text()).toContain("Pak Budi")
		expect(t(wrapper, "retur-nota-ditolak").text()).toContain("Lewat 3 hari kerja")
	})

	it("nota ditolak: ketuk membuka alasan lengkap untuk diteruskan ke pelanggan", async () => {
		const wrapper = await buka()
		await t(wrapper, "retur-nota-ditolak").trigger("click")
		expect(t(wrapper, "retur-tolak-pesan").text()).toBe(DITOLAK.tolak.pesan)
		await t(wrapper, "retur-mengerti").trigger("click")
		expect(t(wrapper, "retur-tolak-pesan").exists()).toBe(false)
	})

	it("mencari lewat server setelah berhenti mengetik", async () => {
		const wrapper = await buka()
		daftar = []
		await t(wrapper, "retur-cari").setValue("0812")
		await new Promise((r) => setTimeout(r, 400))
		await flushPromises()
		expect(call).toHaveBeenLastCalledWith("nextend.retur_customer.daftar_nota", {
			cari: "0812",
		})
		expect(t(wrapper, "retur-kosong").text()).toContain("Nota tidak ditemukan di cabang ini")
	})

	it("belum ada nota", async () => {
		daftar = []
		const wrapper = await buka()
		expect(t(wrapper, "retur-kosong").text()).toContain("14 hari terakhir")
	})

	it("gagal memuat: pesan server dan tombol coba lagi", async () => {
		call.mockRejectedValueOnce(new Error("Server sibuk"))
		const wrapper = await buka()
		expect(t(wrapper, "retur-error").text()).toContain("Server sibuk")
		await t(wrapper, "retur-error").find("button").trigger("click")
		await flushPromises()
		expect(t(wrapper, "retur-nota").exists()).toBe(true)
	})

	it("offline: menjelaskan kenapa harus online, tanpa memanggil server", async () => {
		const wrapper = await buka({ offline: true })
		expect(t(wrapper, "retur-offline").text()).toContain("Retur harus online")
		expect(t(wrapper, "retur-lanjut").exists()).toBe(false)
		expect(call).not.toHaveBeenCalled()
		await wrapper.setProps({ offline: false })
		await flushPromises()
		expect(t(wrapper, "retur-nota").exists()).toBe(true)
	})
})

describe("Retur barang: isi retur", () => {
	it("tombol lanjut mati sampai jumlah, alasan, dan foto terisi, dengan petunjuknya", async () => {
		const wrapper = await bukaNota()
		const tombol = () => t(wrapper, "retur-lanjut").element.disabled
		const petunjuk = () => t(wrapper, "retur-petunjuk").text()
		expect([tombol(), petunjuk()]).toEqual([true, "Pilih jumlah barang yang diretur"])
		await t(wrapper, "qty-tambah").trigger("click")
		expect([tombol(), petunjuk()]).toEqual([true, "Pilih alasan retur"])
		await t(wrapper, "retur-alasan").trigger("click")
		expect([tombol(), petunjuk()]).toEqual([true, "Ambil foto barang bersama orangnya"])
		await pasangFoto(wrapper)
		expect(tombol()).toBe(false)
		expect(t(wrapper, "retur-petunjuk").exists()).toBe(false)
	})

	it("jumlah dibatasi sisa dan menyebut angkanya", async () => {
		const wrapper = await bukaNota()
		await t(wrapper, "qty").setValue("9")
		expect(t(wrapper, "qty").element.value).toBe("3")
		expect(t(wrapper, "qty-pesan").text()).toBe("Paling banyak 3 Pail yang bisa diretur.")
		expect(t(wrapper, "qty-tambah").element.disabled).toBe(true)
	})

	it("satuan utuh menolak pecahan; satuan lain menerima koma", async () => {
		const wrapper = await bukaNota()
		await t(wrapper, "qty").setValue("1,5")
		expect(t(wrapper, "qty").element.value).toBe("1")
		expect(t(wrapper, "qty-pesan").text()).toBe("Pail harus angka bulat.")

		rincian = { ...RINCIAN, barang: [{ ...BARANG, satuan: "Kg", bulat: false }] }
		const kg = await bukaNota()
		await t(kg, "qty").setValue("2,5")
		expect(t(kg, "qty").element.value).toBe("2,5")
		expect(t(kg, "qty-pesan").exists()).toBe(false)
	})

	it("baris yang tidak bisa diretur menampilkan alasannya tanpa kotak jumlah", async () => {
		rincian = {
			...RINCIAN,
			barang: [{ ...BARANG, sisa: 0, alasan: "Sudah ditinting, tidak bisa diretur" }],
		}
		const wrapper = await bukaNota()
		expect(t(wrapper, "barang-alasan").text()).toBe("Sudah ditinting, tidak bisa diretur")
		expect(t(wrapper, "qty").exists()).toBe(false)
		expect(t(wrapper, "retur-petunjuk").text()).toBe(
			"Tidak ada barang yang bisa diretur di nota ini."
		)
	})

	it("berkas yang bukan foto ditolak", async () => {
		const wrapper = await bukaNota()
		await pasangFoto(wrapper, new File(["x"], "a.pdf", { type: "application/pdf" }))
		expect(t(wrapper, "retur-foto").exists()).toBe(false)
		expect(t(wrapper, "retur-petunjuk").text()).toContain("Berkas itu bukan foto")
	})

	it("nota gagal dibuka: pesan penolakan server", async () => {
		call.mockImplementation(async (method) => {
			if (method.endsWith("daftar_nota")) return daftar
			throw new Error("Faktur pajak nota POS-1 sudah terbit.")
		})
		const wrapper = await bukaNota()
		expect(t(wrapper, "retur-error-nota").text()).toContain("sudah terbit")
		expect(t(wrapper, "retur-lanjut").exists()).toBe(false)
	})
})

describe("Retur barang: periksa dan simpan", () => {
	it("angka periksa berasal dari server", async () => {
		const wrapper = await sampaiPeriksa()
		expect(call).toHaveBeenLastCalledWith("nextend.retur_customer.pratinjau", {
			nota: "POS-1",
			baris: JSON.stringify({ "row-1": 2 }),
		})
		expect(t(wrapper, "retur-saldo").text()).toBe("Rp200.000")
		expect(t(wrapper, "retur-periksa").text()).toContain("2 × Cat Tembok")
		expect(t(wrapper, "retur-periksa").text()).toContain("UTAMA")
		expect(t(wrapper, "retur-peringatan").exists()).toBe(false)
	})

	it("hutang, diskon, PPN, faktur, dan pesanan diberitahukan", async () => {
		rincian = { ...RINCIAN, hutang: 150000 }
		hitung = {
			...HITUNG,
			diskon: 10000,
			ppn: 19000,
			potong_hutang: 150000,
			saldo: 50000,
			faktur_dibatalkan: true,
			pesanan: "kembali",
		}
		const wrapper = await sampaiPeriksa()
		const teks = t(wrapper, "retur-periksa").text()
		for (const bagian of [
			"Bagian diskon nota",
			"−Rp10.000",
			"PPN",
			"Memotong hutang nota",
			"Permintaan faktur pajak akan batal",
			"Hutang nota menjadi Rp0",
			"Barang kembali jadi belum terkirim",
		]) {
			expect(teks).toContain(bagian)
		}
	})

	it("pesanan yang sudah selesai tidak terbuka lagi", async () => {
		hitung = { ...HITUNG, pesanan: "selesai" }
		const wrapper = await sampaiPeriksa()
		expect(t(wrapper, "retur-peringatan").text()).toContain("Pesanan tetap selesai")
	})

	it("pratinjau ditolak: tetap di isian dengan alasannya", async () => {
		const wrapper = await bukaNota()
		await t(wrapper, "qty-tambah").trigger("click")
		await t(wrapper, "retur-alasan").trigger("click")
		await pasangFoto(wrapper)
		call.mockRejectedValueOnce(new Error("Bonus promo harus ikut dikembalikan."))
		await lanjut(wrapper)
		expect(t(wrapper, "retur-isi").exists()).toBe(true)
		expect(t(wrapper, "retur-petunjuk").text()).toBe("Bonus promo harus ikut dikembalikan.")
	})

	it("menyimpan foto bersama retur, lalu Selesai menutup halaman", async () => {
		const wrapper = await sampaiPeriksa()
		await lanjut(wrapper)
		const [url, opsi] = fetchMock.mock.calls[0]
		expect(url).toBe("/api/method/nextend.retur_customer.simpan")
		expect(opsi.body.get("nota")).toBe("POS-1")
		expect(opsi.body.get("baris")).toBe(JSON.stringify({ "row-1": 2 }))
		expect(opsi.body.get("alasan")).toBe("Barang cacat")
		expect(opsi.body.get("file").name).toBe("a.jpg")
		expect(opsi.body.get("kunci")).toBeTruthy()
		expect(t(wrapper, "retur-selesai").text()).toContain("RET-1")
		expect(t(wrapper, "retur-selesai").text()).toContain("tidak bisa diuangkan")
		expect(t(wrapper, "retur-cacat").exists()).toBe(false)
		await lanjut(wrapper)
		expect(wrapper.emitted("selesai")).toHaveLength(1)
	})

	it("barang cacat: ingatkan memisahkan dan tawarkan Retur Supplier", async () => {
		fetchMock.mockResolvedValue(jawab({ ...HASIL, cacat: true }))
		const wrapper = await sampaiPeriksa({ bisaReturSupplier: true })
		await lanjut(wrapper)
		expect(t(wrapper, "retur-cacat").text()).toContain("Pisahkan barang yang cacat")
		await t(wrapper, "retur-supplier").trigger("click")
		expect(wrapper.emitted("retur-supplier")).toHaveLength(1)
	})

	it("tanpa hak Retur Supplier tombolnya tidak ada", async () => {
		fetchMock.mockResolvedValue(jawab({ ...HASIL, cacat: true }))
		const wrapper = await sampaiPeriksa()
		await lanjut(wrapper)
		expect(t(wrapper, "retur-supplier").exists()).toBe(false)
	})

	it("ditolak server: pesannya tampil dan isian tidak hilang", async () => {
		fetchMock.mockResolvedValue(gagal("Jumlah melebihi sisa: paling banyak 1."))
		const wrapper = await sampaiPeriksa()
		await lanjut(wrapper)
		expect(t(wrapper, "retur-periksa").exists()).toBe(true)
		expect(t(wrapper, "retur-petunjuk").text()).toBe("Jumlah melebihi sisa: paling banyak 1.")
	})

	it("koneksi putus: simpan ulang memakai kunci yang sama", async () => {
		fetchMock.mockRejectedValueOnce(new TypeError("Failed to fetch"))
		const wrapper = await sampaiPeriksa()
		await lanjut(wrapper)
		expect(t(wrapper, "retur-petunjuk").text()).toContain("tidak akan dobel")
		await lanjut(wrapper)
		const [satu, dua] = fetchMock.mock.calls.map(([, opsi]) => opsi.body.get("kunci"))
		expect(dua).toBe(satu)
		expect(t(wrapper, "retur-selesai").exists()).toBe(true)
	})

	it("ditekan dua kali hanya mengirim sekali", async () => {
		let lepas
		fetchMock.mockReturnValue(new Promise((resolve) => (lepas = resolve)))
		const wrapper = await sampaiPeriksa()
		t(wrapper, "retur-lanjut").trigger("click")
		t(wrapper, "retur-lanjut").trigger("click")
		await flushPromises()
		expect(fetchMock).toHaveBeenCalledTimes(1)
		expect(t(wrapper, "retur-lanjut").text()).toBe("Menyimpan...")
		expect(wrapper.vm.back()).toBe(true)
		lepas(jawab(HASIL))
		await flushPromises()
		expect(t(wrapper, "retur-selesai").exists()).toBe(true)
	})

	it("tombol kembali mundur satu langkah, lalu keluar dari halaman", async () => {
		const wrapper = await sampaiPeriksa()
		expect(wrapper.emitted("title").at(-1)).toEqual(["Periksa retur"])
		expect(wrapper.vm.back()).toBe(true)
		await flushPromises()
		expect(t(wrapper, "retur-isi").exists()).toBe(true)
		expect(wrapper.vm.back()).toBe(true)
		await flushPromises()
		expect(t(wrapper, "retur-nota").exists()).toBe(true)
		expect(wrapper.vm.back()).toBe(false)
	})
})
