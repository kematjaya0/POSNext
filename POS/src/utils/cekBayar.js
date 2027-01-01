/**
 * nextend cek bayar: a sale paid by a mode treasury must check (Transfer) stays a
 * draft until treasury accepts the money (nextend/cek_bayar.py). These helpers read
 * the server's response shape (`respons` in that module) for the POS dialogs.
 */

export const CEK_METHOD = "nextend.cek_bayar";
export const TRANSFER_DITERIMA_EVENT = "nextend_transfer_diterima";
export const TRANSFER_DITOLAK_EVENT = "nextend_transfer_ditolak";

/** The few states a cashier sees, worst first. */
export const KEADAAN = {
	// Held by price approval (nextend Sales Approval Request); these come before treasury.
	harga_ditolak: { label: "Harga ditolak", badge: "bg-red-100 text-red-800" },
	persetujuan_harga: { label: "Menunggu persetujuan harga", badge: "bg-amber-100 text-amber-800" },
	ditolak: { label: "Ditolak", badge: "bg-red-100 text-red-800" },
	gagal_terbit: { label: "Gagal terbit", badge: "bg-orange-100 text-orange-800" },
	menunggu: { label: "Menunggu", badge: "bg-amber-100 text-amber-800" },
	// Accepted while other rows of the same transaction still wait (nextend: one row per transfer).
	diterima: { label: "Diterima", badge: "bg-green-100 text-green-800" },
	terbit: { label: "Terbit", badge: "bg-green-100 text-green-800" },
};

/**
 * What is held (server `jenis`): a nota, a Sales Order group with its down payment
 * (pesanan), or a payment of open bills / extra down payment (pelunasan, Payment Entry).
 * Texts are translated where they are shown.
 */
export const JENIS = {
	nota: { dokumen: "Nota", total: "Total belanja", cetak: "Cetak nota" },
	pesanan: { dokumen: "Pesanan", total: "Total pesanan", cetak: "Cetak pesanan" },
	pelunasan: { dokumen: "Pembayaran", total: "Total pembayaran", cetak: "Cetak nota" },
	// Delivery nota of a Sales Order group, paid by a mode treasury checks.
	pengiriman: { dokumen: "Nota pengiriman", total: "Total nota", cetak: "Cetak nota" },
};

const JENIS_DOCTYPE = { "Sales Order": "pesanan", "Payment Entry": "pelunasan" };

export function jenisOf(info) {
	return info?.jenis || JENIS_DOCTYPE[info?.doctype] || "nota";
}

/** Doctype the cashier endpoints need for this transaction (default: nota). */
export function doctypeOf(info) {
	return info?.doctype || "Sales Invoice";
}

/**
 * What can be printed once issued: the notas themselves, the orders, or for a
 * payment the notas it settled. {doctype, names}; names empty = nothing to print.
 */
export function cetakan(info) {
	const jenis = jenisOf(info);
	if (jenis === "pelunasan") {
		const names = (info?.tagihan || []).filter((t) => t.doctype === "Sales Invoice").map((t) => t.name);
		return { doctype: "Sales Invoice", names: [...new Set(names)] };
	}
	return { doctype: doctypeOf(info), names: invoiceNames(info) };
}

/**
 * Rules for a replacement payment, from the server's ganti_cara_bayar:
 * nota - at least what was paid, several modes allowed;
 * pesanan - one mode, paid in full (the order total);
 * pelunasan - one mode, exactly the same amount (the bills paid stay the same).
 */
export function gantiAturan(info) {
	const dibayar = Number(info?.dibayar) || Number(info?.grand_total) || 0;
	switch (jenisOf(info)) {
		case "pesanan":
			return {
				min: Number(info?.dp_minimal) || 0,
				max: Number(info?.grand_total) || null,
				satuCara: true,
				awal: dibayar,
			};
		case "pelunasan":
			return { min: dibayar, exact: dibayar, satuCara: true, awal: dibayar };
		default:
			return { min: dibayar, awal: dibayar };
	}
}

/** "ditolak" | "gagal_terbit" | "menunggu" | "terbit" for a response. */
export function keadaanOf(info) {
	if (!info) return "menunggu";
	if (info.status === "terbit") return "terbit";
	return info.keadaan || "menunggu";
}

/** Held (or refused) by price approval, not by treasury. */
export function tahanHarga(info) {
	return ["persetujuan_harga", "harga_ditolak"].includes(info?.keadaan);
}

/** Money the cashier must give back after a refused price, null when none was taken. */
export function kembalikanUangText(info, format = (v) => String(v)) {
	const p = info?.persetujuan;
	// Money treasury already accepted is handled by batalDiterimaText.
	if (!(p?.uang > 0) || uangDiterima(info) > 0) return null;
	return p.cara
		? __("Kembalikan uang pelanggan {0} ({1}), lalu tekan Batalkan.", [format(p.uang), p.cara])
		: __("Kembalikan uang pelanggan {0}, lalu tekan Batalkan.", [format(p.uang)]);
}

export function rekeningText(rekening) {
	if (!rekening) return "";
	return [rekening.bank, rekening.nomor, rekening.atas_nama && __("a.n. {0}", [rekening.atas_nama])]
		.filter(Boolean)
		.join(" · ");
}

/** What the cashier has to do about a transaction that still blocks closing the shift. */
export function tindakanTutup(info) {
	switch (keadaanOf(info)) {
		case "persetujuan_harga":
			return __("Kirim ulang atau batalkan");
		case "harga_ditolak":
			return __("Kembalikan uang pelanggan, lalu batalkan");
		case "ditolak":
			return jenisOf(info) === "pengiriman"
				? __("Batalkan, lalu kirim ulang dengan cara bayar lain")
				: __("Ganti pembayaran atau batalkan");
		case "gagal_terbit":
			return __("Terbitkan ulang, atau batalkan");
		default:
			return (info?.cek || []).some((c) => c.menunggu_kepala)
				? __("Minta persetujuan Kepala Toko, lalu tunggu treasury")
				: __("Tunggu treasury mengecek, atau batalkan");
	}
}

/** One line per transfer: "TRF-1: Ditolak (reason)". */
export function transferTutup(info) {
	if (info?.keadaan === "persetujuan_harga") return [__("Menunggu {0}", [info.persetujuan?.role])];
	if (info?.keadaan === "harga_ditolak")
		return [__("Alasan: {0}", [info.persetujuan?.alasan || __("tanpa alasan")])];
	return (info?.cek || []).map((c) => {
		const alasan = c.keadaan === "gagal_terbit" ? info.gagal_terbit : c.alasan;
		const status = KEADAAN[c.keadaan]?.label;
		return `${c.transfer}: ${status ? __(status) : c.status || ""}${alasan ? ` (${alasan})` : ""}`;
	});
}

/** "baru saja", "12 menit", "2 jam 5 menit", "3 hari" since a server datetime. */
export function lamaMenunggu(sejak, now = Date.now()) {
	if (!sejak) return "";
	const start = new Date(String(sejak).replace(" ", "T")).getTime();
	if (Number.isNaN(start)) return "";
	const menit = Math.max(0, Math.floor((now - start) / 60000));
	if (menit < 1) return __("baru saja");
	if (menit < 60) return __("{0} menit", [menit]);
	const jam = Math.floor(menit / 60);
	if (jam < 24) return menit % 60 ? __("{0} jam {1} menit", [jam, menit % 60]) : __("{0} jam", [jam]);
	return __("{0} hari", [Math.floor(jam / 24)]);
}

/** Oldest check of the sale: how long the customer has been waiting. */
export function sejakPaling(info) {
	return (info?.cek || [])
		.map((c) => c.sejak)
		.filter(Boolean)
		.sort()[0];
}

/** Every Sales Invoice name of the sale (PT/CV split keeps one per company). */
export function invoiceNames(info) {
	const names = (info?.invoices || []).map((i) => i.name);
	return names.length ? names : info?.name ? [info.name] : [];
}

/** Does a realtime payload ({transfer, invoices}) concern this sale? */
export function eventMenyangkut(info, payload) {
	if (!info || !payload) return false;
	const names = new Set(invoiceNames(info));
	if ((payload.invoices || []).some((n) => names.has(n))) return true;
	return (info.cek || []).some((c) => c.transfer && c.transfer === payload.transfer);
}

/**
 * Why the payment of this sale cannot be replaced (yet), null when it can.
 * The server replaces the payment of the whole sale (PT and CV) only once treasury
 * rejected every transfer in it (ganti_cara_bayar).
 */
export function gantiTerkunci(info, format = (v) => String(v)) {
	// The server never replaces a delivery's payment (ganti_cara_bayar): cancel, then deliver again.
	if (jenisOf(info) === "pengiriman")
		return __(
			"Pembayaran nota pengiriman tidak bisa diganti. Batalkan transaksi ini, lalu buat pengiriman lagi dari menu Sales Order dengan cara bayar lain."
		);
	const cek = info?.cek || [];
	// A numbered row is replaced on its own, whatever the state of the other transfers.
	if (cek.some((c) => bisaGantiBaris(info, c))) return null;
	if (!cek.some((c) => c.keadaan === "ditolak")) return __("Tidak ada transfer yang ditolak.");
	const lain = cek.filter((c) => c.keadaan !== "ditolak");
	if (!lain.length) return null;
	return __(
		"Transfer {0} lainnya di transaksi ini belum ditolak treasury. Cara bayar baru bisa diganti setelah semua transfernya diputuskan; kalau customer tidak jadi beli, batalkan transaksinya.",
		[lain.map((c) => format(c.nominal)).join(", ")]
	);
}

/**
 * Why a replacement payment cannot be sent yet, null when it can.
 * `aturan` is gantiAturan(info), or just the minimum (a nota: no less than the
 * customer already paid). The server checks the same (ganti_cara_bayar).
 */
export function gantiBlockReason(rows, aturan, format = (v) => String(v)) {
	const rule = typeof aturan === "object" && aturan ? aturan : { min: Number(aturan) || 0 };
	const round = (v) => Math.round(v * 100) / 100;
	const filled = (rows || []).filter((r) => r.mode_of_payment && Number(r.amount) > 0);
	if (!filled.length) return __("Pilih cara bayar dan isi nominalnya.");
	if ((rows || []).some((r) => Number(r.amount) > 0 && !r.mode_of_payment)) {
		return __("Ada nominal tanpa cara bayar. Pilih cara bayarnya atau hapus barisnya.");
	}
	if (rule.satuCara && new Set(filled.map((r) => r.mode_of_payment)).size > 1) {
		return __("Pembayaran ini hanya bisa dengan satu cara bayar. Hapus salah satu barisnya.");
	}
	const total = round(filled.reduce((sum, r) => sum + Number(r.amount), 0));
	if (rule.exact != null && Math.abs(total - rule.exact) > 0.005) {
		return __(
			"Nominal harus sama dengan pembayaran sebelumnya, {0}. Kalau nominalnya berbeda, batalkan transaksi ini lalu catat ulang.",
			[format(rule.exact)]
		);
	}
	if (rule.max != null && total - rule.max > 0.005) {
		return __("Pembayaran {0} melebihi total pesanan {1}.", [format(total), format(rule.max)]);
	}
	const kurang = round((Number(rule.min) || 0) - total);
	if (kurang > 0.005) {
		if (rule.max != null) {
			return __("Kurang {0}: pesanan wajib dibayar lunas {1}.", [format(kurang), format(rule.min)]);
		}
		return __(
			"Kurang {0}: pembayaran baru minimal {1}, sama dengan yang dibayar customer sebelumnya.",
			[format(kurang), format(rule.min)]
		);
	}
	return null;
}

/**
 * A new Sales Order must be paid in full (plan 2026-12-16): the order total, PT and CV
 * together, tax included. {minimal, kurang, reason}; reason is null once paid in full.
 * The server checks it again.
 */
export function bayarLunas(total, dibayar, format = (v) => String(v)) {
	const round = (v) => Math.round(v * 100) / 100;
	const minimal = round(Number(total) || 0);
	const kurang = round(minimal - (Number(dibayar) || 0));
	if (kurang <= 0.005) return { minimal, kurang: 0, reason: null };
	return {
		minimal,
		kurang,
		reason: __("Pesanan wajib dibayar lunas: total {0}, diterima {1}, kurang {2}.", [
			format(minimal),
			format(Number(dibayar) || 0),
			format(kurang),
		]),
	};
}

/** Perlu-cek modes are hidden while offline (D8): treasury cannot check a sale that does not reach the server. */
export function modeTersedia(methods, perluCek, isOffline) {
	if (!isOffline) return methods || [];
	const hidden = new Set(perluCek || []);
	return (methods || []).filter((m) => !hidden.has(m.mode_of_payment));
}

/** Reason a payment cannot finish offline, null when it can. */
export function offlineBlockReason(entries, perluCek, isOffline) {
	if (!isOffline) return null;
	const hidden = new Set(perluCek || []);
	const used = [
		...new Set(
			(entries || [])
				.filter((e) => hidden.has(e.mode_of_payment) && (e.amount || 0) > 0)
				.map((e) => e.mode_of_payment)
		),
	];
	if (!used.length) return null;
	return __(
		"{0} tidak bisa dipakai saat offline: treasury harus mengecek uangnya dulu sebelum nota terbit. Hapus pembayaran ini dan pakai tunai/QRIS, atau tunggu internet kembali.",
		[used.join(", ")]
	);
}

/** Confirmation asked before a held sale is cancelled. */
export function batalText(info) {
	// Harga disetujui tetapi belum terbit: uang pelanggan masih di kasir.
	if (info?.keadaan === "gagal_terbit" && !info.cek?.length)
		return __("Batalkan transaksi ini? Nota draftnya dihapus. Kembalikan uang pelanggan.");
	switch (jenisOf(info)) {
		case "pesanan":
			return __("Batalkan pesanan ini? Pesanan draftnya dihapus.");
		case "pelunasan":
			return __("Batalkan pembayaran ini? Tagihannya kembali belum dibayar.");
		case "pengiriman":
			return __(
				"Batalkan pengiriman ini? Nota draft dan pembayarannya dihapus; barangnya tetap disisihkan untuk pesanan."
			);
		default:
			return __("Batalkan transaksi ini? Nota draftnya dihapus dan barang tidak jadi dijual.");
	}
}

/** Money of this sale treasury already accepted (status Diterima), 0 when none. */
export function uangDiterima(info) {
	return (info?.cek || [])
		.filter((c) => c.status === "Diterima")
		.reduce((sum, c) => sum + (Number(c.nominal) || 0), 0);
}

/**
 * Extra sentence for the cancel confirmation when treasury already accepted part of the
 * money (nextend Fase 7): the draft is removed, the money becomes the customer's advance,
 * and the store head chooses to refund it or keep it as the customer's balance.
 * null when nothing was accepted.
 */
export function batalDiterimaText(info, format = (v) => String(v)) {
	const uang = uangDiterima(info);
	if (uang <= 0) return null;
	return __(
		"Uang transfer {0} sudah diterima treasury, jadi tidak hilang: uangnya dicatat sebagai uang muka customer, lalu Kepala Toko memilih dikembalikan ke rekening customer atau dititip sebagai saldo belanja berikutnya. Sampaikan ke customer bahwa keputusannya menyusul.",
		[format(uang)]
	);
}

/** "1 dari 2 transfer diterima" (server text), shown while a transaction has several transfers. */
export function progresText(info) {
	const p = info?.progres;
	if (!p || !(p.total > 1)) return "";
	return p.teks || __("{0} dari {1} transfer diterima", [p.diterima, p.total]);
}

/**
 * Can this one rejected row be replaced on its own? The server numbers every physical
 * transfer (`urutan`); rows without a number are old records and use the whole-payment flow.
 * Deliveries never: cancel and deliver again.
 */
export function bisaGantiBaris(info, cek) {
	return (
		jenisOf(info) !== "pengiriman" &&
		jenisOf(info) !== "pelunasan" &&
		cek?.keadaan === "ditolak" &&
		Number(cek?.urutan) > 0
	);
}
