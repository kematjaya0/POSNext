/**
 * Calendar dates for the POS. `toISOString()` is UTC: in WIB (UTC+7) it still says
 * "yesterday" between 00:00 and 07:00, so a Sales Order saved then got a delivery date
 * before the server's own transaction date. Everything here uses the device's local date,
 * which is the same day the server (Asia/Jakarta) works with.
 */

const pad = (n) => String(n).padStart(2, "0");

/** Local calendar date as "YYYY-MM-DD" (what <input type="date"> and the API use). */
export function localIso(date = new Date()) {
	return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/** Local clock time as "HH:MM" for transfer inputs. */
export function localTime(date = new Date()) {
	return `${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

/** "2026-12-19" -> "19-12-2026" (as the cashier reads it); "" for anything else. */
export function tanggalId(iso) {
	const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso || "");
	return m ? `${m[3]}-${m[2]}-${m[1]}` : "";
}

const HARI = ["Minggu", "Senin", "Selasa", "Rabu", "Kamis", "Jumat", "Sabtu"];
const BULAN = [
	"Januari",
	"Februari",
	"Maret",
	"April",
	"Mei",
	"Juni",
	"Juli",
	"Agustus",
	"September",
	"Oktober",
	"November",
	"Desember",
];

/** "2026-12-20" -> "Minggu, 20 Desember 2026"; "" for anything else. */
export function tanggalPanjang(iso) {
	const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso || "");
	if (!m) return "";
	const date = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
	if (Number.isNaN(date.getTime()) || date.getDate() !== Number(m[3])) return "";
	return `${HARI[date.getDay()]}, ${date.getDate()} ${BULAN[date.getMonth()]} ${date.getFullYear()}`;
}
