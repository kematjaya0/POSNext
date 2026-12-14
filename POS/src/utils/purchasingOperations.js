import { call } from "@/utils/apiWrapper"
import { ensureCSRFToken, forceRefreshCSRFToken } from "@/utils/csrf"
import { parseError } from "@/utils/errorHandler"

export const purchasing = (method, args = {}) =>
	call(`nextend.purchasing.${method}`, args)
export const operationError = (error) => parseError(error).message
export const newRequestKey = () => {
	if (crypto.randomUUID) return crypto.randomUUID()
	const bytes = crypto.getRandomValues(new Uint8Array(16))
	bytes[6] = (bytes[6] & 15) | 64
	bytes[8] = (bytes[8] & 63) | 128
	const text = [...bytes]
		.map((value) => value.toString(16).padStart(2, "0"))
		.join("")
	return `${text.slice(0, 8)}-${text.slice(8, 12)}-${text.slice(12, 16)}-${text.slice(16, 20)}-${text.slice(20)}`
}

// Writes bypass service-worker GET caches. A lost response is ambiguous: the
// form retains its immutable attempt and retries the same persisted identity.
export async function sendOperation(method, data, files = null) {
	if (navigator.onLine === false)
		throw new Error("Anda sedang offline. Sambungkan internet lalu coba lagi.")
	if (!(await ensureCSRFToken()))
		throw new Error("Sesi belum siap. Sambungkan internet lalu coba lagi.")
	const form = new FormData()
	if (files) {
		form.set("payload", JSON.stringify(data))
		files.forEach((rows, index) =>
			rows.forEach((file) =>
				form.append(index ? `photos_${index}` : "photos", file),
			),
		)
	} else {
		for (const [key, value] of Object.entries(data))
			form.set(key, typeof value === "object" ? JSON.stringify(value) : value)
	}
	async function send(refreshed = false) {
		const controller = new AbortController()
		const timeout = setTimeout(() => controller.abort(), 60000)
		try {
			const response = await fetch(`/api/method/nextend.purchasing.${method}`, {
				method: "POST",
				credentials: "same-origin",
				cache: "no-store",
				headers: { "X-Frappe-CSRF-Token": window.csrf_token },
				body: form,
				signal: controller.signal,
			})
			let result
			try {
				result = await response.json()
			} catch {
				throw Object.assign(
					new Error(
						"Konfirmasi server belum diterima. Coba kirim ulang; isian tetap disimpan.",
					),
					{ uncertain: true },
				)
			}
			if (!response.ok || result.exc || result.exc_type) {
				if (
					result.exc_type === "CSRFTokenError" &&
					!refreshed &&
					(await forceRefreshCSRFToken())
				)
					return send(true)
				throw Object.assign(new Error(operationError(result)), result, {
					uncertain: !result.exc_type && response.status >= 500,
				})
			}
			if (!result.message)
				throw Object.assign(
					new Error("Konfirmasi pengiriman belum diterima. Coba kirim ulang."),
					{ uncertain: true },
				)
			return result.message
		} catch (error) {
			if (error.name === "AbortError" || error instanceof TypeError) {
				throw Object.assign(
					new Error(
						"Koneksi terputus. Coba kirim ulang; pengiriman yang sama tidak dicatat dua kali.",
					),
					{ uncertain: true },
				)
			}
			throw error
		} finally {
			clearTimeout(timeout)
		}
	}
	return send()
}

let barcodePrinter
export function loadReceivingBarcode(asset) {
	if (window.receivingBarcode) return Promise.resolve(window.receivingBarcode)
	if (barcodePrinter) return barcodePrinter
	if (!asset)
		return Promise.reject(
			new Error(
				"Pencetak barcode belum tersedia. Muat ulang POS lalu coba lagi.",
			),
		)
	barcodePrinter = new Promise((resolve, reject) => {
		const script = document.createElement("script")
		script.src = asset
		script.onload = () => {
			if (window.receivingBarcode) resolve(window.receivingBarcode)
			else {
				script.remove()
				reject(new Error("Pencetak barcode belum siap. Coba lagi."))
			}
		}
		script.onerror = () => {
			script.remove()
			reject(
				new Error(
					"Pencetak barcode gagal dimuat. Periksa koneksi lalu coba lagi.",
				),
			)
		}
		document.head.append(script)
	}).catch((error) => {
		barcodePrinter = null
		throw error
	})
	return barcodePrinter
}

let media
export function loadPurchasingMedia() {
	if (media) return media
	media = (async () => {
		if (!document.querySelector("link[data-purchasing-media]")) {
			const link = document.createElement("link")
			link.rel = "stylesheet"
			link.href = "/assets/nextend/css/purchasing.css"
			link.dataset.purchasingMedia = "true"
			document.head.append(link)
		}
		for (const [name, global] of [
			["barcode_camera", "createBarcodeCamera"],
			["document_scanner", "createDocumentScanner"],
		]) {
			if (window[global]) continue
			await new Promise((resolve, reject) => {
				const script = document.createElement("script")
				script.src = `/assets/nextend/js/${name}.js`
				script.onload = () =>
					window[global]
						? resolve()
						: reject(new Error("Kamera belum tersedia. Coba lagi."))
				script.onerror = () => {
					script.remove()
					reject(
						new Error(
							"Kamera gagal dimuat. Coba lagi atau gunakan isian manual.",
						),
					)
				}
				document.head.append(script)
			})
		}
	})().catch((error) => {
		media = null
		throw error
	})
	return media
}

export const requestStatus = (status) =>
	({
		Pending: "Menunggu diproses",
		"Partially Ordered": "Sebagian dipesan",
		Ordered: "Sudah dipesan",
		"Partially Received": "Sebagian diterima",
		Received: "Sudah diterima",
		Stopped: "Dihentikan",
		Cancelled: "Dibatalkan",
	})[status] || status

export const checkStatus = (row) =>
	row.rejected
		? "Ditolak"
		: row.receipt_docstatus === 1
			? "Penerimaan disahkan"
			: row.receipt_docstatus === 0
				? "Sedang diproses admin"
				: "Menunggu admin penerimaan"
