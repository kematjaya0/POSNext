import { parseAngkaId, formatAngkaId } from "@/utils/angkaId"
import { call } from "@/utils/apiWrapper"
import { reactive, ref } from "vue"
import { pesanDari } from "@/composables/approvalActions"

// Opname kanister approval: "Periksa" loads the preview, the approver fills HPP per ml / notes,
// then "Setujui". Used by the desktop list and the phone detail sheet, so the checks
// (alasanSetujui) exist once.
const METHOD = "nextend.opname_kanister"

export function angka(value) {
	return Number(value || 0).toLocaleString("id-ID", { maximumFractionDigits: 3 })
}

export function rupiah(value) {
	return `Rp ${Number(value || 0).toLocaleString("id-ID", { maximumFractionDigits: 0 })}`
}

export function susut(value) {
	const ml = Number(value || 0)
	return ml < 0 ? __("Lebih {0} ml", [angka(-ml)]) : __("{0} ml", [angka(ml)])
}

// "TINTA PROPAN  BLUE" -> "BLUE": the brand name is already shown next to it.
export function shortName(name, brandName) {
	const words = String(name || "").split(/\s+/).filter(Boolean)
	const skip = new Set(["TINTA", String(brandName || "").toUpperCase()])
	const rest = words.filter((word) => !skip.has(word.toUpperCase()))
	return rest.length ? rest.join(" ") : name
}

export function useOpnameKanister(emit) {
	const preview = reactive({})
	const hpp = reactive({})
	const catatan = reactive({})
	const acting = ref("")

	// Saldo awal value = physical remainder x the HPP per ml the approver filled in.
	function nilaiAwal(doc, row) {
		return Number(row.sisa_ml || 0) * (parseAngkaId(hpp[doc.name]?.[row.item_code]).nilai || 0)
	}

	function alasanSetujui(doc) {
		const hasil = preview[doc.name]
		if (!hasil) return ""
		if (hasil.hambatan.length) return hasil.hambatan[0]
		for (const row of hasil.items) {
			const { error } = parseAngkaId(hpp[doc.name][row.item_code])
			if (error) return __("HPP per ml {0} belum bisa dibaca: {1}", [shortName(row.item_name, doc.brand), error])
			// Saldo awal is valued from HPP per ml; without a price the value is Rp 0.
			const perluHarga = row.perlu_hpp || (row.saldo_awal && row.sisa_ml > 0)
			if (perluHarga && !(parseAngkaId(hpp[doc.name][row.item_code]).nilai > 0))
				return __("Isi HPP per ml {0} untuk menilai isi kanisternya.", [shortName(row.item_name, doc.brand)])
		}
		const kurang = hasil.items.find((row) => row.perlu_catatan && !(catatan[doc.name][row.item_code] || "").trim())
		if (kurang) return __("Wajib: catatan {0} diisi karena fisik lebih dari komputer.", [kurang.item_name || kurang.item_code])
		return ""
	}

	async function periksa(doc) {
		acting.value = doc.name
		try {
			const hasil = await call(`${METHOD}.pratinjau`, { name: doc.name })
			preview[doc.name] = hasil
			hpp[doc.name] = {}
			catatan[doc.name] = {}
			for (const row of hasil.items) {
				hpp[doc.name][row.item_code] = formatAngkaId(row.hpp_per_ml)
				catatan[doc.name][row.item_code] = ""
			}
		} catch (err) {
			emit("error", pesanDari(err))
		} finally {
			acting.value = ""
		}
	}

	async function setujui(doc) {
		const hasil = preview[doc.name]
		if (!hasil || alasanSetujui(doc)) return
		acting.value = doc.name
		try {
			await call(`${METHOD}.setujui`, {
				name: doc.name,
				items: JSON.stringify(
					hasil.items.map((row) => ({
						item_code: row.item_code,
						hpp_per_ml: parseAngkaId(hpp[doc.name][row.item_code]).nilai || 0,
						catatan: (catatan[doc.name][row.item_code] || "").trim(),
					}))
				),
			})
			const reklas = hasil.items.reduce((total, row) => total + Number(row.rp_reklas || 0), 0)
			emit("done", {
				message: reklas
					? __("Opname {0} disetujui, Rp {1} dipindah ke Penyesuaian Persediaan.", [doc.name, angka(reklas)])
					: __("Opname {0} disetujui.", [doc.name]),
			})
		} catch (err) {
			emit("error", pesanDari(err))
		} finally {
			acting.value = ""
		}
	}

	async function batalkan(doc, alasan) {
		const teks = String(alasan || "").trim()
		if (!teks) return false
		acting.value = doc.name
		try {
			await call(`${METHOD}.batalkan`, { name: doc.name, alasan: teks })
			emit("done", { message: __("Opname {0} ditolak.", [doc.name]) })
			return true
		} catch (err) {
			emit("error", pesanDari(err))
			return false
		} finally {
			acting.value = ""
		}
	}

	return { preview, hpp, catatan, acting, nilaiAwal, alasanSetujui, periksa, setujui, batalkan }
}
