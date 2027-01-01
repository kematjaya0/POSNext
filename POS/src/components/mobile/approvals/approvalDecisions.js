import * as A from "@/composables/approvalActions"
import { rp } from "./approvalCardModel"

// Runs the approve / reject of one card through the same calls the desktop lists use
// (composables/approvalActions) and returns the sentence to show on success. Errors are thrown
// untouched; the caller shows the server text. Opname goes through useOpnameKanister instead.
export async function decide(card, kind, { alasan = "", perlakuan = "" } = {}) {
	const row = card.row
	const teks = String(alasan || "").trim()
	switch (card.jenis) {
		case "tuang_tinta":
			if (kind === "approve") {
				await A.tuangSetujui(row.name)
				return A.tuangSetujuiPesan(row)
			}
			await A.tuangBatalkan(row.name, teks)
			return A.tuangBatalPesan(row)
		case "approval_penjualan":
			if (kind === "approve") {
				const result = await A.approvalSetujui(row.name)
				return A.approvalSetujuiPesan(row, result)
			}
			await A.approvalTolak(row.name, teks)
			return A.approvalTolakPesan(row)
		case "batal_nota":
			if (kind === "approve") {
				await A.batalSetujui(row.name, perlakuan)
				return A.batalSetujuiPesan(row)
			}
			await A.batalTolak(row.name, teks)
			return A.batalTolakPesan(row)
		case "tutup_so":
			if (kind === "approve") {
				await A.tutupSetujui(row.kode_grup, perlakuan)
				return A.tutupSetujuiPesan(row)
			}
			await A.tutupTolak(row.kode_grup, teks)
			return A.tutupTolakPesan(row)
		case "tutup_shift":
			if (kind === "approve") {
				await A.shiftSetujui(row.opening_shift)
				return A.shiftSetujuiPesan(row)
			}
			await A.shiftTolak(row.opening_shift, teks)
			return A.shiftTolakPesan(row)
		case "shift_otomatis":
			await A.shiftDiperiksa(row.name)
			return A.shiftDiperiksaPesan(row)
		case "dana_batal":
			await A.danaPutuskan(row.asal, perlakuan)
			return A.danaPesan(row, perlakuan, rp)
		case "referensi_dobel": {
			const keputusan = kind === "approve" ? "setuju" : "tolak"
			await A.dobelPutuskan(row.name, keputusan, keputusan === "setuju" ? "" : teks)
			return A.dobelPesan(row, keputusan)
		}
		default:
			throw new Error(`Jenis persetujuan ${card.jenis} tidak dikenal.`)
	}
}

// Why Setujui is still disabled (shown under the button), or "" when it can be pressed.
export function alasanApproveNonaktif(card, perlakuan) {
	if (card.jenis === "batal_nota") return A.batalAlasanNonaktif(card.row, perlakuan)
	if (card.jenis === "tutup_so") return A.tutupAlasanNonaktif(card.row, perlakuan)
	if (card.jenis === "dana_batal" && !perlakuan)
		return __("Pilih dulu uang pelanggan dikembalikan atau dititip.")
	return ""
}
