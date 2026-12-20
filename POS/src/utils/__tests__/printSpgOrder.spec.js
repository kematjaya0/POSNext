import { writeFileSync } from "node:fs";
import { describe, it, expect } from "vitest";

import { buildSpgOrderSlipHTML } from "@/utils/printSpgOrder";

globalThis.__ = (s, args = []) => s.replace(/\{(\d+)\}/g, (_, i) => args[i] ?? "");

// Shape of nextend.pos_order.create_order for a PT + CV cart (plan 2026-12-15).
const ORDER = {
	name: "SPO-261215-0001",
	kode: "SPG-261215-0001",
	pos_profile: "Kasir UTAMA - MJP",
	spg_name: "Rina",
	creation: "2026-12-15 10:12:00",
	store_warehouse: "UTAMA - MJP",
	discount_amount: 25000,
	grand_total: 247000,
	qr_svg: "<svg id='qr'/>",
	items: [
		{ parent: "SPO-261215-0001", item_code: "CAT", item_name: "Cat Tembok 5kg", qty: 2, uom: "Pail", rate: 100000, amount: 200000, warehouse: "UTAMA - MJP" },
		{ parent: "SPO-261215-0002", item_code: "KUAS", item_name: "Kuas 3 inch", qty: 1, uom: "Pcs", rate: 50000, amount: 50000, warehouse: "UTAMA - MJP" },
	],
	parts: [
		{ name: "SPO-261215-0001", label: "Nota PPN", company: "MAJU JAYA PT", abbr: "MJP", is_pkp: true, total: 200000, discount_amount: 20000, net_total: 181981.98, total_taxes_and_charges: 20018.02, grand_total: 202000 },
		{ name: "SPO-261215-0002", label: "Nota Non PPN", company: "BUANA INDAH SENTOSA, CV", abbr: "BISC", is_pkp: false, total: 50000, discount_amount: 5000, net_total: 45000, total_taxes_and_charges: 0, grand_total: 45000 },
	],
};

function text(html) {
	return html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");
}

describe("buildSpgOrderSlipHTML", () => {
	const html = buildSpgOrderSlipHTML(ORDER, "IDR");
	if (process.env.SLIP_OUT) writeFileSync(process.env.SLIP_OUT, html);
	const plain = text(html);

	it("prints the group code the cashier scans", () => {
		expect(plain).toContain("SPG-261215-0001");
		expect(plain).not.toContain("SPO-261215-0001");
	});

	it("has a Nota PPN section with DPP and PPN, then a Nota Non PPN section without", () => {
		const ppn = plain.indexOf("Nota PPN");
		const nonPpn = plain.indexOf("Nota Non PPN");
		expect(ppn).toBeGreaterThan(-1);
		expect(nonPpn).toBeGreaterThan(ppn);
		const ppnPart = plain.slice(ppn, nonPpn);
		expect(ppnPart).toContain("Cat Tembok 5kg");
		expect(ppnPart).toContain("DPP");
		expect(ppnPart).toContain("PPN");
		expect(ppnPart).toContain("Total Rp 202");
		const nonPpnPart = plain.slice(nonPpn, plain.indexOf("TOTAL KESELURUHAN"));
		expect(nonPpnPart).toContain("Kuas 3 inch");
		expect(nonPpnPart).not.toContain("DPP");
		expect(nonPpnPart).toContain("Total Rp 45");
	});

	it("ends with the total of both nota", () => {
		expect(plain).toMatch(/TOTAL KESELURUHAN Rp 247/);
		expect(plain.indexOf("TOTAL KESELURUHAN")).toBeGreaterThan(plain.indexOf("Kuas 3 inch"));
	});

	it("highlights what each company bills, before the total of both", () => {
		const pay = plain.slice(plain.indexOf("Dibayar terpisah per nota"), plain.indexOf("TOTAL KESELURUHAN"));
		expect(pay).toMatch(/PT Rp 202/);
		expect(pay).toMatch(/CV Rp 45/);
	});

	it("prints the code as text under the QR with the hint", () => {
		const afterQr = plain.slice(plain.indexOf("TOTAL KESELURUHAN"));
		expect(html.indexOf("slip-code")).toBeGreaterThan(html.indexOf("<svg id='qr'/>"));
		expect(afterQr).toContain("SPG-261215-0001");
		expect(afterQr).toContain("Ketik kode ini di pencarian pesanan kasir bila kamera bermasalah");
	});
});
