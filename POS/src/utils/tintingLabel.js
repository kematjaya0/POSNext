/**
 * Which can of a base a nota row is, for the return dialog: two rows of one item
 * can be a tinted mix (own machine job) and a plain can. Empty when the item was
 * not sold tinted at all.
 * @param {{custom_tinting_job?: string, custom_tanpa_tinta?: number}} row Sales Invoice Item
 */
export function returnRowTintingLabel(row) {
	if (row?.custom_tinting_job) return __("Bertinta · job {0}", [row.custom_tinting_job]);
	if (Number(row?.custom_tanpa_tinta)) return __("Tanpa tinta");
	return "";
}

/** Reason a row cannot be returned yet (shown next to its checkbox), "" if it can. */
export function returnBlockedReason(row) {
	return row?.custom_tinting_job
		? __("Sudah ditinting (job {0}) - belum bisa diretur", [row.custom_tinting_job])
		: "";
}
