/**
 * Angka ketikan format Indonesia untuk isian ml dan HPP (Opname Kanister):
 * titik = pemisah ribuan, koma = desimal. "1.250" = seribu dua ratus lima puluh,
 * "12,5" = dua belas setengah.
 *
 * Sengaja ketat: titik yang bukan pemisah ribuan ("12.5") ditolak dengan saran,
 * bukan ditebak, karena salah baca "1.250" sebagai 1,25 ml diam-diam membuat
 * kehilangan tinta palsu.
 */

const RIBUAN = /^\d{1,3}(\.\d{3})+$/;
const BULAT = /^\d+$/;

/**
 * @returns {{ nilai: number|null, error: string }} nilai null = kosong atau tidak terbaca;
 * error kosong = boleh dipakai.
 */
export function parseAngkaId(text) {
	if (typeof text === "number") {
		return Number.isFinite(text) && text >= 0
			? { nilai: text, error: "" }
			: { nilai: null, error: __("Angka tidak boleh minus.") };
	}
	const teks = String(text ?? "").trim();
	if (!teks) return { nilai: null, error: "" };
	if (teks.startsWith("-")) return { nilai: null, error: __("Angka tidak boleh minus.") };

	const bagian = teks.split(",");
	if (bagian.length > 2) return { nilai: null, error: __("Koma hanya boleh satu, untuk desimal.") };
	const [utuh, desimal] = bagian;
	if (desimal !== undefined && !BULAT.test(desimal)) {
		return { nilai: null, error: __("Tulis desimal setelah koma, mis. 12,5.") };
	}
	let angkaUtuh;
	if (BULAT.test(utuh)) angkaUtuh = utuh;
	else if (RIBUAN.test(utuh)) angkaUtuh = utuh.replace(/\./g, "");
	else if (/^\d+\.\d+$/.test(utuh) && desimal === undefined) {
		return { nilai: null, error: __("Pakai koma untuk desimal, mis. 12,5. Titik hanya untuk ribuan, mis. 1.250.") };
	} else {
		return { nilai: null, error: __("Bukan angka. Contoh: 120, 12,5, atau 1.250.") };
	}
	return { nilai: Number(desimal === undefined ? angkaUtuh : `${angkaUtuh}.${desimal}`), error: "" };
}

/** Angka untuk isian awal, dalam format yang dibaca parseAngkaId: 1250.5 -> "1.250,5". */
export function formatAngkaId(nilai) {
	if (nilai === null || nilai === undefined || nilai === "") return "";
	return Number(nilai).toLocaleString("id-ID", { maximumFractionDigits: 9, useGrouping: true });
}

/**
 * Rupiah untuk ditampilkan ke kasir, format Indonesia tanpa sen: 1250000 -> "Rp 1.250.000".
 * Dipakai komponen cek pembayaran (CekBayarDialog, TransaksiMenungguDialog, DanaBatalDaftar)
 * supaya nominal yang dibacakan ke customer sama dengan di aplikasi bank.
 */
export function formatRupiah(nilai) {
	const angka = Number(nilai) || 0;
	const teks = `Rp ${Math.abs(angka).toLocaleString("id-ID", { maximumFractionDigits: 0 })}`;
	return angka < 0 ? `-${teks}` : teks;
}
