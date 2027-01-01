import { call } from "@/utils/apiWrapper"

// The decision calls of the Persetujuan lists. Shared by the desktop lists (components/sale/*Daftar.vue)
// and the phone cards (components/mobile/approvals), so both send the same endpoint and params and
// show the same confirmation sentence. The rules themselves stay on the server.
const TUANG = "nextend.tuang_tinta"
const APPROVAL = "nextend.sales_approval.api"
const BATAL = "nextend.batal_nota"
const TUTUP = "nextend.penjualan_grup.tutup"

export const pesanDari = (err) => err?.messages?.join("\n") || err?.message || String(err)

// Tuang tinta
export const tuangSetujui = (name) => call(`${TUANG}.setujui`, { name })
export const tuangBatalkan = (name, alasan) => call(`${TUANG}.batalkan`, { name, alasan })
export const tuangSetujuiPesan = (doc) =>
	__("Tuang {0} disetujui, stok sudah dipotong.", [doc.name])
export const tuangBatalPesan = (doc) =>
	doc.status === "Disetujui"
		? __("Tuang {0} dibatalkan, stok dikembalikan.", [doc.name])
		: __("Permohonan {0} dibatalkan.", [doc.name])

// Approval penjualan
export const approvalRincian = (name) => call(`${APPROVAL}.get_request_detail`, { name })
export const approvalSetujui = (name) => call(`${APPROVAL}.approve`, { name })
export const approvalTolak = (name, reason) => call(`${APPROVAL}.reject`, { name, reason })
export const approvalSetujuiPesan = (doc, result) =>
	result?.release_message || __("Penjualan {0} disetujui.", [doc.sales_docname])
export const approvalTolakPesan = (doc) =>
	__("Penjualan {0} ditolak, kasir sudah diberi tahu.", [doc.sales_docname])

// Tutup shift dari HP (nextend.tutup_shift)
const TUTUP_SHIFT = "nextend.tutup_shift"
export const shiftSetujui = (opening_shift) => call(`${TUTUP_SHIFT}.setujui`, { opening_shift })
export const shiftTolak = (opening_shift, alasan) => call(`${TUTUP_SHIFT}.tolak`, { opening_shift, alasan })
export const shiftSetujuiPesan = (doc) =>
	__("Tutup shift {0} disetujui. Kasir bisa mengirimnya sekarang.", [doc.kasir_nama || doc.kasir])
export const shiftTolakPesan = (doc) =>
	__("Tutup shift {0} ditolak, kasir sudah diberi tahu.", [doc.kasir_nama || doc.kasir])

// Shift yang ditutup otomatis jam 12 malam (nextend.tutup_otomatis)
export const shiftDiperiksa = (closing) => call("nextend.tutup_otomatis.sudah_diperiksa", { closing })
export const shiftDiperiksaPesan = (doc) =>
	__("Shift {0} sudah diperiksa.", [doc.kasir_nama || doc.kasir])

// Batal nota
export const batalSetujui = (name, perlakuan) => call(`${BATAL}.setujui`, { name, perlakuan: perlakuan || null })
export const batalTolak = (name, alasan) => call(`${BATAL}.tolak`, { name, alasan })
export const batalSetujuiPesan = (doc) =>
	__("Nota {0} dibatalkan, stok kembali.", [doc.nota.map((n) => n.name).join(", ")])
export const batalTolakPesan = (doc) => __("Permohonan {0} ditolak.", [doc.name])
export const batalAlasanNonaktif = (doc, perlakuan) =>
	doc.perlu_pilihan_dana && !perlakuan
		? __("Pilih dulu uang transfer pelanggan dikembalikan atau dititip.")
		: ""

// Uang transaksi batal
export const danaPutuskan = (asal, perlakuan) => call("nextend.dana_batal.putuskan", { asal, perlakuan })
export const danaPesan = (doc, perlakuan, uang) =>
	perlakuan === "Dititip"
		? __("Uang {0} dititip sebagai saldo pelanggan.", [uang(doc.total)])
		: __("Uang {0} akan dikembalikan bagian keuangan ke pelanggan.", [uang(doc.total)])

// No. referensi dobel
export const dobelPutuskan = (name, keputusan, alasan) =>
	call("nextend.referensi_dobel.putuskan", { name, keputusan, alasan })
export const dobelPesan = (doc, keputusan) =>
	keputusan === "setuju"
		? __("No. referensi disetujui. Treasury sekarang bisa memeriksa transfer {0}.", [doc.name])
		: __("Transfer {0} ditolak. Kasir akan diberi tahu alasannya.", [doc.name])

// Tutup SO (tutup paksa pesanan, per kode grup PT + CV)
export const tutupSetujui = (kode_grup, perlakuan) =>
	call(`${TUTUP}.setujui_tutup`, { kode_grup, perlakuan: perlakuan || null })
export const tutupTolak = (kode_grup, alasan) => call(`${TUTUP}.tolak_tutup`, { kode_grup, alasan })
export const tutupSetujuiPesan = (doc) =>
	doc.perlu_pilihan_dana
		? __("Pesanan {0} ditutup. Sisa uang muka sudah diatur.", [doc.kode_grup])
		: __("Pesanan {0} ditutup.", [doc.kode_grup])
export const tutupTolakPesan = (doc) =>
	__("Pengajuan tutup pesanan {0} ditolak, kasir sudah diberi tahu.", [doc.kode_grup])
export const tutupAlasanNonaktif = (doc, perlakuan) =>
	doc.perlu_pilihan_dana && !perlakuan
		? __("Pilih dulu sisa uang muka dikembalikan atau dititip.")
		: ""
