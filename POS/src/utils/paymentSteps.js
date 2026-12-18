/**
 * Steps of the payment dialog (desktop). A step shows only when it applies to this
 * sale, opens first at the first step that still needs the cashier, and the last
 * step (Bayar) stays blocked while a required step is red.
 *
 * Order: Transaksi, Sales, Pengiriman, Faktur pajak, Diskon & kupon, Bayar.
 */

export const STEP_IDS = ["transaksi", "sales", "pengiriman", "faktur", "diskon", "bayar"];

/**
 * @param {Object} s what the dialog knows
 * @param {boolean} s.isSalesOrder
 * @param {string} s.poNo
 * @param {boolean} s.showSales - the dialog shows the sales person block
 * @param {boolean} s.salesOk
 * @param {number} s.salesCount - sales persons chosen
 * @param {boolean} s.showDelivery
 * @param {boolean} s.deliveryOn - "Dikirim" ticked
 * @param {boolean} s.deliveryOk
 * @param {boolean} s.showFaktur - PT items in the basket and a named customer
 * @param {boolean} s.fakturOn
 * @param {boolean} s.fakturOk
 * @param {boolean} s.walkIn - walk-in customer: no discount or coupon at all
 * @param {number} s.discount - discount amount in the basket
 * @param {boolean} s.hasCoupon
 * @param {{ok: boolean, summary: string}} [s.bayar] - where the payment stands (Lunas / Kurang ...)
 * @returns {Array<{id: string, label: string, ok: boolean, summary: string, problem: string|null}>}
 */
export function buildSteps(s) {
	const steps = [];
	const label = s.isSalesOrder ? "Sales Order" : "Sales Invoice";
	steps.push({
		id: "transaksi",
		label: "Transaksi",
		ok: true,
		summary: s.poNo ? `${label} · PO ${s.poNo}` : label,
		problem: null,
	});
	if (s.showSales) {
		steps.push({
			id: "sales",
			label: "Sales",
			raw: true,
			ok: s.salesOk,
			summary: s.salesCount ? `${s.salesCount} sales` : "Tanpa sales",
			problem: s.salesOk ? null : "Pilih sales person",
		});
	}
	if (s.showDelivery) {
		steps.push({
			id: "pengiriman",
			label: "Pengiriman",
			ok: s.deliveryOk,
			summary: s.deliveryOn ? "Dikirim" : "Dibawa sendiri",
			problem: s.deliveryOk ? null : "Isi alamat pengiriman",
		});
	}
	if (s.showFaktur) {
		steps.push({
			id: "faktur",
			label: "Faktur pajak",
			ok: s.fakturOk,
			summary: s.fakturOn ? "Diminta" : "Tidak diminta",
			problem: s.fakturOk ? null : "Lengkapi data faktur pajak",
		});
	}
	if (!s.walkIn) {
		steps.push({
			id: "diskon",
			label: "Diskon & kupon",
			ok: true,
			summary: s.discount > 0 || s.hasCoupon ? "Dipakai" : "Opsional",
			problem: null,
		});
	}
	const pay = s.bayar || {};
	steps.push({
		id: "bayar",
		label: "Bayar",
		ok: pay.ok ?? true,
		summary: pay.summary || "",
		problem: null,
	});
	return steps;
}

/** The step to open: the first (before Bayar) that is not ok, else Bayar. */
export function firstOpenStep(steps) {
	return steps.find((step) => step.id !== "bayar" && !step.ok)?.id || "bayar";
}

/** Previous and next step of `activeId` (null at the ends). */
export function neighbours(steps, activeId) {
	const index = steps.findIndex((step) => step.id === activeId);
	if (index < 0) return { prev: null, next: null };
	return { prev: steps[index - 1] || null, next: steps[index + 1] || null };
}

/** Steps that must be fixed before paying. */
export function blockingSteps(steps) {
	return steps.filter((step) => step.id !== "bayar" && !step.ok);
}

/** The active step id when the step list changed (a step may have disappeared). */
export function keepActive(steps, activeId) {
	return steps.some((step) => step.id === activeId) ? activeId : firstOpenStep(steps);
}
