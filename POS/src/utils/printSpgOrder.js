/**
 * Order slip for an SPG order (nextend POS Order): the customer carries it to
 * the cashier, who scans the QR. One cart is one group code; the slip shows a
 * section per nota (Nota PPN for the PT order, Nota Non PPN for the CV order)
 * and the total of both. The QR SVG comes from the server
 * (nextend.pos_order) and holds the whole order, so an offline cashier can
 * still load it.
 *
 * Printed through the browser print dialog - on Android a Bluetooth thermal
 * printer is reached through a print service app (e.g. RawBT).
 *
 * The window must be opened inside the click handler, before awaiting the
 * server: a window.open after an await is treated as an unrequested popup and
 * blocked. Open it with openSpgOrderSlipWindow() first, fill it once the order
 * arrives.
 */

import { formatCurrency } from "@/utils/currency";
import { companyTag } from "@/utils/spgOrderSummary";

function escapeHtml(value) {
	return String(value ?? "")
		.replace(/&/g, "&amp;")
		.replace(/</g, "&lt;")
		.replace(/>/g, "&gt;")
		.replace(/"/g, "&quot;");
}

export function buildSpgOrderSlipHTML(order, currency) {
	// Each row says where it is taken from once any stock comes from outside
	// the toko warehouse (the order splits a line toko first, then the rest)
	const showWarehouse = (order.items || []).some(
		(item) => !item.addon_parent_key && item.warehouse !== order.store_warehouse
	);
	const itemHtml = (item) => {
		if (item.addon_parent_key) {
			return `
				<div class="row addon">
					<span>+ ${escapeHtml(item.addon_item ? item.item_name || item.addon_item : item.addon_group)}</span>
					<span>${formatCurrency(item.amount || 0, currency)}</span>
				</div>`;
		}
		return `
				<div class="item">${escapeHtml(item.item_name || item.item_code)}</div>
				<div class="row">
					<span>${item.qty} ${escapeHtml(item.uom)} x ${formatCurrency(item.rate || 0, currency)}</span>
					<span>${formatCurrency(item.amount || 0, currency)}</span>
				</div>${
					showWarehouse
						? `<div class="wh">${__("Ambil di")}: ${escapeHtml(
								item.warehouse === order.store_warehouse
									? __("Toko")
									: item.warehouse
						  )}</div>`
						: ""
				}${
					// HPP tinta is a cost - only the machine job goes on the slip
					item.tinting_job
						? `<div class="wh">${__("Tinting job")}: ${escapeHtml(item.tinting_job)}</div>`
						: ""
				}`;
	};
	const money = (label, value, cls = "") =>
		`<div class="row ${cls}"><span>${label}</span><span>${formatCurrency(
			value || 0,
			currency
		)}</span></div>`;
	// One section per nota the cashier will issue: Nota PPN (PT) and Nota Non PPN
	// (CV), each with its own items and totals, then the grand total of both
	const partHtml = (part) => {
		const discount = Number.parseFloat(part.discount_amount) || 0;
		const items = (order.items || []).filter((item) => item.parent === part.name);
		return `
	<div class="sep"></div>
	<div class="part">${escapeHtml(part.label)}${
		part.abbr ? ` <span class="abbr">(${escapeHtml(part.abbr)})</span>` : ""
	}</div>
	${items.map(itemHtml).join("")}
	<div class="sep thin"></div>
	${money(__("Subtotal"), part.total)}${
		discount
			? `<div class="row"><span>${__("Diskon")}</span><span>-${formatCurrency(
					discount,
					currency
			  )}</span></div>`
			: ""
	}${
		part.is_pkp
			? money(__("DPP"), part.net_total) + money(__("PPN"), part.total_taxes_and_charges)
			: ""
	}${money(__("Total"), part.grand_total, "subtotal")}`;
	};
	const partsHtml = (order.parts || []).map(partHtml).join("");
	// What each company bills, big: the customer pays every nota separately
	const payHtml =
		(order.parts || []).length > 1
			? `
	<div class="sep"></div>
	<div class="pay">
		<div class="pay-title">${__("Dibayar terpisah per nota")}</div>${(order.parts || [])
			.map(
				(part) => `
		<div class="pay-row"><span>${escapeHtml(companyTag(part.company, part.abbr))}</span><span>${formatCurrency(
					part.grand_total || 0,
					currency
				)}</span></div>`
			)
			.join("")}
	</div>`
			: "";

	// nextend Pengiriman: the SPG marked the order Dikirim
	const deliveryHtml = order.dikirim
		? `
	<div class="sep"></div>
	<div class="kirim">${__("DIKIRIM")}</div>
	<div class="alamat">${escapeHtml(order.alamat_kirim)}</div>${
		order.catatan_kirim
			? `<div class="note">${__("Catatan")}: ${escapeHtml(order.catatan_kirim)}</div>`
			: ""
	}`
		: "";

	return `<!DOCTYPE html>
<html>
<head>
	<meta charset="utf-8">
	<title>${escapeHtml(order.kode || order.name)}</title>
	<style>
		@page { margin: 0; }
		body { font-family: monospace; font-size: 12px; width: 58mm; margin: 0 auto; padding: 4mm 2mm; color: #000; }
		.center { text-align: center; }
		.title { font-size: 14px; font-weight: bold; }
		.order-no { font-size: 18px; font-weight: bold; letter-spacing: 1px; margin: 4px 0; }
		.row { display: flex; justify-content: space-between; gap: 4px; }
		.addon { padding-left: 12px; }
		.item { margin-top: 4px; }
		.wh { font-size: 11px; padding-left: 8px; }
		.sep { border-top: 1px dashed #000; margin: 6px 0; }
		.sep.thin { margin: 3px 0; border-top-style: dotted; }
		.sep.double { border-top: 3px double #000; }
		.part { font-weight: bold; font-size: 13px; text-transform: uppercase; }
		.part .abbr { font-weight: normal; font-size: 11px; }
		.subtotal { font-weight: bold; }
		.total { font-weight: bold; font-size: 14px; }
		.right { text-align: right; }
		.pay { border: 2px solid #000; padding: 4px; }
		.pay-title { font-size: 11px; text-align: center; }
		.pay-row { display: flex; justify-content: space-between; gap: 4px; font-size: 15px; font-weight: bold; margin-top: 3px; }
		.code { font-size: 15px; font-weight: bold; letter-spacing: 1px; word-break: break-all; margin-top: 2px; }
		.qr svg { width: 100%; height: auto; }
		.note { font-size: 11px; margin-top: 4px; }
		.kirim { font-weight: bold; font-size: 14px; }
		.alamat { white-space: pre-line; }
	</style>
</head>
<body>
	<div class="center title">${__("PESANAN")}</div>
	<div class="center order-no">${escapeHtml(order.kode || order.name)}</div>${
		order.ada_kurang_stok
			? `<div class="center note">${__("Ada barang kurang stok: diproses sebagai Sales Order di kasir")}</div>`
			: ""
	}
	<div class="center">${escapeHtml(order.pos_profile)}</div>
	<div class="sep"></div>
	<div class="row"><span>${__(order.pembuat_peran || "SPG")}</span><span>${escapeHtml(
		order.spg_name || order.spg_user
	)}</span></div>
	<div class="row"><span>${__("Waktu")}</span><span>${escapeHtml(
		String(order.creation || "").slice(0, 16)
	)}</span></div>
	${partsHtml}${payHtml}
	<div class="sep double"></div>
	<div class="total">${__("TOTAL KESELURUHAN")}</div>
	<div class="total right">${formatCurrency(order.grand_total || 0, currency)}</div>${deliveryHtml}
	<div class="sep"></div>
	<div class="qr">${order.qr_svg || ""}</div>
	<div class="center code" data-test="slip-code">${escapeHtml(order.kode || order.name)}</div>
	<div class="center note">${__("Ketik kode ini di pencarian pesanan kasir bila kamera bermasalah")}</div>
	<div class="center note">${__("Bawa struk ini ke kasir untuk pembayaran")}</div>
</body>
</html>`;
}

/** Open the slip window from a click handler; null when the browser blocks it. */
export function openSpgOrderSlipWindow() {
	const printWindow = window.open("", "_blank", "width=350,height=600");
	printWindow?.document.write(
		`<p style="font-family: monospace">${__("Menyiapkan struk...")}</p>`
	);
	return printWindow;
}

export function printSpgOrderSlip(order, currency, printWindow = openSpgOrderSlipWindow()) {
	if (!printWindow || printWindow.closed) {
		throw new Error(__("Popup blocked — check your browser settings."));
	}
	printWindow.document.open();
	printWindow.document.write(buildSpgOrderSlipHTML(order, currency));
	printWindow.document.close();
	// The slip has no external resources; onload is unreliable on a reused window
	setTimeout(() => printWindow.print(), 250);
}
