import { confirmAction } from "@/composables/useConfirm"
import { call } from "@/utils/apiWrapper"
import { computed, ref, watch } from "vue"

// Upload file mesin / template global, Riwayat and Laporan of the Tinta menu.
// Shared by the desktop dialog (PemakaianTintaDialog) and the phone page
// (components/mobile/tinta), so both use the same endpoints, params and messages.
export const METHOD = "nextend.pemakaian_tinta"
export const IMPORT = "nextend.tinting_import.api"
export const GLOBAL = "nextend.tinting_import.template_global"
export const MANUAL = "__manual__"

// Order = what needs checking first. Only the statuses found in this file are shown.
export const MATCH_STATUS = [
	["Tanpa Nota", "mesin mengaduk cat ini, tapi belum ada nota dengan No. Job-nya. Cek apakah belum dibayar, lupa atau salah ketik No. Job. Tidak menghalangi Ajukan."],
	["Selisih Biaya", "notanya ada, tapi HPP tinta hasil hitung mesin (jumlah tinta x harga stok) berbeda dengan HPP tinta di nota. Cek formula atau tinta di nota."],
	["Menunggu Nota", "notanya masih draft, belum dibayar. Berubah sendiri setelah nota selesai."],
	["Cocok", "notanya ada dan HPP tinta dari mesin sama dengan nota."],
	["Tanpa Biaya", "notanya ada; rincian tinta atau harga tintanya belum lengkap, jadi biaya tidak dibandingkan."],
	["Penyesuaian", "koreksi atau tambahan tinta dari mesin, bukan penjualan baru, jadi tidak dicari notanya."],
]

export function today() {
	const now = new Date()
	const pad = (value) => String(value).padStart(2, "0")
	return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`
}

export function money(value) {
	return Number(value || 0).toLocaleString("id-ID", { maximumFractionDigits: 2 })
}

export function brandLabel(name) {
	return name || __("(Tanpa Brand)")
}

export function messageOf(err) {
	return err?.messages?.join("\n") || err?.message || String(err)
}

function readsTinta(machine) {
	return machine?.jenis_proses === "Rincian Tinta"
}

export function processLabel(machine) {
	return readsTinta(machine) ? __("riwayat dengan rincian tinta") : __("riwayat tanpa rincian tinta")
}

// options.warehouses / options.defaultWarehouse: getters; options.onSubmitted: called after Ajukan.
export function usePemakaianTinta(options = {}) {
	const warehouses = () => options.warehouses?.() || []
	const warehouse = ref("")
	// Uploaded every evening: one date, sent as periode dari = sampai.
	const tanggal = ref(today())
	const periodeDari = computed(() => tanggal.value)
	const periodeSampai = computed(() => tanggal.value)
	const fileDipilih = ref(null)
	// "f:<format>" = file mesin, "m:<brand>" = template global of that brand.
	const pilihan = ref("")
	// Riwayat filter: null = every brand.
	const riwayatDari = ref("")
	const riwayatSampai = ref("")
	const riwayatBrand = ref(null)
	const fileUrl = ref("")
	const fileInput = ref(null)
	const preview = ref(null)
	const previewing = ref(false)
	const submitting = ref(false)
	const error = ref("")
	const historyError = ref("")
	const uploads = ref([])
	const loadingList = ref(false)
	const cancelling = ref("")
	const detail = ref(null)
	const detailLoading = ref("")
	const brandInfo = ref([])
	const formats = ref([])
	// null = not chosen yet; "" = tinta without a brand.
	const brand = ref(null)
	const format = ref(MANUAL)
	const report = ref(null)
	const reportDari = ref(today())
	const reportSampai = ref(today())
	const reportBrand = ref("")
	const reportError = ref("")
	const loadingReport = ref(false)

	const matchLegend = computed(() => {
		const counts = {}
		for (const job of preview.value?.jobs || []) counts[job.status_cocok] = (counts[job.status_cocok] || 0) + 1
		return MATCH_STATUS.filter(([status]) => counts[status]).map(([status, text]) => ({
			status,
			text,
			count: counts[status],
		}))
	})
	const reportBrands = computed(() => [...new Set(formats.value.map((machine) => machine.brand))].sort())

	// Manual template only for brands without an active machine format.
	// Sorted per brand (no brand last), machine file before manual template.
	const pilihanFormat = computed(() =>
		[
			...formats.value.map((machine) => ({
				value: `f:${machine.name}`,
				brand: machine.brand || "",
				label: `${brandLabel(machine.brand || "")} — ${__("File mesin {0}", [machine.name])}`,
			})),
			...brandInfo.value
				.filter((info) => !info.mesin_sejak)
				.map((info) => ({
					value: `m:${info.brand}`,
					brand: info.brand,
					label: `${brandLabel(info.brand)} — ${__("Template global")}`,
				})),
		].sort(
			(a, b) =>
				Number(!a.brand) - Number(!b.brand) ||
				a.brand.localeCompare(b.brand) ||
				Number(a.value.startsWith("m:")) - Number(b.value.startsWith("m:"))
		)
	)
	const semuaBrand = computed(() =>
		[...new Set([...brandInfo.value.map((info) => info.brand), ...formats.value.map((m) => m.brand || "")])].sort(
			(a, b) => Number(!a) - Number(!b) || a.localeCompare(b)
		)
	)
	const bisaProses = computed(() => Boolean(pilihan.value && tanggal.value && fileDipilih.value))

	const selectedFormat = computed(() => formats.value.find((machine) => machine.name === format.value))

	// The manual template exists for every brand, also those uploaded as a machine file.
	const brandTemplate = computed(() =>
		format.value === MANUAL ? brand.value : selectedFormat.value ? selectedFormat.value.brand || "" : null
	)
	const templateUrl = computed(
		() =>
			`/api/method/${GLOBAL}.download_template?warehouse=${encodeURIComponent(warehouse.value)}` +
			`&brand=${encodeURIComponent(brandTemplate.value ?? "")}`
	)

	watch(warehouse, () => {
		resetUpload()
		report.value = null
		loadUploads()
	})
	watch([riwayatDari, riwayatSampai, riwayatBrand], () => loadUploads())
	watch(pilihan, (value) => {
		format.value = value.startsWith("f:") ? value.slice(2) : MANUAL
		brand.value = value.startsWith("m:") ? value.slice(2) : null
		resetUpload()
	})
	// The processed result is for that date only: another date = process again.
	watch(tanggal, () => {
		preview.value = null
		fileUrl.value = ""
	})

	// Dialog/page opened: default warehouse, clean form, fresh list.
	function open() {
		const list = warehouses()
		warehouse.value = list.includes(options.defaultWarehouse?.()) ? options.defaultWarehouse() : list[0] || ""
		resetUpload()
		loadUploads()
	}

	async function loadReport() {
		loadingReport.value = true
		reportError.value = ""
		try {
			report.value = await call(`${IMPORT}.report`, {
				warehouse: warehouse.value,
				periode_dari: reportDari.value,
				periode_sampai: reportSampai.value,
				brand: reportBrand.value || null,
			})
		} catch (err) {
			report.value = null
			reportError.value = messageOf(err)
		} finally {
			loadingReport.value = false
		}
	}

	function previousRow(index) {
		return index ? preview.value.sheet.rows[index - 1].row_no : preview.value.sheet.baris_header
	}

	async function loadUploads() {
		if (!warehouse.value) return
		loadingList.value = true
		historyError.value = ""
		try {
			const [list, names, machines] = await Promise.all([
				call(`${METHOD}.list_uploads`, {
					warehouse: warehouse.value,
					...(riwayatDari.value ? { periode_dari: riwayatDari.value } : {}),
					...(riwayatSampai.value ? { periode_sampai: riwayatSampai.value } : {}),
					...(riwayatBrand.value === null ? {} : { brand: riwayatBrand.value }),
				}),
				call(`${METHOD}.get_template_brand_info`, { warehouse: warehouse.value }),
				call(`${IMPORT}.get_formats`, { warehouse: warehouse.value }),
			])
			uploads.value = list || []
			brandInfo.value = names || []
			formats.value = machines || []
			const values = pilihanFormat.value.map((opsi) => opsi.value)
			if (!values.includes(pilihan.value)) pilihan.value = values.length === 1 ? values[0] : ""
		} catch (err) {
			error.value = historyError.value = messageOf(err)
		} finally {
			loadingList.value = false
		}
	}

	function resetUpload() {
		fileUrl.value = ""
		fileDipilih.value = null
		preview.value = null
		error.value = ""
		if (fileInput.value) fileInput.value.value = ""
	}

	async function uploadFile(file) {
		const form = new FormData()
		form.append("file", file, file.name)
		form.append("is_private", "1")
		const response = await fetch("/api/method/upload_file", {
			method: "POST",
			body: form,
			headers: { "X-Frappe-CSRF-Token": window.csrf_token || "" },
		})
		const data = await response.json()
		if (!response.ok) throw new Error(data?.exception || __("Upload gagal"))
		return data.message.file_url
	}

	function onFileChosen(event) {
		fileDipilih.value = event.target.files?.[0] || null
		fileUrl.value = ""
		preview.value = null
		error.value = ""
	}

	async function proses() {
		if (!bisaProses.value || previewing.value) return
		previewing.value = true
		error.value = ""
		try {
			if (!fileUrl.value) fileUrl.value = await uploadFile(fileDipilih.value)
		} catch (err) {
			error.value = messageOf(err)
			previewing.value = false
			return
		}
		await runPreview()
	}

	async function runPreview() {
		previewing.value = true
		error.value = ""
		try {
			preview.value =
				format.value === MANUAL
					? await call(`${GLOBAL}.preview`, {
							warehouse: warehouse.value,
							brand: brand.value,
							tanggal: tanggal.value,
							file_url: fileUrl.value,
						})
					: await call(`${IMPORT}.preview`, {
							format_name: format.value,
							warehouse: warehouse.value,
							file_url: fileUrl.value,
							periode_dari: periodeDari.value,
							periode_sampai: periodeSampai.value,
						})
		} catch (err) {
			preview.value = null
			error.value = messageOf(err)
		} finally {
			previewing.value = false
		}
	}

	async function submitUpload() {
		if (submitting.value) return
		submitting.value = true
		try {
			if (format.value === MANUAL) {
				await call(`${GLOBAL}.submit`, {
					warehouse: warehouse.value,
					brand: brand.value,
					tanggal: tanggal.value,
					file_url: fileUrl.value,
				})
			} else {
				await call(`${IMPORT}.submit`, {
					format_name: format.value,
					warehouse: warehouse.value,
					file_url: fileUrl.value,
					periode_dari: periodeDari.value,
					periode_sampai: periodeSampai.value,
				})
			}
			resetUpload()
			tanggal.value = today()
			await loadUploads()
			// After Ajukan the SPG sees the upload's status right away.
			options.onSubmitted?.()
		} catch (err) {
			error.value = messageOf(err)
		} finally {
			submitting.value = false
		}
	}

	async function toggleDetail(name) {
		if (detail.value?.name === name) {
			detail.value = null
			return
		}
		detailLoading.value = name
		historyError.value = ""
		try {
			detail.value = await call(`${IMPORT}.detail_impor`, { name })
		} catch (err) {
			historyError.value = messageOf(err)
		} finally {
			detailLoading.value = ""
		}
	}

	async function cancelUpload(upload) {
		const name = upload.name
		if (!(await confirmAction({ title: __("Batalkan upload {0}? Periodenya bisa diupload ulang.", [name]), danger: true }))) return
		cancelling.value = name
		historyError.value = ""
		try {
			// File mesin / template global = Impor Mesin Tinting; manual template = Pemakaian Tinta.
			const riwayat = ["File Mesin", "Template Global"].includes(upload.sumber)
			await call(riwayat ? `${IMPORT}.cancel_history` : `${METHOD}.cancel_upload`, { name })
			detail.value = null
			await loadUploads()
		} catch (err) {
			historyError.value = messageOf(err)
		} finally {
			cancelling.value = ""
		}
	}

	return {
		warehouse, tanggal, fileDipilih, pilihan, riwayatDari, riwayatSampai, riwayatBrand, fileUrl, fileInput,
		preview, previewing, submitting, error, historyError, uploads, loadingList, cancelling, detail, detailLoading,
		brandInfo, formats, brand, format, report, reportDari, reportSampai, reportBrand, reportError, loadingReport,
		matchLegend, reportBrands, pilihanFormat, semuaBrand, bisaProses, selectedFormat, brandTemplate, templateUrl,
		open, loadReport, previousRow, loadUploads, resetUpload, onFileChosen, proses, runPreview, submitUpload,
		toggleDetail, cancelUpload,
	}
}
