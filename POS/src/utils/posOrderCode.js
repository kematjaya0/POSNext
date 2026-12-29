/**
 * Recognise an SPG order (nextend POS Order) in scanned or typed input.
 *
 * The order slip's QR holds only the order code, loaded from the server. Slips
 * printed before that hold the whole order as compact JSON, which is still read
 * (and loaded offline). A barcode scanner types either into the search field.
 */

const ORDER_NAME = /^SPO-\d{6}-\d+$/i;
// Group code printed on the slip: one SPG cart split into a PT and a CV order
const GROUP_CODE = /^SPG-\d{6}-\d+$/i;

// A complete code: the series always has at least 4 digits. Scanners may send another sign
// (or none) for the hyphen, depending on the keyboard layout, and a "]Q1" symbology prefix.
const TYPED_CODE = /^(?:\]Q\d)?(SPG|SPO)[^A-Z0-9]*(\d{6})[^A-Z0-9]*(\d{4,})$/i;

/** "SPG-261229-0001" for a complete order code, whatever separates its parts; else "". */
export function completeOrderCode(text) {
	const match = TYPED_CODE.exec((text || "").trim());
	return match ? `${match[1].toUpperCase()}-${match[2]}-${match[3]}` : "";
}

/**
 * @param {string} text - Scanned barcode / typed search text
 * @returns {{ name: string, payload: Object|null } | null}
 */
export function parsePosOrderCode(text) {
	const complete = completeOrderCode(text);
	if (complete) return { name: complete, payload: null };
	// A code read out loud or typed on a phone may come with spaces instead of hyphens
	const value = (text || "").trim().replace(/^(SPG|SPO)[\s_-]+(\d{6})[\s_-]+(\d+)$/i, "$1-$2-$3");
	if (ORDER_NAME.test(value) || GROUP_CODE.test(value)) {
		return { name: value.toUpperCase(), payload: null };
	}
	if (!value.startsWith("{")) return null;

	try {
		const payload = JSON.parse(value);
		if (payload?.v === 1 && ORDER_NAME.test(payload.o || "") && Array.isArray(payload.i)) {
			return { name: payload.g || payload.o, payload };
		}
	} catch {
		// Damaged JSON (scanner keyboard layout changed quotes etc.): fall back to the codes inside
		const group = value.match(/SPG-\d{6}-\d+/i);
		const order = value.match(/SPO-\d{6}-\d+/i);
		const code = group || order;
		if (code) return { name: code[0].toUpperCase(), payload: null };
	}
	return null;
}

/**
 * Expand a QR payload into the shape of a POS Order (as returned by
 * nextend.pos_order.get_order). Row columns follow build_qr_payload; trailing
 * empty columns are omitted there. `k` is the address of an order the SPG
 * marked Dikirim, `kc` the note for the driver, and `kr` the branch route.
 */
export function orderFromQrPayload(payload) {
	return {
		name: payload.o,
		kode: payload.g || payload.o,
		status: "Pending",
		pos_opening_shift: payload.sh,
		sales_person: payload.sp,
		discount_amount: payload.d || 0,
		coupon_code: payload.c || null,
		dikirim: payload.k ? 1 : 0,
		alamat_kirim: payload.k || "",
		jalur_kirim: payload.k ? (payload.kr === "Cabang" ? "Cabang" : "Pusat") : "",
		catatan_kirim: payload.kc || "",
		items: payload.i.map((r) => ({
			item_code: r[0],
			warehouse: payload.w[r[1]],
			qty: r[2],
			uom: r[3],
			rate: r[4] || 0,
			price_list_rate: r[5] ?? r[4] ?? 0,
			discount_amount: r[6] || 0,
			discount_percentage: r[7] || 0,
			conversion_factor: r[8] || 1,
			is_free_item: r[9] || 0,
			addon_item: r[10] || null,
			addon_key: r[11] || null,
			addon_parent_key: r[12] || null,
			keterangan: r[13] || "",
			addon_group: r[14] || null,
			is_rate_manually_edited: r[15] || 0,
			hpp_tinta: r[16] || 0,
			tinting_job: r[17] || null,
		})),
	};
}
