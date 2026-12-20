/**
 * Steps of the payment dialog (desktop). A step shows only when it applies to this
 * sale, opens first at the first step that still needs the cashier, and the last
 * step (Bayar) stays blocked while a required step is red.
 *
 * Order: Transaksi, Sales, Pengiriman, Faktur pajak, Diskon & kupon, Bayar.
 */

import { tanggalId } from "./tanggal";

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
 * @param {string[]} [s.transaksiProblems] - short reasons the Transaksi step is not ok
 * @param {{ok: boolean, summary: string}} [s.bayar] - where the payment stands (Lunas / Kurang ...)
 * @returns {Array<{id: string, label: string, ok: boolean, summary: string, problem: string|null}>}
 */
export function buildSteps(s) {
	const steps = [];
	const label = s.isSalesOrder ? "Sales Order" : "Sales Invoice";
	steps.push({
		id: "transaksi",
		label: "Transaksi",
		ok: !(s.transaksiProblems || []).length,
		summary: s.poNo ? `${label} · PO ${s.poNo}` : label,
		problem: (s.transaksiProblems || [])[0] || null,
		problemCount: (s.transaksiProblems || []).length,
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

/** Longest customer PO number: the `po_no` Data field of Sales Order / Sales Invoice. */
export const PO_NO_MAX = 140;

/**
 * Checks of the Transaksi step that the server would otherwise refuse with a
 * ValidationError. Each field gives `{short, text}` (short = after "Belum:", text = under
 * the field) or null. The server stays the last guard.
 *
 * @param {Object} s
 * @param {boolean} s.isSalesOrder
 * @param {string} s.deliveryDate - "YYYY-MM-DD" or ""
 * @param {string} s.today - local "YYYY-MM-DD" (the transaction date)
 * @param {string} s.poNo
 * @param {boolean} [s.walkInDiscount] - a walk-in customer with a discount, coupon or promo
 */
export function validateTransaction(s) {
	const out = { deliveryDate: null, poNo: null, umum: null };
	if (s.isSalesOrder) {
		const today = tanggalId(s.today);
		if (!s.deliveryDate) {
			out.deliveryDate = {
				short: "Tanggal pengiriman",
				text: `Tanggal pengiriman belum diisi. Pilih hari ini (${today}) atau tanggal sesudahnya di kotak tanggal di atas.`,
			};
		} else if (s.deliveryDate < s.today) {
			out.deliveryDate = {
				short: "Tanggal pengiriman",
				text: `Tanggal pengiriman ${tanggalId(s.deliveryDate)} sudah lewat. Pilih hari ini (${today}) atau tanggal sesudahnya di kotak tanggal di atas.`,
			};
		}
	}
	const po = (s.poNo || "").trim();
	if (po.length > PO_NO_MAX) {
		out.poNo = {
			short: "Nomor PO",
			text: `No. PO terlalu panjang: ${po.length} huruf, paling banyak ${PO_NO_MAX}. Hapus ${po.length - PO_NO_MAX} huruf di kolom No. PO, atau kosongkan bila customer tidak memberi PO.`,
		};
	} else if (/[\u0000-\u001f\u007f]/.test(po)) {
		out.poNo = {
			short: "Nomor PO",
			text: "No. PO tidak boleh berisi baris baru atau karakter kontrol. Hapus isian No. PO lalu ketik ulang nomornya dalam satu baris.",
		};
	}
	if (s.walkInDiscount) {
		out.umum = {
			short: "Diskon untuk pelanggan umum",
			text: "Pelanggan umum tidak mendapat diskon, kupon, atau promo. Hapus diskon, kupon, atau promo dari keranjang, atau pilih pelanggan yang bernama.",
		};
	}
	return out;
}

/**
 * The first thing to fix, as a hint that opens its step: "Perbaiki tanggal pengiriman di
 * langkah Transaksi →", plus "dan N lainnya" when more steps are red. `where` is the place
 * named in the text (the phone has no steps: "di isian di atas").
 * @returns {{stepId: string, text: string, more: number}|null}
 */
export function fixHint(steps, where) {
	const wrong = blockingSteps(steps);
	if (!wrong.length) return null;
	const [first] = wrong;
	const place = where || `di langkah ${first.raw ? first.label : first.label}`;
	const problem = first.problem || first.label;
	const action = /^(Isi|Lengkapi|Pilih)\b/.test(problem)
		? problem
		: `Perbaiki ${problem.charAt(0).toLowerCase()}${problem.slice(1)}`;
	const more = wrong.reduce((n, step) => n + (step.problemCount || 1), 0) - 1;
	return {
		stepId: first.id,
		text: `${action} ${place} →${more ? ` dan ${more} lainnya` : ""}`,
		more,
	};
}
