/**
 * Sales Orders of the Kepala Toko that are not paid yet (nextend.penjualan_grup.draft_so).
 */
import { ref } from "vue";

export const DRAFT_SO = "nextend.penjualan_grup.draft_so";

/** Bumped whenever a draft was created, paid or cancelled: open lists load again. */
export const draftSoTick = ref(0);
export function draftSoChanged() {
	draftSoTick.value += 1;
}

/** The server's own words, without the HTML it uses for emphasis. */
export function serverMessage(error, fallback = "") {
	const text = error?.messages?.[0] || error?.message || fallback;
	return String(text).replace(/<[^>]*>/g, "");
}

/**
 * The Kepala Toko's cart as the invoice `buat_draft` takes: the same item rows the
 * cashier's Sales Order used, without shift or payments.
 */
export function draftInvoice({ cart, posProfile, customer, delivery }) {
	const expected = cart.getExpectedAllocation();
	return {
		doctype: "Sales Order",
		pos_profile: posProfile,
		customer,
		items: cart.formatItemsForSubmission(cart.invoiceItems),
		discount_amount: cart.additionalDiscount || 0,
		coupon_code: cart.appliedCoupon?.code || cart.appliedCoupon?.name || null,
		is_pos: 1,
		update_stock: 1,
		delivery_date: delivery.delivery_date,
		po_no: delivery.po_no || "",
		...(expected ? { expected_allocation: expected } : {}),
	};
}
