/**
 * Kepala Toko / Wakil: ready goods are saved as a pesanan (POS Order), goods the whole
 * territory cannot supply as a Sales Order, and a cart holding both cannot be saved.
 */

function say(text, args = []) {
	const translated = typeof __ === "function" ? __(text, args) : text;
	return translated.replace(/\{(\d+)\}/g, (match, index) => args[index] ?? match);
}

const qtyText = (n) => String(Math.round(n * 1000) / 1000).replace(".", ",");

const shortNames = (rows) =>
	rows
		.map((row) =>
			say("{0} (stok {1} {3}, diminta {2})", [
				row.item_name,
				qtyText(row.available),
				qtyText(row.requested),
				row.uom,
			]).replace(/ ,/g, ",")
		)
		.join(", ");

/** "pesanan" (also an empty cart), "so" or "campuran" from `classifyCart`. */
export function ktRouteOf({ ready, kurang }) {
	if (!kurang.length) return "pesanan";
	return ready.length ? "campuran" : "so";
}

/** Why the cart is a Sales Order or cannot be saved, [] for a pesanan. */
export function ktNotes({ ready, kurang }) {
	if (!kurang.length) return [];
	if (!ready.length) {
		return [
			say(
				"Stok tidak cukup: {0}. Karena itu disimpan sebagai Sales Order atas nama pelanggan terdaftar; pembayaran di kasir.",
				[shortNames(kurang)]
			),
		];
	}
	return [
		say("Keranjang berisi barang ready dan barang tanpa stok, jadi belum bisa disimpan."),
		say("Barang ready disimpan terpisah sebagai pesanan: {0}.", [
			ready.map((row) => row.item_name).join(", "),
		]),
		say("Barang tanpa stok disimpan terpisah sebagai Sales Order: {0}.", [shortNames(kurang)]),
		say("Hapus salah satu kelompok dari keranjang, simpan, lalu buat lagi untuk yang lain."),
	];
}

/**
 * Where the save dialog's answer goes. `delivery` was filled for the route the dialog
 * showed (only a Sales Order asks a delivery date): "berubah" when the stock moved the
 * cart to the other route meanwhile, so nothing is converted silently.
 */
export function saveRoute({ kepalaToko, route, delivery }) {
	if (!kepalaToko) return "pesanan";
	if (route === "campuran") return "campuran";
	const askedDate = Boolean(delivery?.delivery_date);
	if (askedDate !== (route === "so")) return "berubah";
	return route;
}
