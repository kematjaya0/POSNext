import { peringatanNotaGanda } from "@/utils/notaSerupa"
import { angka, shortName } from "@/composables/useOpnameKanister"
import { formatRupiah } from "@/utils/angkaId"
import { otherBranchNote } from "@/utils/salesApproval"

// Maps one row of nextend.persetujuan.daftar (any jenis) to what the phone card and the detail
// sheet draw. Pure functions, no business rules: whether a row may be decided comes from the
// flags the server already put on the row (bisa_setujui, bisa_batal, perlu_alasan ...).
//
// model = {
//   id, jenis, title, time, subject, amount, amountText, meta, snippet, chips[{text,tone}],
//   kartu[{key,label,value,sub,note,tone: emphasis|ok|danger|''}] (ringkasan angka), facts[{label,value}], paragraphs[{text,tone}], sections[{title, collapsible, lines[{title,sub,right,tone,note}]}],
//   fotos[], videos?[] (tuang tinta), notice:{text,tone}|null,
//   approve: {label}|null, reject: {label, title, confirmLabel, placeholder, required}|null,
//   choice: boolean (Dikembalikan / Dititip must be picked), confirmApprove: {title,message,label,cancelLabel?}|null,
//   rincian: boolean (the sheet loads the price lines), opname: boolean (Periksa first)
// }

export const rp = (value) => formatRupiah(value)

// "MAJU JAYA PT" -> "PT"; nama lain dipakai utuh (sama dengan layar kasir).
const singkatCompany = (nama) => {
	const m = String(nama || "").match(/(?:^|[\s,])(PT|CV)\.?\s*$/i) || String(nama || "").match(/^(PT|CV)\.?\s/i)
	return m ? m[1].toUpperCase() : nama
}

// Angka kartu tutup shift dari satu baris persetujuan (lihat tutup_shift.daftar_menunggu).
function ringkasTutupShift(row) {
	const metode = row.metode || []
	const perMetode = (m) => (m.company || []).reduce((sum, c) => sum + (Number(c.nominal) || 0), 0)
	const tunai = metode.filter((m) => m.is_cash)
	const omset = row.omset !== undefined ? Number(row.omset) || 0 : metode.reduce((sum, m) => sum + perMetode(m), 0)
	const nonTunai = metode.filter((m) => !m.is_cash).reduce((sum, m) => sum + perMetode(m), 0)
	const tunaiSistem = tunai.reduce((sum, m) => sum + (Number(m.seharusnya) || 0), 0)
	const perCompany = (kunci) => {
		const per = new Map()
		for (const c of row.per_company || []) {
			const nilai = kunci === "omset"
				? Number(c.omset) || 0
				: metode.filter((m) => !m.is_cash).reduce((sum, m) => sum + ((m.company || []).find((x) => x.company === c.company)?.nominal || 0), 0)
			per.set(c.company, nilai)
		}
		return [...per].map(([nama, nilai]) => `${singkatCompany(nama)} ${rp(nilai)}`).join(" · ")
	}
	return {
		omset,
		nonTunai,
		tunaiSistem,
		saldoAwal: Number(row.saldo_awal) || 0,
		perCompany,
	}
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "Mei", "Jun", "Jul", "Agu", "Sep", "Okt", "Nov", "Des"]

function toDate(value) {
	if (!value) return null
	const date = new Date(String(value).includes("T") ? value : String(value).replace(" ", "T"))
	return Number.isNaN(date.getTime()) ? null : date
}

export function waktuLengkap(value) {
	const date = toDate(value)
	if (!date) return ""
	const jam = `${String(date.getHours()).padStart(2, "0")}.${String(date.getMinutes()).padStart(2, "0")}`
	return `${date.getDate()} ${MONTHS[date.getMonth()]}, ${jam}`
}

// "5 mnt lalu" / "3 jam lalu" / "Kemarin" / "14 Des"
export function waktuLalu(value, now = new Date()) {
	const date = toDate(value)
	if (!date) return ""
	const menit = Math.floor((now.getTime() - date.getTime()) / 60000)
	if (menit < 1) return __("Baru saja")
	if (menit < 60) return __("{0} mnt lalu", [menit])
	const jam = Math.floor(menit / 60)
	if (jam < 24) return __("{0} jam lalu", [jam])
	const hari = Math.floor(jam / 24)
	if (hari === 1) return __("Kemarin")
	if (hari < 7) return __("{0} hari lalu", [hari])
	return `${date.getDate()} ${MONTHS[date.getMonth()]}`
}

const gabung = (...parts) => parts.filter((part) => part !== null && part !== undefined && String(part).trim() !== "").join(" · ")
const fact = (label, value) => ({ label, value })
const facts = (...rows) => rows.filter((row) => row.value !== null && row.value !== undefined && String(row.value).trim() !== "")
const persen = (value) => `${Math.round((Number(value) || 0) * 100) / 100}%`.replace(".", ",")
const jumlahTinta = (rows) => __("{0} tinta", [(rows || []).length])

// posting_date + posting_time rows (tuang tinta, opname)
const waktuPosting = (row) => {
	const date = String(row.posting_date || "")
	return date ? `${date}T${String(row.posting_time || "00:00:00").slice(0, 8)}` : ""
}

const MODELS = {
	tuang_tinta(row) {
		const status = row.status
		const tinta = row.tinta || []
		return {
			title: status === "Disetujui" ? __("Tuang tinta (sudah disetujui)") : __("Tuang tinta"),
			time: waktuPosting(row),
			subject: row.brand || row.name,
			amountText: jumlahTinta(tinta),
			meta: gabung(row.diajukan_oleh, row.cabang),
			snippet: tinta.map((t) => `${shortName(t.item_name, row.brand)} ${t.qty_kemasan} ${t.uom}`).join(", "),
			chips: status && status !== "Baru" ? [{ text: status, tone: "ok" }] : [],
			facts: facts(
				fact(__("Cabang"), row.cabang),
				fact(__("Diajukan oleh"), row.diajukan_oleh),
				fact(__("Waktu"), waktuLengkap(waktuPosting(row))),
				fact(__("No. dokumen"), row.name),
				fact(__("Dari gudang"), row.warehouse ? row.gudang || row.warehouse : ""),
				fact(
					__("Keputusan"),
					row.diputuskan_oleh && status !== "Baru"
						? status === "Disetujui"
							? __("Disetujui {0}", [row.diputuskan_oleh])
							: __("Dibatalkan {0}", [row.diputuskan_oleh])
						: ""
				)
			),
			paragraphs: row.alasan_batal ? [{ text: __("Alasan: {0}", [row.alasan_batal]) }] : [],
			sections: [
				{
					title: __("Tinta"),
					lines: tinta.map((t) => ({
						title: shortName(t.item_name, row.brand),
						right: `${t.qty_kemasan} ${t.uom}`,
					})),
				},
			],
			fotos: row.foto || [],
			videos: row.video || [],
			approve: row.bisa_setujui ? { label: __("Setujui") } : null,
			reject: row.bisa_batal
				? {
						label: __("Batalkan"),
						title: status === "Disetujui" ? __("Batalkan tuang tinta") : __("Batalkan permohonan"),
						confirmLabel: status === "Disetujui" ? __("Batalkan & kembalikan stok") : __("Batalkan permohonan"),
						placeholder: row.perlu_alasan ? __("Alasan pembatalan (wajib)") : __("Alasan (boleh dikosongkan)"),
						required: Boolean(row.perlu_alasan),
					}
				: null,
		}
	},

	opname_kanister(row) {
		const tinta = row.tinta || []
		return {
			title: __("Opname kanister"),
			time: waktuPosting(row),
			subject: row.brand || row.name,
			amountText: jumlahTinta(tinta),
			meta: gabung(row.diajukan_oleh, row.cabang),
			snippet: tinta.map((t) => `${shortName(t.item_name, row.brand)} ${angka(t.sisa_ml)} ml`).join(", "),
			chips: [],
			facts: facts(
				fact(__("Cabang"), row.cabang),
				fact(__("Diajukan oleh"), row.diajukan_oleh),
				fact(__("Waktu"), waktuLengkap(waktuPosting(row))),
				fact(__("No. dokumen"), row.name)
			),
			paragraphs: [],
			sections: [
				{
					title: __("Sisa di kanister"),
					lines: tinta.map((t) => ({ title: shortName(t.item_name, row.brand), right: `${angka(t.sisa_ml)} ml` })),
				},
			],
			fotos: row.foto || [],
			notice: row.alasan_tidak_bisa ? { text: row.alasan_tidak_bisa, tone: "danger" } : null,
			opname: Boolean(row.bisa_setujui),
			approve: row.bisa_setujui ? { label: __("Setujui") } : null,
			reject: row.bisa_setujui
				? {
						label: __("Tolak"),
						title: __("Tolak opname"),
						confirmLabel: __("Tolak opname"),
						placeholder: __("Alasan penolakan (wajib)"),
						required: true,
					}
				: null,
		}
	},

	batal_nota(row) {
		const nota = row.nota || []
		const total = nota.reduce((sum, n) => sum + Number(n.grand_total || 0), 0)
		const customer = nota[0]?.customer_name || row.name
		const lebih = nota.length > 1 ? __(" (+{0} nota)", [nota.length - 1]) : ""
		return {
			title: __("Batal nota"),
			time: row.creation,
			subject: `${customer}${lebih}`,
			amount: total,
			meta: gabung(row.kasir, row.cabang),
			snippet: row.alasan,
			chips: row.total_non_tunai > 0 ? [{ text: __("Ada uang transfer"), tone: "warn" }] : [],
			facts: facts(
				fact(__("Cabang"), row.cabang),
				fact(__("Kasir"), row.kasir),
				fact(__("Waktu"), waktuLengkap(row.creation)),
				fact(__("No. permohonan"), row.name),
				fact(__("Alasan"), row.alasan),
				fact(__("Tunai"), row.total_tunai ? rp(row.total_tunai) : ""),
				fact(__("Transfer (keuangan)"), row.total_non_tunai ? rp(row.total_non_tunai) : "")
			),
			paragraphs: row.keterangan ? [{ text: row.keterangan }] : [],
			sections: [
				{
					title: __("Nota"),
					lines: nota.map((n) => ({
						title: n.name,
						sub: gabung(n.company, n.customer_name),
						right: rp(n.grand_total),
					})),
				},
				{
					title: __("Barang"),
					lines: (row.barang || []).map((b) => ({
						title: b.item_name,
						sub: __("Terjual {0} {1}", [b.qty, b.uom]),
						right: __("Stok komputer {0} {1}", [b.stok_komputer, b.stock_uom]),
					})),
				},
			],
			fotos: row.foto || [],
			choice: Boolean(row.perlu_pilihan_dana),
			choiceAmount: rp(row.total_non_tunai),
			confirmApprove: {
				title: __("Batalkan nota {0}?", [nota.map((n) => n.name).join(", ")]),
				message: __("Nota dibatalkan dan stok dikembalikan. Ini tidak bisa diulang."),
				label: __("Ya, batalkan nota"),
			},
			approve: { label: __("Setujui & batalkan nota") },
			reject: {
				label: __("Tolak"),
				title: __("Tolak permohonan"),
				confirmLabel: __("Tolak permohonan"),
				placeholder: __("Alasan penolakan (wajib, diteruskan ke kasir)"),
				required: true,
			},
		}
	},

	tutup_so(row) {
		const orders = row.orders || []
		const barang = row.barang || []
		const total = orders.reduce((sum, o) => sum + Number(o.grand_total || 0), 0)
		const sisaDp = Number(row.sisa_uang_muka) || 0
		return {
			title: __("Tutup SO"),
			time: row.diajukan_pada,
			subject: row.customer_name || row.customer || row.kode_grup,
			amount: total,
			meta: gabung(row.diajukan_oleh, row.cabang),
			snippet: row.alasan,
			chips: sisaDp > 0 ? [{ text: __("Ada sisa uang muka"), tone: "warn" }] : [],
			facts: facts(
				fact(__("Kode pesanan"), row.kode_grup),
				fact(__("Cabang"), row.cabang),
				fact(__("Diajukan oleh"), row.diajukan_oleh),
				fact(__("Waktu"), waktuLengkap(row.diajukan_pada)),
				fact(__("Alasan"), row.alasan),
				fact(__("Sisa uang muka"), sisaDp > 0 ? rp(sisaDp) : "")
			),
			paragraphs: [
				{
					text: __(
						"Barang yang belum terkirim tidak akan dikirim lagi dan pesanan ditutup. Ini tidak bisa diulang."
					),
					tone: "muted",
				},
			],
			sections: [
				{
					title: __("Sales Order"),
					lines: orders.map((o) => ({ title: o.name, sub: o.company, right: rp(o.grand_total) })),
				},
				{
					title: __("Barang"),
					lines: barang.map((b) => ({
						title: b.item_name,
						sub: __("Pesan {0} · terkirim {1} {2}", [b.qty, b.terkirim, b.uom]),
						right: __("Sisa {0} {1}", [b.sisa, b.uom]),
					})),
				},
			],
			fotos: [],
			choice: Boolean(row.perlu_pilihan_dana),
			choiceAmount: rp(sisaDp),
			choiceLabel: __("Sisa uang muka pelanggan {0}", [rp(sisaDp)]),
			confirmApprove: {
				title: __("Tutup pesanan {0}?", [row.kode_grup]),
				message: __("Sisa barang tidak dikirim lagi dan pesanan ditutup. Ini tidak bisa diulang."),
				label: __("Ya, tutup pesanan"),
			},
			approve: { label: __("Setujui & tutup pesanan") },
			reject: {
				label: __("Tolak"),
				title: __("Tolak penutupan pesanan"),
				confirmLabel: __("Tolak penutupan"),
				placeholder: __("Alasan penolakan (wajib, diteruskan ke kasir)"),
				required: true,
			},
		}
	},

	// Tutup shift kasir: Omset, Total cash akhir, Non tunai, lalu rincian per metode yang bisa
	// dibuka. Semua angka dari sistem; kasir tidak menghitung uang, jadi tidak ada selisih.
	tutup_shift(row) {
		const k = ringkasTutupShift(row)
		return {
			title: __("Tutup shift"),
			time: row.diajukan_pada,
			subject: gabung(row.kasir_nama, row.pos_profile),
			amount: k.omset,
			meta: gabung(row.kasir_nama),
			snippet: __("Total cash akhir {0}", [rp(k.tunaiSistem)]),
			chips: row.cadangan ? [{ text: __("Penyetuju cadangan"), tone: "warn" }] : [],
			kartu: [
				{ key: "omset", label: __("Omset"), value: rp(k.omset), sub: k.perCompany("omset"), tone: "emphasis" },
				{ key: "cash", label: __("Total cash akhir"), value: rp(k.tunaiSistem), sub: __("Saldo awal shift {0}", [rp(k.saldoAwal)]), tone: "" },
				{ key: "nontunai", label: __("Non tunai"), value: rp(k.nonTunai), sub: k.perCompany("nonTunai"), tone: "" },
			],
			facts: facts(
				fact(__("Kasir"), row.kasir_nama),
				fact(__("Cabang"), row.pos_profile),
				fact(__("Diajukan"), waktuLengkap(row.diajukan_pada))
			),
			paragraphs: [
				{
					text: __(
						"Transaksi baru di shift ini membatalkan permohonan otomatis. Setelah disetujui, kasir yang menekan kirim."
					),
					tone: "muted",
				},
			],
			sections: [
				{
					title: __("Rincian per metode bayar"),
					collapsible: true,
					lines: (row.metode || []).map((m) => ({
						title: m.mode,
						sub: (m.company || []).map((c) => `${singkatCompany(c.company)} ${rp(c.nominal)}`).join(" · "),
						right: rp((m.company || []).reduce((sum, c) => sum + (Number(c.nominal) || 0), 0)),
					})),
				},
			],
			fotos: [],
			confirmApprove: {
				title: __("Setujui tutup shift {0}?", [row.kasir_nama || row.kasir]),
				message: __("Kasir bisa mengirim penutupan shift dengan angka ini."),
				label: __("Ya, setujui"),
			},
			approve: { label: __("Setujui") },
			reject: {
				label: __("Tolak"),
				title: __("Tolak tutup shift"),
				confirmLabel: __("Tolak tutup shift"),
				placeholder: __("Alasan (wajib, diteruskan ke kasir)"),
				required: true,
			},
		}
	},

	// Shift yang ditutup otomatis: hanya dibaca lalu ditandai sudah diperiksa.
	shift_otomatis(row) {
		const belum = row.belum_selesai || []
		return {
			title: __("Shift ditutup otomatis"),
			time: row.ditutup,
			subject: gabung(row.kasir_nama, row.pos_profile),
			amount: Number(row.omset) || 0,
			meta: gabung(row.kasir_nama),
			snippet: belum.length
				? __("{0} transaksi belum selesai", [belum.length])
				: __("Semua transaksi selesai"),
			chips: [],
			kartu: [
				{ key: "omset", label: __("Omset"), value: rp(row.omset), sub: "", tone: "emphasis" },
				{ key: "cash", label: __("Total cash"), value: rp(row.tunai), sub: "", tone: "" },
			],
			facts: facts(
				fact(__("Kasir"), row.kasir_nama),
				fact(__("Cabang"), row.pos_profile),
				fact(__("Dibuka"), waktuLengkap(row.dibuka)),
				fact(__("Ditutup"), waktuLengkap(row.ditutup))
			),
			sections: belum.length
				? [
						{
							title: __("Belum selesai (uang tunai {0})", [rp(row.tunai_belum_selesai)]),
							lines: belum.map((b) => ({
								title: b.pelanggan,
								sub: gabung((b.cara || []).join(", "), waktuLengkap(b.dibuat)),
								right: rp(b.total),
							})),
						},
					]
				: [],
			approve: { label: __("Sudah diperiksa") },
		}
	},

	dana_batal(row) {
		return {
			title: __("Uang transaksi batal"),
			time: row.creation,
			subject: row.customer_name || row.name,
			amount: Number(row.total) || 0,
			meta: gabung(row.kasir, row.cabang),
			snippet: __("Pilih uang dikembalikan atau dititip"),
			chips: [],
			facts: facts(
				fact(__("Cabang"), row.cabang),
				fact(__("Kasir"), row.kasir),
				fact(__("Waktu"), waktuLengkap(row.creation)),
				fact(__("Transaksi asal"), row.asal)
			),
			paragraphs: [
				{
					text: __(
						"Kasir membatalkan transaksi ini setelah treasury menerima transfernya. Uangnya sudah tercatat sebagai uang muka pelanggan; pilih apakah dikembalikan atau dititip."
					),
				},
				...(row.keterangan ? [{ text: row.keterangan, tone: "muted" }] : []),
			],
			sections: [
				{
					title: __("Uang yang diterima"),
					lines: (row.uang || []).map((u) => ({
						title: u.mode_of_payment,
						sub: u.company,
						right: rp(u.amount),
					})),
				},
			],
			fotos: [],
			choice: true,
			choiceAmount: rp(row.total),
			approve: { label: __("Simpan keputusan") },
			reject: null,
		}
	},

	referensi_dobel(row) {
		return {
			title: __("No. referensi dobel"),
			time: row.creation,
			subject: row.customer_name || row.name,
			amount: Number(row.total) || 0,
			meta: gabung(row.kasir, row.cabang),
			snippet: row.pesan,
			chips: [{ text: __("Perlu dicek"), tone: "warn" }],
			facts: facts(
				fact(__("Cabang"), row.cabang),
				fact(__("Kasir"), row.kasir),
				fact(__("Waktu"), waktuLengkap(row.creation)),
				fact(__("Dokumen"), (row.dokumen || []).join(", ")),
				fact(__("No. referensi"), row.no_referensi),
				fact(__("Transfer sebelumnya"), gabung(row.transfer_lama, row.status_lama))
			),
			paragraphs: [
				{ text: row.pesan },
				...(row.catatan_kasir ? [{ text: __("Catatan kasir: {0}", [row.catatan_kasir]), tone: "muted" }] : []),
			],
			sections: [],
			fotos: [],
			approve: { label: __("Setujui") },
			reject: {
				label: __("Tolak"),
				title: __("Tolak transfer"),
				confirmLabel: __("Tolak transfer"),
				placeholder: __("Alasan penolakan (dibaca kasir, boleh diteruskan ke customer)"),
				required: true,
			},
		}
	},

	approval_penjualan(row) {
		const preview = row.item_preview || []
		const sisa = sisaWaktu(row)
		const lain = (row.item_count || 0) - preview.length
		const ganda = peringatanNotaGanda(row.nota_serupa)
		return {
			notice: ganda ? { text: ganda, tone: "warn" } : null,
			confirmApprove: ganda
				? { title: __("Tetap setujui?"), message: ganda, label: __("Tetap setujui"), cancelLabel: __("Kembali") }
				: null,
			title: judulPenjualan(row),
			time: row.creation,
			subject: row.customer || row.sales_docname,
			amount: Number(row.grand_total) || 0,
			meta: gabung(row.requested_by_name ? `${row.requested_by_name}${row.requested_by_role ? ` (${row.requested_by_role})` : ""}` : "", row.cabang),
			snippet: gabung(
				Number(row.max_discount_percent) > 0
					? __("Diskon tertinggi {0}", [persen(row.max_discount_percent)])
					: "",
				__("{0} barang", [row.item_count ?? preview.length])
			),
			chips: [
				...(ganda ? [{ text: __("Mungkin nota ganda"), tone: "danger" }] : []),
				...(sisa.text ? [{ text: sisa.text, tone: sisa.expired ? "danger" : "warn" }] : []),
			],
			facts: facts(
				fact(__("Nota"), row.sales_docname),
				fact(__("Cabang"), row.cabang),
				fact(
					__("Diajukan oleh"),
					row.requested_by_name ? `${row.requested_by_name}${row.requested_by_role ? ` (${row.requested_by_role})` : ""}` : ""
				),
				fact(__("Waktu"), waktuLengkap(row.creation)),
				fact(__("Sisa waktu"), sisa.text),
				fact(__("Diskon tertinggi"), persen(row.max_discount_percent)),
				fact(__("Total"), rp(row.grand_total))
			),
			paragraphs: [],
			sections: [
				{
					title: __("Barang"),
					lines: [
						...preview.map((b) => ({ title: b.item_name || b.item_code, sub: `${b.qty} ${b.uom}`, note: otherBranchNote(b) })),
						...(lain > 0 ? [{ title: __("+{0} barang lain", [lain]), tone: "muted" }] : []),
					],
				},
			],
			fotos: [],
			rincian: true,
			approve: { label: __("Setujui") },
			reject: {
				label: __("Tolak"),
				title: __("Tolak penjualan"),
				confirmLabel: __("Tolak penjualan"),
				placeholder: __("Alasan penolakan (wajib, diteruskan ke kasir)"),
				required: true,
			},
		}
	},
}

function judulPenjualan(row) {
	const diskon = Number(row.max_discount_percent) > 0
	if (!Number(row.jumlah_cabang_lain)) return __("Diskon perlu persetujuan")
	return diskon
		? __("Diskon dan ambil dari cabang lain")
		: __("Ambil dari cabang lain, stok sendiri cukup")
}

// POS invoices are only held for the reservation time; afterwards they cannot be approved.
export function sisaWaktu(row) {
	if (row.seconds_left === null || row.seconds_left === undefined) return { text: "", expired: false }
	const menit = Math.ceil(row.seconds_left / 60)
	return menit > 0 ? { text: __("Sisa {0} menit", [menit]), expired: false } : { text: __("Waktu habis"), expired: true }
}

// Price lines loaded from get_request_detail, replacing the preview in the detail sheet.
export function rincianLines(items) {
	return (items || []).map((r) => ({
		title: r.item_name || r.item_code,
		sub: __("{0} {1} · normal {2}, jual {3}", [r.qty, r.uom, rp(r.sell_price), rp(r.rate)]),
		right: persen(r.discount_percent),
		tone: Number(r.discount_percent) > 0 ? "danger" : "muted",
		note: otherBranchNote(r) || r.reason || r.price_list || "",
	}))
}

export const JENIS_KEYS = Object.keys(MODELS)

// Unknown jenis or a sparse row never throws: the card falls back to name + empty strings.
export function buildCard(jenis, row) {
	const make = MODELS[jenis]
	const safe = row || {}
	const base = make ? make(safe) : { title: jenis, subject: safe.name || "" }
	return {
		id: safe.name,
		jenis,
		time: "",
		subject: "",
		amount: null,
		amountText: "",
		meta: "",
		snippet: "",
		chips: [],
		kartu: [],
		facts: [],
		paragraphs: [],
		sections: [],
		fotos: [],
		notice: null,
		choice: false,
		confirmApprove: null,
		rincian: false,
		opname: false,
		approve: null,
		reject: null,
		...base,
		row: safe,
	}
}
