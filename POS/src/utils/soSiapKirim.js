/**
 * SO Siap Kirim (nextend.penjualan_grup.siap_kirim): group Sales Orders whose
 * goods are reserved and can be delivered. Pure helpers for the menu and dialog.
 */

export const SIAP = "Siap kirim";
export const SEBAGIAN = "Bisa kirim sebagian";
export const EVENT = "nextend_so_siap_kirim";

/** "hari ini", "1 hari", "5 hari". */
export function lamaText(hari) {
	const n = Number(hari || 0);
	return n < 1 ? __("sejak hari ini") : __("{0} hari", [n]);
}

export function badgeStatus(status) {
	return status === SIAP ? "bg-green-100 text-green-800" : "bg-amber-100 text-amber-800";
}

/** "2 Pail (dari 5)" for a partly ready line, "5 Pail" when all of it is ready. */
export function barangText(b) {
	const siap = Number(b.qty_siap || 0);
	const sisa = Number(b.qty_sisa || 0);
	const qty = siap < sisa ? __("{0} {1} dari {2}", [siap, b.uom, sisa]) : `${siap} ${b.uom}`;
	return `${b.item_name || b.item_code}: ${qty}`;
}

/** Why "Kirim" is disabled, or null. Delivery is the cashier's job (SPG cannot take money). */
export function kirimTerkunci({ spgMode = false, offline = false } = {}) {
	if (spgMode) return __("Pengiriman dibuat kasir. Beri tahu kasir bahwa pesanan ini siap dikirim.");
	if (offline) return __("POS sedang offline. Pengiriman butuh internet.");
	return null;
}

/** Toast text when the count rose since the last load, else null. */
export function kabarBaru(sebelum, sesudah) {
	if (sebelum === null || sebelum === undefined) return null;
	if (sesudah <= sebelum) return null;
	return __("Pesanan siap dikirim bertambah: sekarang {0}. Buka menu SO Siap Kirim.", [sesudah]);
}
