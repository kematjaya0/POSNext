/**
 * Kalimat keterangan nota yang dibatalkan di riwayat kasir, dari nextend.batal_nota.keterangan_nota.
 * Disusun supaya kasir bisa meneruskannya ke customer.
 */

export function teksAlasanBatal(ket) {
	if (!ket) return "";
	const alasan = ket.keterangan ? `${ket.alasan}: ${ket.keterangan}` : ket.alasan;
	return __("Dibatalkan, alasan: {0}", [alasan || "-"]);
}

export function teksPenyetujuBatal(ket) {
	if (!ket) return "";
	const waktu = ket.disetujui_pada
		? new Date(ket.disetujui_pada.replace(" ", "T")).toLocaleString("id-ID", {
				day: "numeric",
				month: "short",
				year: "numeric",
				hour: "2-digit",
				minute: "2-digit",
			})
		: "";
	const siapa = ket.disetujui_oleh || "-";
	return waktu
		? __("Disetujui {0} pada {1}", [siapa, waktu])
		: __("Disetujui {0}", [siapa]);
}
