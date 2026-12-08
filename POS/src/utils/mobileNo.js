/**
 * Normalisasi nomor HP dengan aturan yang sama persis dengan
 * `nextend.cicilan.normalize_mobile`: hanya angka, tanpa kode negara, selalu
 * 08xx. Dipakai untuk nilai yang dikirim ke server dan untuk cek nomor ganda,
 * supaya JS dan Python tidak beda aturan (lihat mobileNo.spec.js).
 */

export function normalizeMobile(value) {
	const digits = String(value ?? "").replace(/\D/g, "").replace(/^0+/, "");
	const withoutCountry = digits.startsWith("62")
		? digits.slice(2).replace(/^0+/, "")
		: digits;
	return withoutCountry ? `0${withoutCountry}` : "";
}
