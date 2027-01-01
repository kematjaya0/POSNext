import { execFileSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { JSDOM } from "jsdom";
import { chromium } from "playwright";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import thermalReceiptStyles from "../../../../pos_next/templates/includes/thermal_receipt.css?raw";

globalThis.__ = (text, args = []) => String(text).replace(/\{(\d+)\}/g, (_, i) => args[i]);
vi.mock("@/utils/apiWrapper", () => ({ call: vi.fn() }));
vi.mock("@/utils/offline/offlineReceiptCache", () => ({ getOfflineReceiptPayload: vi.fn() }));
vi.mock("@/utils/offline/sync", () => ({ getOfflineInvoiceByOfflineId: vi.fn() }));
vi.mock("@/utils/offline/workerClient", () => ({ offlineWorker: { markOfflineInvoicePrinted: vi.fn().mockResolvedValue() } }));
vi.mock("@/utils/qzTray", () => ({ printHTML: vi.fn().mockResolvedValue(true) }));

import { call } from "@/utils/apiWrapper";
import { getOfflineReceiptPayload } from "@/utils/offline/offlineReceiptCache";
import { offlineWorker } from "@/utils/offline/workerClient";
import { printHTML } from "@/utils/qzTray";
import {
	autoPrintOrderReceipts,
	buildReceiptHTML,
	printInvoice,
	printInvoiceBatch,
	printOrderReceipts,
	printWithSilentFallback,
} from "@/utils/printInvoice";

const parser = new JSDOM("").window.DOMParser;
const docs = new Map();
const policies = new Map();
let popup;
let fetchPrintview;

function invoice(name, company = "PT CONTOH", count = 1) {
	const amount = company === "CV CONTOH" ? 90000 : 225000;
	const listRate = company === "CV CONTOH" ? 50000 : 125000;
	return {
		name, doctype: "Sales Invoice", company, pos_profile: "Kasir Utama",
		posting_date: "2026-11-20", posting_time: "10:30:00", currency: "IDR",
		items: Array.from({ length: count }, (_, i) => ({
			item_name: `Barang ${i} ${company}`, qty: 2, price_list_rate: listRate, rate: amount / 2,
			amount, discount_percentage: 10, warehouse: "Gudang Toko - CV",
		})),
		grand_total: count * amount, paid_amount: count * amount,
		payments: [{ mode_of_payment: "Cash", amount: count * amount }],
	};
}

function serverPage(doc) {
	return `<!doctype html><html><head><meta charset="utf-8">
		<link rel="stylesheet" href="/assets/frappe/print.bundle.css">
		<script src="/assets/frappe/print.bundle.test.js"></script>
		</head><body><div class="action-banner">Do not print this banner</div>
		<div class="print-format"><style>${thermalReceiptStyles}</style>
		<div class="copy-banner">SALINAN ${doc.name}</div>${buildReceiptHTML(doc)}
		<script>window.print(); window.close();</script></div></body></html>`;
}

function makePopup() {
	let current = new JSDOM("").window.document;
	const events = new EventTarget();
	const result = { closed: false, onload: null, print: vi.fn(), render_barcode: vi.fn() };
	result.addEventListener = (...args) => events.addEventListener(...args);
	result.dispatchEvent = (event) => events.dispatchEvent(event);
	result.close = vi.fn(() => { result.closed = true; });
	result.document = {
		fonts: { ready: Promise.resolve() },
		open: vi.fn(() => { current = new JSDOM("").window.document; result.onload = null; }),
		write: vi.fn((html) => { current = new JSDOM(html).window.document; }),
		querySelectorAll: (selector) => current.querySelectorAll(selector),
		querySelector: (selector) => {
			if (result.closed) throw new Error("Cannot access a closed print window");
			return current.querySelector(selector);
		},
		createElement: (tag) => current.createElement(tag),
		head: { appendChild: vi.fn((script) => {
			result.render_barcode = vi.fn();
			queueMicrotask(() => script.onload());
		}) },
		close: vi.fn(() => {
			const handler = result.onload;
			if (handler) queueMicrotask(handler);
		}),
	};
	return result;
}

beforeEach(() => {
	vi.clearAllMocks();
	docs.clear();
	policies.clear();
	docs.set("INV-PT", invoice("INV-PT"));
	docs.set("INV-CV", invoice("INV-CV", "CV CONTOH"));
	popup = makePopup();
	vi.stubGlobal("DOMParser", parser);
	vi.stubGlobal("window", { document: popup.document, location: { origin: "https://pos.test" }, open: vi.fn(() => popup) });
	call.mockImplementation(async (method, args) => {
		if (method === "pos_next.api.printing.get_print_policy") return policies.get(args.name) || {};
		if (method === "pos_next.api.invoices.get_invoice") return docs.get(args.invoice_name);
		if (method === "frappe.client.get") return { print_format: "POS Next Receipt", letter_head: "Company Letterhead" };
		throw new Error(`Unexpected API ${method}`);
	});
	getOfflineReceiptPayload.mockImplementation((name) => docs.get(name));
	printHTML.mockResolvedValue(true);
	fetchPrintview = vi.fn(async (url) => {
		const name = new URL(url, "https://pos.test").searchParams.get("name");
		return { ok: true, redirected: false, text: async () => serverPage(docs.get(name)) };
	});
	vi.stubGlobal("fetch", fetchPrintview);
});
afterEach(() => vi.unstubAllGlobals());

const finalHTML = () => popup.document.write.mock.calls.at(-1)[0];

describe("one action prints the complete split sale", () => {
	it("prints both receivable invoices on the wide browser format instead of the saved thermal printer", async () => {
		for (const name of docs.keys()) policies.set(name, { print_format: "Nota Piutang Continuous Form", browser_only: true, no_letterhead: true });
		await expect(printInvoiceBatch(["INV-PT", "INV-CV"], { silent: true })).resolves.toEqual({ method: "browser", success: true });
		expect(printHTML).not.toHaveBeenCalled();
		expect(popup.print).toHaveBeenCalledOnce();
		expect(popup.document.querySelectorAll(".invoice-print-page")).toHaveLength(2);
		for (const [url] of fetchPrintview.mock.calls) {
			const params = new URL(url, "https://pos.test").searchParams;
			expect(params.get("format")).toBe("Nota Piutang Continuous Form");
			expect(params.get("no_letterhead")).toBe("1");
		}
	});

	it("resolves policy per invoice even when both invoices share a POS Profile", async () => {
		policies.set("INV-PT", { print_format: "Nota Piutang Continuous Form", browser_only: true });
		await expect(printInvoiceBatch(["INV-PT", "INV-CV"], { silent: true })).rejects.toThrow("format cetak berbeda");
		expect(printHTML).not.toHaveBeenCalled();
		expect(popup.print).not.toHaveBeenCalled();
	});

	it("opens one popup synchronously and prints both server-rendered receipts once", async () => {
		const printing = printInvoiceBatch(["INV-PT", "INV-CV"]);
		expect(window.open).toHaveBeenCalledOnce();
		expect(popup.print).not.toHaveBeenCalled();
		await expect(printing).resolves.toEqual({ method: "browser", success: true });
		expect(popup.print).toHaveBeenCalledOnce();
		const html = new parser().parseFromString(finalHTML(), "text/html");
		const pages = html.querySelectorAll(".invoice-print-page");
		expect(pages).toHaveLength(2);
		expect(pages[0].textContent).toContain("SALINAN INV-PT");
		expect(pages[1].textContent).toContain("SALINAN INV-CV");
		expect(pages[0].querySelector(".grand-total > span:last-child").textContent).toBe("Rp 225.000");
		expect(pages[1].querySelector(".grand-total > span:last-child").textContent).toBe("Rp 90.000");
		expect(pages[0].querySelector("svg").outerHTML).toBe(new parser().parseFromString(buildReceiptHTML(docs.get("INV-PT")), "text/html").querySelector("svg").outerHTML);
		expect(html.querySelectorAll("script:not([src])")).toHaveLength(1);
		expect(html.querySelector("script").textContent).toContain("function closeAfterPrint()");
		expect(html.querySelector("script").textContent).not.toContain("window.print()");
		expect(html.querySelectorAll("script[src]")).toHaveLength(0);
		expect(html.querySelector(".action-banner")).toBeNull();
		expect(finalHTML()).toContain("break-before: page");
		expect(fetchPrintview.mock.calls.every(([url]) => new URL(url, "https://pos.test").searchParams.get("trigger_print") === "0")).toBe(true);
		expect(call.mock.calls.filter(([method]) => method === "frappe.client.get")).toHaveLength(1);
	});

	it("waits for both responses and fonts, retaining invoice order when the CV response finishes first", async () => {
		let releasePT;
		let releaseFonts;
		popup.document.fonts.ready = new Promise((resolve) => { releaseFonts = resolve; });
		fetchPrintview.mockImplementation((url) => {
			const name = new URL(url, "https://pos.test").searchParams.get("name");
			const response = { ok: true, text: async () => serverPage(docs.get(name)) };
			return name === "INV-PT" ? new Promise((resolve) => { releasePT = () => resolve(response); }) : Promise.resolve(response);
		});
		const printing = printInvoiceBatch(["INV-PT", "INV-CV"]);
		await vi.waitFor(() => expect(fetchPrintview).toHaveBeenCalledTimes(2));
		expect(popup.print).not.toHaveBeenCalled();
		releasePT();
		await vi.waitFor(() => expect(finalHTML()).toContain("invoice-print-page"));
		expect(popup.print).not.toHaveBeenCalled();
		releaseFonts();
		await printing;
		expect(popup.print).toHaveBeenCalledOnce();
		expect(finalHTML().indexOf("SALINAN INV-PT")).toBeLessThan(finalHTML().indexOf("SALINAN INV-CV"));
	});

	it("prints neither invoice if one cannot be prepared, and shows the failed name", async () => {
		fetchPrintview.mockImplementation(async (url) => ({ ok: !url.includes("INV-CV"), text: async () => serverPage(docs.get("INV-PT")) }));
		await expect(printInvoiceBatch(["INV-PT", "INV-CV"])).rejects.toThrow("INV-CV");
		expect(popup.print).not.toHaveBeenCalled();
		expect(printHTML).not.toHaveBeenCalled();
		expect(popup.close).not.toHaveBeenCalled();
		expect(finalHTML()).toContain("Silakan cetak ulang semua nota");
		expect(offlineWorker.markOfflineInvoicePrinted).not.toHaveBeenCalled();
	});

	it("does not start requests when the popup is blocked", async () => {
		window.open.mockReturnValue(null);
		await expect(printInvoiceBatch(["INV-PT", "INV-CV"])).rejects.toThrow("Popup blocked");
		expect(call).not.toHaveBeenCalled();
	});

	it("rejects invalid input before opening a window", async () => {
		await expect(printInvoiceBatch("INV-PT")).rejects.toThrow("tidak valid");
		await expect(printInvoiceBatch([])).rejects.toThrow("tidak valid");
		expect(window.open).not.toHaveBeenCalled();
	});

	it("rejects a closed popup instead of reporting the batch as sent", async () => {
		popup.document.fonts.ready = new Promise(() => {});
		const printing = printInvoiceBatch(["INV-PT", "INV-CV"]);
		await vi.waitFor(() => expect(finalHTML()).toContain("invoice-print-page"));
		popup.closed = true;
		await expect(printing).rejects.toThrow("ditutup");
		expect(popup.print).not.toHaveBeenCalled();
	});

	it("deduplicates repeated invoice names", async () => {
		await printInvoiceBatch(["INV-PT", "INV-PT", "INV-CV"]);
		expect(fetchPrintview).toHaveBeenCalledTimes(2);
		expect(popup.print).toHaveBeenCalledOnce();
	});

	it("renders dynamic barcodes before the single print call", async () => {
		fetchPrintview.mockResolvedValue({ ok: true, text: async () => serverPage(docs.get("INV-PT")).replace('<div class="copy-banner">', '<svg data-barcode-value="123"></svg><div class="copy-banner">') });
		await printInvoiceBatch(["INV-PT", "INV-CV"]);
		expect(popup.render_barcode).toHaveBeenCalledTimes(2);
		expect(popup.render_barcode.mock.invocationCallOrder[1]).toBeLessThan(popup.print.mock.invocationCallOrder[0]);
	});

	it("routes dynamic barcodes through the browser rather than printing empty QZ placeholders", async () => {
		fetchPrintview.mockResolvedValue({ ok: true, text: async () => serverPage(docs.get("INV-PT")).replace('<div class="copy-banner">', '<svg data-barcode-value="123"></svg><div class="copy-banner">') });
		await printInvoiceBatch(["INV-PT", "INV-CV"], { silent: true });
		expect(printHTML).not.toHaveBeenCalled();
		expect(window.open).toHaveBeenCalledOnce();
		expect(popup.render_barcode).toHaveBeenCalledTimes(2);
		expect(popup.print).toHaveBeenCalledOnce();
	});

	it("loads the barcode renderer once after document load before printing either invoice", async () => {
		popup.render_barcode = undefined;
		fetchPrintview.mockResolvedValue({ ok: true, text: async () => serverPage(docs.get("INV-PT")).replace('<div class="copy-banner">', '<svg data-barcode-value="123"></svg><div class="copy-banner">') });
		await printInvoiceBatch(["INV-PT", "INV-CV"]);
		expect(popup.document.head.appendChild).toHaveBeenCalledOnce();
		expect(popup.render_barcode).toHaveBeenCalledTimes(2);
		expect(popup.print).toHaveBeenCalledOnce();
	});

	it("uses one QZ request containing two separate HTML records without a popup", async () => {
		await expect(printInvoiceBatch(["INV-PT", "INV-CV"], { silent: true })).resolves.toEqual({ method: "silent", success: true });
		expect(window.open).not.toHaveBeenCalled();
		expect(printHTML).toHaveBeenCalledOnce();
		const [documents, , options] = printHTML.mock.calls[0];
		expect(documents).toHaveLength(2);
		expect(documents[0]).toContain("SALINAN INV-PT");
		expect(documents[0]).not.toContain("SALINAN INV-CV");
		expect(documents[1]).toContain("SALINAN INV-CV");
		expect(options.scaleContent).toBe(false);
	});

	it("falls back to one combined browser window if QZ is unavailable", async () => {
		printHTML.mockRejectedValueOnce(new Error("QZ unavailable"));
		await expect(printInvoiceBatch(["INV-PT", "INV-CV"], { silent: true })).resolves.toEqual({ method: "browser", success: true });
		expect(window.open).toHaveBeenCalledOnce();
		expect(popup.print).toHaveBeenCalledOnce();
		expect(new parser().parseFromString(finalHTML(), "text/html").querySelectorAll(".invoice-print-page")).toHaveLength(2);
	});

	it("hydrates both offline receipts without fetching the server and flags both after dispatch", async () => {
		docs.set("pos_offline_batch-PT", invoice("pos_offline_batch-PT"));
		docs.set("pos_offline_batch-CV", invoice("pos_offline_batch-CV", "CV CONTOH"));
		await printInvoiceBatch(["pos_offline_batch-PT", "pos_offline_batch-CV"]);
		expect(call).not.toHaveBeenCalled();
		expect(fetchPrintview).not.toHaveBeenCalled();
		expect(popup.print).toHaveBeenCalledOnce();
		expect(offlineWorker.markOfflineInvoicePrinted.mock.calls.map(([name]) => name)).toEqual(["pos_offline_batch-PT", "pos_offline_batch-CV"]);
	});
});

describe.runIf(Boolean(process.env.POS_PRINT_BROWSER))("batch PDF pagination", () => {
	let browser;
	beforeAll(async () => { browser = await chromium.launch({ executablePath: process.env.POS_PRINT_BROWSER, args: ["--no-sandbox"] }); });
	afterAll(async () => { await browser?.close(); });
	for (const mode of ["online", "offline", "long"]) {
		it(`${mode}: preserves both companies and starts CV on its own page`, async () => {
			const names = mode === "offline" ? ["pos_offline_batch-PT", "pos_offline_batch-CV"] : ["INV-PT", "INV-CV"];
			docs.set(names[0], invoice(names[0], "PT CONTOH", mode === "long" ? 60 : 1));
			docs.set(names[1], invoice(names[1], "CV CONTOH"));
			await printInvoiceBatch(names);
			const context = await browser.newContext();
			await context.route("**/*", (route) => route.fulfill({ body: "", contentType: route.request().url().endsWith(".css") ? "text/css" : "application/javascript" }));
			const page = await context.newPage();
			await page.setContent(finalHTML(), { waitUntil: "load" });
			await page.evaluate(() => document.fonts.ready);
			const dir = "/tmp/pos-next-batch-validation";
			mkdirSync(dir, { recursive: true });
			writeFileSync(`${dir}/${mode}.html`, finalHTML());
			await page.pdf({ path: `${dir}/${mode}.pdf`, width: "72mm", height: "200mm", scale: 1, printBackground: true });
			const pdf = JSON.parse(execFileSync("/workspace/development/frappe-bench/env/bin/python", ["-c", `from pypdf import PdfReader
import json, sys, unicodedata
r=PdfReader(sys.argv[1])
print(json.dumps({'pages':[unicodedata.normalize('NFKC',p.extract_text()) for p in r.pages], 'images':sum(len(p.images) for p in r.pages)}))`, `${dir}/${mode}.pdf`], { encoding: "utf8" }));
			if (mode !== "long") expect(pdf.pages).toHaveLength(2);
			if (mode === "long") expect(pdf.pages.length).toBeGreaterThan(2);
			expect(pdf.pages[0]).toContain("PT CONTOH");
			expect(pdf.pages.at(-1)).toContain("CV CONTOH");
			expect(pdf.pages.slice(0, -1).join(" ")).not.toContain("CV CONTOH");
			expect(pdf.pages.at(-1)).not.toContain(names[0]);
			expect(pdf.pages.join(" ")).toContain(names[0]);
			expect(pdf.pages.at(-1)).toContain(names[1]);
			expect(pdf.images).toBe(0);
			await context.close();
		}, 30000);
	}
});

describe("tanda terima Sales Order", () => {
	const METHOD = "nextend.penjualan_grup.tanda_terima.cetak";
	const page = (name) => ({ name, html: `<div class="receipt">Tanda Terima Sales Order ${name}</div>`, style: ".receipt{}" });
	let pages;
	beforeEach(() => {
		pages = { gabungan: [page("SOG-1")], terpisah: [page("SO-PT"), page("SO-CV")] };
		call.mockImplementation(async (method, args) => {
			if (method === METHOD) return { pages: pages[args.mode] };
			throw new Error(`Unexpected API ${method}`);
		});
	});
	const names = ["SO-PT", "SO-CV"];
	const printed = () => new parser().parseFromString(finalHTML(), "text/html").querySelectorAll(".invoice-print-page");

	it("gabungan: one page from the server, popup reserved before the request", async () => {
		const printing = printOrderReceipts({ names, mode: "gabungan" });
		expect(window.open).toHaveBeenCalledOnce();
		await expect(printing).resolves.toEqual({ method: "browser", success: true });
		expect(call).toHaveBeenCalledWith(METHOD, { names: JSON.stringify(names), mode: "gabungan" });
		expect(printed()).toHaveLength(1);
		expect(finalHTML()).toContain("<style>.receipt{}</style>");
		expect(popup.print).toHaveBeenCalledOnce();
	});

	it("terpisah: one page per order, by group code", async () => {
		await printOrderReceipts({ kodeGrup: "SOG-1", mode: "terpisah" });
		expect(call).toHaveBeenCalledWith(METHOD, { kode_grup: "SOG-1", mode: "terpisah" });
		expect(printed()).toHaveLength(2);
		expect(popup.print).toHaveBeenCalledOnce();
	});

	it("single company prints its one page", async () => {
		pages.gabungan = [page("SO-PT")];
		await printOrderReceipts({ names: ["SO-PT"] });
		expect(printed()).toHaveLength(1);
	});

	it("silent: each page is a thermal QZ record, no popup", async () => {
		await expect(printOrderReceipts({ names, mode: "terpisah", silent: true })).resolves.toEqual({ method: "silent", success: true });
		expect(window.open).not.toHaveBeenCalled();
		const [documents, , options] = printHTML.mock.calls[0];
		expect(documents).toHaveLength(2);
		expect(options.scaleContent).toBe(false);
	});

	it("falls back to the browser window when QZ fails", async () => {
		printHTML.mockRejectedValueOnce(new Error("QZ unavailable"));
		await expect(printOrderReceipts({ names, silent: true })).resolves.toEqual({ method: "browser", success: true });
		expect(popup.print).toHaveBeenCalledOnce();
	});

	it("popup blocked: asks nothing from the server", async () => {
		window.open.mockReturnValue(null);
		await expect(printOrderReceipts({ names })).rejects.toThrow("Popup blocked");
		expect(call).not.toHaveBeenCalled();
	});

	it("shows the server's refusal and prints nothing", async () => {
		const refusal = Object.assign(new Error("ValidationError"), { messages: ["Sales Order <b>SOG-1</b> belum dibayar."] });
		call.mockRejectedValue(refusal);
		await expect(printOrderReceipts({ names })).rejects.toBe(refusal);
		expect(finalHTML()).toContain("Sales Order SOG-1 belum dibayar.");
		expect(popup.print).not.toHaveBeenCalled();
		expect(printHTML).not.toHaveBeenCalled();
	});

	it("a double click prints once", async () => {
		const first = printOrderReceipts({ names });
		const second = printOrderReceipts({ names });
		expect(second).toBe(first);
		await first;
		expect(window.open).toHaveBeenCalledOnce();
		expect(popup.print).toHaveBeenCalledOnce();
		// Setelah selesai, klik berikutnya mencetak lagi (jendela baru).
		popup = makePopup();
		window.open.mockReturnValue(popup);
		await printOrderReceipts({ names });
		expect(popup.print).toHaveBeenCalledOnce();
	});

	it("auto print runs only when it is on, and reports a failure without throwing", async () => {
		const print = vi.fn().mockResolvedValue();
		const onError = vi.fn();
		await expect(autoPrintOrderReceipts(names, { enabled: false, print, onError })).resolves.toBe(false);
		expect(print).not.toHaveBeenCalled();
		await expect(autoPrintOrderReceipts(names, { enabled: true, print, onError })).resolves.toBe(true);
		expect(print).toHaveBeenCalledWith(names);
		print.mockRejectedValueOnce(new Error("printer mati"));
		await expect(autoPrintOrderReceipts(names, { enabled: true, print, onError })).resolves.toBe(false);
		expect(onError).toHaveBeenCalledOnce();
	});
});

describe("nota hutang: lembar resmi dari server", () => {
	const METHOD = "nextend.nota_piutang.cetak";
	const debt = {
		print_format: "Nota Piutang Continuous Form",
		browser_only: true,
		no_letterhead: true,
		official_method: METHOD,
		official_only: true,
	};
	const delivery = { print_format: "Nota Kiriman BUMIJAYA", browser_only: true, no_letterhead: true };
	const officialPageHTML = (name) =>
		`<!doctype html><html><head><style>.npc{}</style></head><body><div class="print-format">ASLI ${name}</div></body></html>`;
	let endpoint;
	let popupOpenAtEndpoint;

	beforeEach(() => {
		popupOpenAtEndpoint = [];
		const base = call.getMockImplementation();
		endpoint = vi.fn(async ({ name }) => ({ label: "ASLI", html: officialPageHTML(name) }));
		call.mockImplementation(async (method, args) => {
			if (method !== METHOD) return base(method, args);
			popupOpenAtEndpoint.push(window.open.mock.calls.length);
			return endpoint(args);
		});
	});

	const pageTexts = () =>
		[...new parser().parseFromString(finalHTML(), "text/html").querySelectorAll(".invoice-print-page")].map(
			(page) => page.textContent
		);

	it("prints a single debt note from the official endpoint, not from printview", async () => {
		policies.set("INV-PT", debt);
		await expect(printInvoice(docs.get("INV-PT"))).resolves.toBe(true);
		expect(endpoint).toHaveBeenCalledOnce();
		expect(popupOpenAtEndpoint).toEqual([1]);
		expect(fetchPrintview).not.toHaveBeenCalled();
		expect(pageTexts()).toEqual(["ASLI INV-PT"]);
		expect(popup.print).toHaveBeenCalledOnce();
	});

	it("opens the window before the endpoint even when silent printing is on", async () => {
		policies.set("INV-PT", debt);
		await expect(printWithSilentFallback({ name: "INV-PT" })).resolves.toEqual({ method: "browser", success: true });
		expect(popupOpenAtEndpoint).toEqual([1]);
		expect(printHTML).not.toHaveBeenCalled();
	});

	it("does not use up the original when the window is blocked", async () => {
		policies.set("INV-PT", debt);
		window.open.mockReturnValue(null);
		await expect(printInvoice(docs.get("INV-PT"))).rejects.toMatchObject({
			notaHutang: true,
			message: expect.stringContaining("Popup blocked"),
		});
		const silent = await printWithSilentFallback({ name: "INV-PT" });
		expect(silent.success).toBe(false);
		expect(silent.error.notaHutang).toBe(true);
		policies.set("INV-CV", debt);
		await expect(printInvoiceBatch(["INV-PT", "INV-CV"], { silent: true })).rejects.toThrow("Popup blocked");
		expect(endpoint).not.toHaveBeenCalled();
	});

	it("prints the delivery note and the original together for a delivered debt", async () => {
		policies.set("INV-PT", { ...delivery, official_method: METHOD });
		await printInvoice(docs.get("INV-PT"));
		expect(fetchPrintview).toHaveBeenCalledOnce();
		expect(fetchPrintview.mock.calls[0][0]).toContain("Nota+Kiriman+BUMIJAYA");
		const pages = pageTexts();
		expect(pages).toHaveLength(2);
		expect(pages[0]).toContain("SALINAN INV-PT");
		expect(pages[1]).toBe("ASLI INV-PT");
		expect(popup.print).toHaveBeenCalledOnce();
	});

	it("allows different formats in one batch when every one of them is continuous form", async () => {
		policies.set("INV-PT", debt);
		policies.set("INV-CV", delivery);
		await expect(printInvoiceBatch(["INV-PT", "INV-CV"], { silent: true })).resolves.toEqual({ method: "browser", success: true });
		expect(pageTexts()[0]).toBe("ASLI INV-PT");
		expect(pageTexts()[1]).toContain("SALINAN INV-CV");
	});

	it("refuses a debt note mixed with a thermal receipt without using up the original", async () => {
		policies.set("INV-PT", debt);
		await expect(printInvoiceBatch(["INV-PT", "INV-CV"])).rejects.toThrow("format cetak berbeda");
		expect(endpoint).not.toHaveBeenCalled();
		expect(popup.print).not.toHaveBeenCalled();
	});

	it("keeps the original untouched when another page cannot be prepared", async () => {
		policies.set("INV-PT", debt);
		policies.set("INV-CV", delivery);
		fetchPrintview.mockResolvedValue({ ok: false });
		await expect(printInvoiceBatch(["INV-PT", "INV-CV"])).rejects.toThrow("INV-CV");
		expect(endpoint).not.toHaveBeenCalled();
	});

	it("reports the server's reason when the official print is refused", async () => {
		policies.set("INV-PT", debt);
		endpoint.mockRejectedValue(Object.assign(new Error("ValidationError"), { messages: ["Nota <b>INV-PT</b> sudah dibatalkan."] }));
		await expect(printInvoice(docs.get("INV-PT"))).rejects.toMatchObject({
			notaHutang: true,
			message: expect.stringContaining("Nota INV-PT sudah dibatalkan."),
		});
		expect(popup.print).not.toHaveBeenCalled();
	});

	it("still prints an original already counted by the server when the next one fails", async () => {
		policies.set("INV-PT", debt);
		policies.set("INV-CV", debt);
		endpoint.mockImplementation(async ({ name }) => {
			if (name === "INV-CV") throw new Error("Connection failed");
			return { html: officialPageHTML(name) };
		});
		await expect(printInvoiceBatch(["INV-PT", "INV-CV"])).rejects.toThrow("Yang sudah dicetak: INV-PT.");
		expect(pageTexts()).toEqual(["ASLI INV-PT"]);
		expect(popup.print).toHaveBeenCalledOnce();
	});
});
