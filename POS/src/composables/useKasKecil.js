import { useBusy } from "@/composables/useBusy"
import { haptic } from "@/composables/useHaptics"
import { useToast } from "@/composables/useToast"
import { useTopProgress } from "@/composables/useTopProgress"
import { call } from "@/utils/apiWrapper"
import { computed, reactive, ref } from "vue"

// State and server calls of Kas Kecil Kepala Toko, shared by the desktop
// dialog (KasKecilDialog) and the phone page (KasKecilPage).
const METHOD = "nextend.kas_kecil"
// Past this many digits a Number starts rounding on its own.
const MAX_DIGITS = 15
const nf = new Intl.NumberFormat("id-ID")

export function formatNumber(value) {
	return nf.format(Number(value) || 0)
}

// Formats a money <input> as the user types and keeps the caret after the
// same digit. Returns the typed number, or null when it is empty.
export function onMoneyInput(event) {
	const input = event.target
	const before = input.value
		.slice(0, input.selectionStart)
		.replace(/\D/g, "").length
	const digits = input.value.replace(/\D/g, "").slice(0, MAX_DIGITS)
	const text = digits ? nf.format(Number(digits)) : ""
	input.value = text
	let at = 0
	let seen = 0
	while (seen < before && at < text.length) {
		if (text[at] >= "0" && text[at] <= "9") seen += 1
		at += 1
	}
	input.setSelectionRange?.(at, at)
	return digits ? Number(digits) : null
}

export function messageOf(err) {
	return err?.messages?.join("\n") || err?.message || String(err)
}

function emptyForm() {
	return {
		cabang: "",
		name: "",
		jenis: "",
		total: null,
		cara_bayar: "Tunai",
		penerima: "",
		keterangan: "",
		bukti: "",
	}
}

export function useKasKecil({
	offline = () => false,
	onSaved = () => {},
} = {}) {
	const context = ref({
		allowed: false,
		cabang: [],
		jenis: [],
		periode_lalu: [],
	})
	const rows = ref([])
	const perbaikanRows = ref([])
	const fileInput = ref(null)
	const saving = ref(false)
	const memuat = ref(false)
	const uploading = ref(false)
	const error = ref("")
	const tutupNominal = ref("")
	const form = reactive(emptyForm())
	const progress = useTopProgress()
	const { showSuccess } = useToast()
	const { busy: ajukanBusy, run: runAjukan } = useBusy()
	const ajukanBuka = ref(false)
	const ajukanError = ref("")

	const cabangAktif = computed(() =>
		(context.value.cabang || []).find((c) => c.warehouse_group === form.cabang),
	)
	const periodeName = computed(() => cabangAktif.value?.periode || "")
	const statusTeks = computed(() => cabangAktif.value?.status || "")
	const saldo = computed(() => ({
		seharusnya: Number(cabangAktif.value?.saldo_seharusnya || 0),
		nyata: Number(cabangAktif.value?.uang_dihitung || 0),
	}))
	const menunggu = computed(() => cabangAktif.value?.mutasi_menunggu || [])
	const setorMenunggu = computed(() => cabangAktif.value?.setor_menunggu || [])
	// Closed periods of the branch, newest first (server sends at most 10).
	const riwayat = computed(() =>
		(context.value.periode_lalu || []).filter(
			(p) => p.warehouse_group === form.cabang,
		),
	)
	const pengajuan = computed(() => cabangAktif.value?.pengajuan || null)
	const plafonAktif = computed(() => Number(cabangAktif.value?.plafon || 0))
	const sisaJatah = computed(() => Number(cabangAktif.value?.sisa_jatah || 0))
	const bolehAjukan = computed(
		() =>
			!offline() &&
			!!cabangAktif.value?.ada_pengaturan &&
			pengajuan.value?.status !== "Diajukan",
	)
	const pengajuanJudul = computed(() => {
		const p = pengajuan.value
		if (!p) return ""
		if (p.status === "Diajukan")
			return __("Diajukan Rp {0} · menunggu accounting", [
				formatNumber(p.jumlah_diajukan),
			])
		if (p.status === "Ditolak")
			return __("Pengajuan Rp {0} ditolak accounting", [
				formatNumber(p.jumlah_diajukan),
			])
		const sebagian =
			p.jumlah_disetujui < p.jumlah_diajukan
				? __(" (dari Rp {0} yang diminta)", [formatNumber(p.jumlah_diajukan)])
				: ""
		return __("Disetujui Rp {0}{1} – tekan Terima saat uang sampai", [
			formatNumber(p.jumlah_disetujui),
			sebagian,
		])
	})
	const periodePerbaikan = computed(
		() =>
			(context.value.periode_lalu || []).find(
				(p) =>
					p.warehouse_group === form.cabang && p.status === "Perlu Perbaikan",
			) || null,
	)
	const ditolakRows = computed(() =>
		(context.value.periode_lalu || [])
			.filter((p) => p.warehouse_group === form.cabang)
			.flatMap((p) => p.ditolak || []),
	)
	const periodeTerbuka = computed(() => statusTeks.value === "Terbuka")
	// After Tutup kas the branch is frozen until accounting finishes the review;
	// the next period only opens then. The server enforces the same rule.
	const beku = computed(() => cabangAktif.value?.beku || null)
	const alasanBeku = computed(() =>
		beku.value
			? __(
					"Kas kecil sedang diperiksa accounting (periode {0}). Catat pengeluaran dan terima dana dibuka lagi setelah accounting selesai. Pengeluaran mendesak pakai uang pribadi dulu, lalu catat dengan tanggal nota aslinya.",
					[beku.value.periode],
				)
			: "",
	)
	// While the head still owes money to accounting (Setor ke Finance not yet
	// accepted) recording, closing and asking for funds are locked; the server
	// enforces the same rule.
	const jumlahSetorMenunggu = computed(() =>
		setorMenunggu.value.reduce((t, m) => t + Number(m.jumlah || 0), 0),
	)
	const terkunciSetor = computed(() => setorMenunggu.value.length > 0)
	const alasanTerkunci = computed(() =>
		terkunciSetor.value
			? __(
					"Serahkan Rp {0} ke accounting dulu. Catat pengeluaran, tutup kas, dan ajukan dana dibuka lagi setelah accounting menerima uangnya.",
					[formatNumber(jumlahSetorMenunggu.value)],
				)
			: "",
	)
	// Open period with no expenses and zero balance: the money went back to accounting.
	const dikembalikan = computed(
		() => !!cabangAktif.value?.dikembalikan && !terkunciSetor.value,
	)
	const bolehCatat = computed(
		() => periodeTerbuka.value && !terkunciSetor.value && !dikembalikan.value,
	)
	const bolehAjukanDana = computed(
		() => bolehAjukan.value && !terkunciSetor.value,
	)

	const totalShown = computed(() =>
		form.total == null ? "" : nf.format(form.total),
	)
	const batasJenis = computed(() => {
		const row = (context.value.jenis || []).find((j) => j.name === form.jenis)
		return row ? Number(row.batas || 0) : 0
	})
	const batasTerlampaui = computed(() => {
		if (!batasJenis.value || !form.total) return ""
		if (form.total <= batasJenis.value) return ""
		return `${form.jenis} maksimal Rp ${formatNumber(batasJenis.value)} per transaksi, Anda mengisi Rp ${formatNumber(form.total)}.`
	})
	const tutupDigits = computed(() =>
		tutupNominal.value
			? Number(String(tutupNominal.value).replace(/\D/g, ""))
			: null,
	)
	const selisihTampil = computed(() =>
		tutupDigits.value == null
			? null
			: tutupDigits.value - saldo.value.seharusnya,
	)
	// What is still missing before the expense can be saved, in the form's order.
	const belumLengkap = computed(() => {
		const kurang = []
		if (!form.jenis) kurang.push(__("jenis"))
		if (!(Number(form.total) > 0)) kurang.push(__("nominal"))
		if (!form.penerima.trim()) kurang.push(__("penerima"))
		if (!form.keterangan.trim()) kurang.push(__("keterangan"))
		if (!form.bukti) kurang.push(__("foto bukti"))
		return kurang
	})
	const canSave = computed(
		() =>
			!offline() &&
			!uploading.value &&
			!!form.cabang &&
			!belumLengkap.value.length &&
			!batasTerlampaui.value,
	)

	function onTotalInput(event) {
		form.total = onMoneyInput(event)
	}

	function statusValidasi(status) {
		return (
			{
				"": "Belum diputuskan",
				"Perlu Perbaikan": "Perlu Perbaikan",
				Diterima: "Diterima",
				Ditolak: "Ditolak",
			}[status || ""] || status
		)
	}

	function bolehUbah(row) {
		if (row.docstatus === 1) return false
		return periodeTerbuka.value || row.status_validasi === "Perlu Perbaikan"
	}

	function resetForm() {
		Object.assign(form, emptyForm(), { cabang: form.cabang })
		if (fileInput.value) fileInput.value.value = ""
	}

	async function open() {
		Object.assign(form, emptyForm())
		rows.value = []
		perbaikanRows.value = []
		error.value = ""
		tutupNominal.value = ""
		if (fileInput.value) fileInput.value.value = ""
		if (offline()) return
		await refresh()
	}

	async function refresh() {
		memuat.value = true
		progress.start()
		try {
			const ctx = (await call(`${METHOD}.get_context`)) || { allowed: false }
			context.value = ctx
			if (!form.cabang && ctx.cabang?.length)
				form.cabang = ctx.cabang[0].warehouse_group
			await loadRows()
		} catch (err) {
			context.value = { allowed: false }
			error.value = messageOf(err)
		} finally {
			memuat.value = false
			progress.done()
		}
	}

	async function loadRows() {
		rows.value = []
		perbaikanRows.value = []
		try {
			if (periodeName.value) {
				const data = await call(`${METHOD}.daftar`, {
					periode: periodeName.value,
				})
				rows.value = data?.rows || []
			}
			if (periodePerbaikan.value) {
				const data = await call(`${METHOD}.daftar`, {
					periode: periodePerbaikan.value.name,
				})
				perbaikanRows.value = (data?.rows || []).filter(
					(r) => r.status_validasi === "Perlu Perbaikan",
				)
			}
		} catch (err) {
			error.value = messageOf(err)
		}
	}

	// Expenses of any period of the branch (history sheet).
	async function daftarPeriode(periode) {
		const data = await call(`${METHOD}.daftar`, { periode })
		return data?.rows || []
	}

	async function uploadFile(file) {
		const body = new FormData()
		body.append("file", file, file.name)
		body.append("is_private", "0")
		const response = await fetch("/api/method/upload_file", {
			method: "POST",
			body,
			headers: { "X-Frappe-CSRF-Token": window.csrf_token || "" },
		})
		const data = await response.json()
		if (!response.ok) throw new Error(data?.exception || __("Upload gagal"))
		return data.message.file_url
	}

	async function onFileChosen(event) {
		const file = event.target.files?.[0]
		form.bukti = ""
		if (!file) return
		uploading.value = true
		try {
			form.bukti = await uploadFile(file)
		} catch (err) {
			error.value = messageOf(err)
		} finally {
			uploading.value = false
		}
	}

	function ubah(row) {
		Object.assign(form, {
			name: row.name,
			jenis: row.jenis,
			total: Number(row.total),
			cara_bayar: row.cara_bayar,
			penerima: row.penerima,
			keterangan: row.keterangan,
			bukti: row.bukti || "",
		})
	}

	// Each action returns true when the server accepted it.
	async function hapus(row, confirmAction) {
		if (
			!(await confirmAction({
				title: __("Hapus pengeluaran {0}?", [row.jenis]),
				danger: true,
			}))
		)
			return false
		try {
			await call(`${METHOD}.hapus`, { name: row.name })
			await refresh()
			return true
		} catch (err) {
			error.value = messageOf(err)
			return false
		}
	}

	async function guarded(fn) {
		if (saving.value) return false
		saving.value = true
		error.value = ""
		try {
			await fn()
			return true
		} catch (err) {
			error.value = messageOf(err)
			return false
		} finally {
			saving.value = false
		}
	}

	function simpan() {
		return guarded(async () => {
			await call(`${METHOD}.simpan`, {
				name: form.name || "",
				warehouse_group: form.cabang,
				jenis: form.jenis,
				total: Number(form.total),
				cara_bayar: form.cara_bayar,
				penerima: form.penerima,
				keterangan: form.keterangan,
				bukti: form.bukti,
			})
			resetForm()
			await refresh()
			onSaved()
		})
	}

	function tutupPeriode() {
		return guarded(async () => {
			await call(`${METHOD}.tutup_periode`, {
				warehouse_group: form.cabang,
				uang_dihitung: tutupDigits.value,
				periode: periodeName.value,
			})
			tutupNominal.value = ""
			await refresh()
			onSaved()
		})
	}

	function ajukanUlang() {
		return guarded(async () => {
			await call(`${METHOD}.ajukan_ulang`, {
				periode: periodePerbaikan.value?.name,
			})
			await refresh()
		})
	}

	function terimaDana(mutasi) {
		return guarded(async () => {
			await call(`${METHOD}.terima_dana`, { name: mutasi.name })
			await refresh()
			onSaved()
		})
	}

	function tutupAjukan() {
		ajukanBuka.value = false
		ajukanError.value = ""
	}

	function ajukanDana({ jumlah, alasan }) {
		return runAjukan(async () => {
			ajukanError.value = ""
			try {
				await call(`${METHOD}.ajukan_dana`, {
					warehouse_group: form.cabang,
					jumlah,
					alasan,
				})
				haptic(15)
				showSuccess(
					__("Pengajuan Rp {0} terkirim ke accounting", [formatNumber(jumlah)]),
				)
				tutupAjukan()
				await refresh()
				onSaved()
			} catch (err) {
				ajukanError.value = messageOf(err)
			}
		})
	}

	async function batalkanPengajuan(confirmAction) {
		const p = pengajuan.value
		if (!p) return
		const ya = await confirmAction({
			title: __("Batalkan pengajuan Rp {0}?", [
				formatNumber(p.jumlah_diajukan),
			]),
			confirmLabel: __("Batalkan pengajuan"),
			cancelLabel: __("Tidak"),
			danger: true,
		})
		if (!ya) return
		return runAjukan(async () => {
			ajukanError.value = ""
			try {
				await call(`${METHOD}.batalkan_pengajuan`, { name: p.name })
				haptic(15)
				showSuccess(__("Pengajuan dibatalkan"))
				await refresh()
			} catch (err) {
				ajukanError.value = messageOf(err)
			}
		})
	}

	return {
		context,
		rows,
		perbaikanRows,
		fileInput,
		saving,
		memuat,
		uploading,
		error,
		tutupNominal,
		form,
		ajukanBusy,
		ajukanBuka,
		ajukanError,
		cabangAktif,
		periodeName,
		statusTeks,
		saldo,
		menunggu,
		setorMenunggu,
		riwayat,
		daftarPeriode,
		pengajuan,
		plafonAktif,
		sisaJatah,
		bolehAjukan,
		pengajuanJudul,
		periodePerbaikan,
		ditolakRows,
		periodeTerbuka,
		beku,
		alasanBeku,
		jumlahSetorMenunggu,
		terkunciSetor,
		alasanTerkunci,
		dikembalikan,
		bolehCatat,
		bolehAjukanDana,
		totalShown,
		batasTerlampaui,
		tutupDigits,
		selisihTampil,
		belumLengkap,
		canSave,
		onTotalInput,
		statusValidasi,
		bolehUbah,
		resetForm,
		open,
		refresh,
		loadRows,
		onFileChosen,
		ubah,
		hapus,
		simpan,
		tutupPeriode,
		ajukanUlang,
		terimaDana,
		tutupAjukan,
		ajukanDana,
		batalkanPengajuan,
	}
}
