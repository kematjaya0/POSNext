import { describe, expect, it } from "vitest";
import { blockingSteps, buildSteps, firstOpenStep, keepActive, neighbours } from "../paymentSteps";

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
