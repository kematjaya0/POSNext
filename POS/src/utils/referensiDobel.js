/**
 * No. referensi transfer yang sudah pernah dipakai (nextend.referensi_dobel, plan 2026-12-08 D4).
 * Server mencari duplikatnya; di sini hanya menyusun peringatan dan isian konfirmasi kasir.
 */

/** Sama dengan normalisasi server: spasi, tanda baca, besar/kecil huruf tidak membedakan. */
export const normalisasiReferensi = (text) => String(text ?? "").replace(/[^0-9A-Za-z]/g, "").toUpperCase();

/**
 * Cek ke server sebelum transaksi disimpan. Mengembalikan peringatan ({ dobel, pesan, ... })
 * atau null bila aman, referensi kosong, atau kasir sudah mengonfirmasi referensi yang sama.
 * Gagal menghubungi server = lanjut: server tetap menolak tanpa konfirmasi.
 */
export async function periksaReferensi(call, { mode, referensi, terkonfirmasi, kunci = null, company }) {
	const norm = normalisasiReferensi(referensi);
	if (!norm || !mode || terkonfirmasi?.ref === norm) return null;
	try {
		const hasil = await call("nextend.referensi_dobel.cek_referensi", {
			mode_of_payment: mode,
			referensi: String(referensi).trim(),
			kunci,
			...(company ? { company } : {}),
		});
		return hasil?.dobel ? hasil : null;
	} catch {
		return null;
	}
}

/** Kolom `nextend_transfer_dobel_*` yang dikirim ke server setelah kasir mengonfirmasi. */
export function payloadDobel(terkonfirmasi, referensi) {
	if (!terkonfirmasi || terkonfirmasi.ref !== normalisasiReferensi(referensi)) return {};
	return {
		nextend_transfer_dobel_ok: 1,
		nextend_transfer_dobel_catatan: terkonfirmasi.catatan || "",
	};
}
