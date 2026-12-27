import { call } from "@/utils/apiWrapper"
import { forceRefreshCSRFToken } from "@/utils/csrf"

const API = "nextend.retur_customer"

export const daftarNota = (cari) => call(`${API}.daftar_nota`, { cari })
export const rincianNota = (nota) => call(`${API}.rincian_nota`, { nota })
export const pratinjauRetur = (nota, baris) =>
	call(`${API}.pratinjau`, { nota, baris: JSON.stringify(baris) })

function pesanServer(data) {
	try {
		const pesan = JSON.parse(data._server_messages).map((m) => JSON.parse(m).message)
		const teks = String(pesan.at(-1) || "").replace(/<[^>]*>/g, "").trim()
		if (teks) return teks
	} catch {
		// no readable server message
	}
	return ""
}

// Multipart: the photo travels with the return, so a return never exists without it.
export async function simpanRetur({ nota, baris, alasan, kunci, foto }) {
	const kirim = () => {
		const form = new FormData()
		form.append("nota", nota)
		form.append("baris", JSON.stringify(baris))
		form.append("alasan", alasan)
		form.append("kunci", kunci)
		form.append("file", foto, foto.name)
		return fetch(`/api/method/${API}.simpan`, {
			method: "POST",
			body: form,
			headers: { Accept: "application/json", "X-Frappe-CSRF-Token": window.csrf_token || "" },
		})
	}
	const baca = async (res) => ({ res, data: await res.json().catch(() => ({})) })
	let hasil
	try {
		hasil = await baca(await kirim())
		if (hasil.data.exc_type === "CSRFTokenError" && (await forceRefreshCSRFToken())) {
			hasil = await baca(await kirim())
		}
	} catch {
		throw new Error(
			__("Koneksi terputus. Tekan Simpan retur sekali lagi; retur yang sudah tersimpan tidak akan dobel.")
		)
	}
	if (!hasil.res.ok || !hasil.data.message) {
		throw new Error(pesanServer(hasil.data) || __("Retur gagal disimpan. Coba lagi."))
	}
	return hasil.data.message
}
