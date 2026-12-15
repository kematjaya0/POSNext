/**
 * "8:59:12" -> "08.59". posting_time from the server is not always zero-padded,
 * so slicing the first five characters left "8:59:" on screen.
 * @param {string} time
 * @returns {string}
 */
export function formatJam(time) {
	const [h = "", m = ""] = String(time || "").split(":");
	return h ? `${h.padStart(2, "0")}.${m.padStart(2, "0")}` : "";
}
