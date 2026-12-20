import { afterEach, describe, expect, it, vi } from "vitest";
import {
	blockingSteps,
	buildSteps,
	firstOpenStep,
	keepActive,
	neighbours,
	fixHint,
	PO_NO_MAX,
	validateTransaction,
} from "../paymentSteps";
import { localIso, tanggalId, tanggalPanjang } from "../tanggal";

const base = {
	isSalesOrder: false,
	poNo: "",
	showSales: false,
	salesOk: true,
	salesCount: 0,
	showDelivery: false,
	deliveryOn: false,
	deliveryOk: true,
	showFaktur: false,
	fakturOn: false,
	fakturOk: true,
	walkIn: false,
	discount: 0,
	hasCoupon: false,
};
const ids = (steps) => steps.map((s) => s.id);

describe("payment steps", () => {
	it("a walk-in sale has no discount step: Transaksi then Bayar", () => {
		expect(ids(buildSteps({ ...base, walkIn: true }))).toEqual(["transaksi", "bayar"]);
	});

	it("a walk-in with sales person and delivery has four steps", () => {
		const steps = buildSteps({ ...base, walkIn: true, showSales: true, showDelivery: true });
		expect(ids(steps)).toEqual(["transaksi", "sales", "pengiriman", "bayar"]);
	});

	it("a named project customer sees all six steps", () => {
		const steps = buildSteps({ ...base, showSales: true, showDelivery: true, showFaktur: true });
		expect(ids(steps)).toEqual(["transaksi", "sales", "pengiriman", "faktur", "diskon", "bayar"]);
	});

	it("labels follow the document and carry the PO number", () => {
		expect(buildSteps({ ...base, poNo: "PO-7" })[0].summary).toBe("Sales Invoice · PO PO-7");
		expect(buildSteps({ ...base, isSalesOrder: true })[0].summary).toBe("Sales Order");
	});

	it("opens at the first incomplete step, else at Bayar", () => {
		expect(firstOpenStep(buildSteps(base))).toBe("bayar");
		const steps = buildSteps({ ...base, showDelivery: true, deliveryOn: true, deliveryOk: false });
		expect(firstOpenStep(steps)).toBe("pengiriman");
	});

	it("lists the red steps that block paying, with a reason", () => {
		const steps = buildSteps({ ...base, showDelivery: true, deliveryOk: false, showFaktur: true, fakturOk: false });
		expect(blockingSteps(steps).map((s) => [s.id, s.problem])).toEqual([
			["pengiriman", "Isi alamat pengiriman"],
			["faktur", "Lengkapi data faktur pajak"],
		]);
		expect(blockingSteps(buildSteps(base))).toEqual([]);
	});

	it("finds the previous and next step; none at the ends", () => {
		const steps = buildSteps({ ...base, showDelivery: true });
		expect(neighbours(steps, "transaksi")).toMatchObject({ prev: null, next: { id: "pengiriman" } });
		expect(neighbours(steps, "bayar")).toMatchObject({ prev: { id: "diskon" }, next: null });
		expect(neighbours(steps, "zzz")).toEqual({ prev: null, next: null });
	});

	it("moves off a step that disappeared (customer changed to walk-in)", () => {
		const walkIn = buildSteps({ ...base, walkIn: true });
		expect(keepActive(walkIn, "diskon")).toBe("bayar");
		expect(keepActive(walkIn, "transaksi")).toBe("transaksi");
	});

	it("shows discount use in the summary", () => {
		const step = buildSteps({ ...base, discount: 5000 }).find((s) => s.id === "diskon");
		expect(step.summary).toBe("Dipakai");
	});
});

describe("Bayar step state and Opsional summary", () => {
	const walk = { isSalesOrder: false, poNo: "", showSales: false, showDelivery: false, showFaktur: false, walkIn: false, discount: 0, hasCoupon: false };

	it("Diskon & kupon reads Opsional until something is used", () => {
		expect(buildSteps(walk).find((s) => s.id === "diskon").summary).toBe("Opsional");
		expect(buildSteps({ ...walk, discount: 5 }).find((s) => s.id === "diskon").summary).toBe("Dipakai");
	});

	it("Bayar carries where the payment stands but never blocks or opens first", () => {
		const steps = buildSteps({ ...walk, bayar: { ok: false, summary: "Kurang Rp1.000" } });
		const bayar = steps.find((s) => s.id === "bayar");
		expect(bayar).toMatchObject({ ok: false, summary: "Kurang Rp1.000" });
		expect(firstOpenStep(steps)).toBe("bayar");
		expect(blockingSteps(steps)).toEqual([]);
	});
});

describe("tanggal lokal", () => {
	afterEach(() => vi.useRealTimers());

	it("rolls over at midnight (23.59 -> 00.01)", () => {
		vi.useFakeTimers();
		vi.setSystemTime(new Date(2026, 11, 19, 23, 59, 0));
		expect(localIso()).toBe("2026-12-19");
		vi.setSystemTime(new Date(2026, 11, 20, 0, 1, 0));
		expect(localIso()).toBe("2026-12-20");
	});

	it("at 03.00 local the day is the new day", () => {
		vi.useFakeTimers();
		vi.setSystemTime(new Date(2026, 11, 20, 3, 0, 0));
		expect(localIso()).toBe("2026-12-20");
	});

	it("formats dates for the cashier", () => {
		expect(tanggalId("2026-12-19")).toBe("19-12-2026");
		expect(tanggalId("")).toBe("");
		expect(tanggalPanjang("2026-12-20")).toBe("Minggu, 20 Desember 2026");
		expect(tanggalPanjang("2026-02-31")).toBe("");
	});
});

describe("validateTransaction", () => {
	const so = { isSalesOrder: true, deliveryDate: "2026-12-20", today: "2026-12-20", poNo: "" };

	it("is clean for today, a later day, and no PO", () => {
		expect(validateTransaction(so)).toEqual({ deliveryDate: null, poNo: null, umum: null });
		expect(validateTransaction({ ...so, deliveryDate: "2027-01-02" }).deliveryDate).toBeNull();
	});

	it("refuses yesterday and says the dates", () => {
		const out = validateTransaction({ ...so, deliveryDate: "2026-12-19" });
		expect(out.deliveryDate.text).toBe(
			"Tanggal pengiriman 19-12-2026 sudah lewat. Pilih hari ini (20-12-2026) atau tanggal sesudahnya di kotak tanggal di atas."
		);
	});

	it("refuses an empty date", () => {
		const out = validateTransaction({ ...so, deliveryDate: "" });
		expect(out.deliveryDate.text).toContain("belum diisi");
		expect(out.deliveryDate.text).toContain("20-12-2026");
	});

	it("checks the date again after midnight: a date picked at 23.59 is late at 00.01", () => {
		const picked = { ...so, today: "2026-12-19", deliveryDate: "2026-12-19" };
		expect(validateTransaction(picked).deliveryDate).toBeNull();
		expect(validateTransaction({ ...picked, today: "2026-12-20" }).deliveryDate).not.toBeNull();
	});

	it("does not check the date for a Sales Invoice", () => {
		expect(validateTransaction({ ...so, isSalesOrder: false, deliveryDate: "" }).deliveryDate).toBeNull();
	});

	it("refuses a PO number longer than the field", () => {
		expect(validateTransaction({ ...so, poNo: "A".repeat(PO_NO_MAX) }).poNo).toBeNull();
		const out = validateTransaction({ ...so, poNo: `${"A".repeat(PO_NO_MAX)}BC` });
		expect(out.poNo.text).toContain("142 huruf");
		expect(out.poNo.text).toContain("Hapus 2 huruf");
	});

	it("refuses control characters in the PO number, ignores surrounding spaces", () => {
		expect(validateTransaction({ ...so, poNo: "PO\n7" }).poNo.short).toBe("Nomor PO");
		expect(validateTransaction({ ...so, poNo: `  ${"A".repeat(PO_NO_MAX)}  ` }).poNo).toBeNull();
	});

	it("refuses a discount for a walk-in customer", () => {
		expect(validateTransaction({ ...so, walkInDiscount: true }).umum.text).toContain("tidak mendapat diskon");
	});
});

describe("Transaksi step with problems", () => {
	it("turns red with the first short reason and blocks Bayar", () => {
		const steps = buildSteps({ ...base, transaksiProblems: ["Tanggal pengiriman", "No. PO"] });
		expect(steps[0]).toMatchObject({ id: "transaksi", ok: false, problem: "Tanggal pengiriman" });
		expect(blockingSteps(steps).map((s) => s.id)).toEqual(["transaksi"]);
	});

	it("Bayar is routed to the first wrong step, other steps stay reachable", () => {
		const steps = buildSteps({
			...base,
			showDelivery: true,
			deliveryOk: false,
			transaksiProblems: ["No. PO"],
		});
		expect(firstOpenStep(steps)).toBe("transaksi");
		expect(blockingSteps(steps)[0].id).toBe("transaksi");
		expect(neighbours(steps, "transaksi").next.id).toBe("pengiriman");
		expect(keepActive(steps, "pengiriman")).toBe("pengiriman");
	});

	it("is green without problems", () => {
		expect(buildSteps(base)[0].ok).toBe(true);
	});
});

describe("fixHint", () => {
	it("is null when nothing is wrong", () => {
		expect(fixHint(buildSteps(base))).toBeNull();
	});

	it("names the first wrong field and its step, with an arrow", () => {
		const steps = buildSteps({ ...base, transaksiProblems: ["Tanggal pengiriman"] });
		expect(fixHint(steps)).toMatchObject({
			stepId: "transaksi",
			text: "Perbaiki tanggal pengiriman di langkah Transaksi →",
			more: 0,
		});
	});

	it("keeps an instruction as it is and counts the other problems", () => {
		const steps = buildSteps({
			...base,
			showDelivery: true,
			deliveryOk: false,
			showFaktur: true,
			fakturOk: false,
			transaksiProblems: ["Nomor PO"],
		});
		expect(fixHint(steps).text).toBe("Perbaiki nomor PO di langkah Transaksi → dan 2 lainnya");
		const delivery = buildSteps({ ...base, showDelivery: true, deliveryOk: false });
		expect(fixHint(delivery).text).toBe("Isi alamat pengiriman di langkah Pengiriman →");
	});

	it("on the phone the place is the fields above", () => {
		const steps = buildSteps({ ...base, transaksiProblems: ["Nomor PO"] });
		expect(fixHint(steps, "di isian di atas").text).toBe("Perbaiki nomor PO di isian di atas →");
	});
});
