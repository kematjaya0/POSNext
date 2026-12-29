import { describe, expect, it } from "vitest";
import { allocate, planRemove, shrinkAfterCredit } from "../paymentAlloc";

const notas = [
	{ id: "PT", total: 1665000 },
	{ id: "CV", total: 335000 },
];
const cashOrder = ["CV", "PT"];
const credit = [
	{ co: "CV", amt: 500000 },
	{ co: "PT", amt: 50000 },
];
const t = (id, to, amount, extra = {}) => ({ id, kind: "transfer", to, amount, ...extra });
const run = (rows, extra = {}) => allocate({ notas, rows, cashOrder, credit, ...extra });

describe("allocate", () => {
	it("two accounts: each transfer pays its own nota", () => {
		const a = run([t(1, "PT", 1665000), t(2, "CV", 335000)]);
		expect(a.totalKurang).toBe(0);
		expect(a.via).toEqual({ PT: 0, CV: 0 });
		expect(a.change).toBe(0);
		expect(a.kembaliTransfer).toBe(0);
		expect(a.lines.map((l) => [l.own, l.other])).toEqual([[1665000, 0], [335000, 0]]);
	});

	it("excess of the PT transfer is change, paid as cash into the CV nota", () => {
		const a = run([t(1, "PT", 2000000)]);
		expect(a.totalKurang).toBe(0);
		expect(a.via.CV).toBe(335000);
		expect(a.lines[0].own).toBe(1665000);
		expect(a.lines[0].other).toBe(335000);
		expect(a.lines[0].pindah).toBe(335000);
		expect(a.lines[0].pindahKe).toBe("CV");
		expect(a.lines[0].left).toBe(0);
	});

	it("the whole excess moves to the other nota; what stays over belongs to the receiving company", () => {
		const two = [
			{ id: "PT", total: 200000 },
			{ id: "CV", total: 50000 },
		];
		const a = allocate({ notas: two, rows: [t(1, "PT", 400000)] });
		expect(a.lines[0].pindah).toBe(200000);
		expect(a.lines[0].other).toBe(50000);
		expect(a.lines[0].left).toBe(150000);
		expect(a.lines[0].leftAt).toBe("CV");
		expect(a.kembaliTransfer).toBe(150000);
		expect(a).not.toHaveProperty("saldo");
	});

	it("reverse direction: CV transfer pays PT in cash and the leftover stays with PT", () => {
		const two = [
			{ id: "PT", total: 200000 },
			{ id: "CV", total: 50000 },
		];
		const a = allocate({ notas: two, rows: [t(1, "CV", 400000)] });
		expect(a.lines[0].pindah).toBe(350000);
		expect(a.lines[0].pindahKe).toBe("PT");
		expect(a.lines[0].left).toBe(150000);
		expect(a.lines[0].leftAt).toBe("PT");
	});

	it("any non-cash row that names a company follows the same rule (QRIS combined with a transfer)", () => {
		const two = [
			{ id: "PT", total: 200000 },
			{ id: "CV", total: 50000 },
		];
		const a = allocate({
			notas: two,
			rows: [t(1, "PT", 150000), { id: 2, kind: "qris", to: "CV", amount: 150000 }],
		});
		expect(a.totalKurang).toBe(0);
		expect(a.lines[1].pindah).toBe(100000);
		expect(a.lines[1].pindahKe).toBe("PT");
		expect(a.lines[1].left).toBe(50000);
		expect(a.kembaliTransfer).toBe(50000);
	});

	it("both companies with excess: no chain, each keeps its own excess", () => {
		const two = [
			{ id: "PT", total: 200000 },
			{ id: "CV", total: 50000 },
		];
		const a = allocate({ notas: two, rows: [t(1, "PT", 300000), t(2, "CV", 80000)] });
		expect(a.lines.map((l) => l.pindah)).toEqual([0, 0]);
		expect(a.lines.map((l) => l.left)).toEqual([100000, 30000]);
	});

	it("C14: CV transfer too high leaves an excess that is always cash change to the customer", () => {
		const a = run([t(1, "PT", 1665000), t(2, "CV", 350000)]);
		expect(a.kembaliTransfer).toBe(15000);
		expect(a.lines[1].left).toBe(15000);
	});

	it("PT transfer pays both and the final excess is cash change", () => {
		const a = run([t(1, "PT", 2050000)]);
		expect(a.totalKurang).toBe(0);
		expect(a.lines[0].other).toBe(335000);
		expect(a.kembaliTransfer).toBe(50000);
	});

	it("two transfers to the same account", () => {
		const a = run([t(1, "PT", 1000000), t(2, "PT", 665000), t(3, "CV", 335000)]);
		expect(a.totalKurang).toBe(0);
		expect(a.lines.map((l) => l.own)).toEqual([1000000, 665000, 335000]);
	});

	it("customer credit goes first, own company first, then across", () => {
		const a = run([{ id: "s", kind: "saldo", amount: 550000 }, t(1, "PT", 1450000)]);
		expect(a.lines[0].used).toEqual({ CV: 335000, PT: 215000 });
		expect(a.lines[0].cross).toBe(165000);
		expect(a.totalKurang).toBe(0);
	});

	it("credit is capped at the balance", () => {
		const a = run([{ id: "s", kind: "saldo", amount: 900000 }]);
		expect(a.lines[0].over).toBe(0);
		expect(a.paid.PT + a.paid.CV).toBe(550000);
		expect(a.totalKurang).toBe(2000000 - 550000);
	});

	it("cash covers CV first, then PT; leftover is change", () => {
		const a = run([{ id: "c", kind: "tunai", amount: 500000 }]);
		expect(a.cashTo).toEqual({ PT: 165000, CV: 335000 });
		expect(a.kurang.PT).toBe(1500000);
		const b = run([{ id: "c", kind: "tunai", amount: 2100000 }]);
		expect(b.totalKurang).toBe(0);
		expect(b.change).toBe(100000);
	});

	it("walk-in cash only", () => {
		const a = allocate({ notas, rows: [{ id: "c", kind: "tunai", amount: 2000000 }], cashOrder });
		expect(a.totalKurang).toBe(0);
		expect(a.saldoMax).toBe(0);
		expect(a.change).toBe(0);
	});

	it("rows without a company (QRIS) act like cash", () => {
		const a = run([{ id: "q", kind: "qris", amount: 335000 }]);
		expect(a.cashTo.CV).toBe(335000);
	});

	it("a single nota sale", () => {
		const a = allocate({
			notas: [{ id: "PT", total: 87000 }],
			rows: [t(1, "PT", 90000)],
		});
		expect(a.kembaliTransfer).toBe(3000);
	});
});

describe("planRemove", () => {
	it("moves a deleted CV transfer to the PT transfer and writes it as paid between companies", () => {
		const rows = [t(1, "PT", 1665000), t(2, "CV", 335000)];
		const plan = planRemove(rows, 2, run(rows));
		expect(plan).toEqual([{ id: 1, add: 335000 }]);
		const after = run([t(1, "PT", 2000000)]);
		expect(after.via.CV).toBe(335000);
	});

	it("prefers another row of the same nota, then cash, then any named row", () => {
		const rows = [t(1, "PT", 1000000), t(2, "PT", 665000), { id: 3, kind: "tunai", amount: 335000 }];
		expect(planRemove(rows, 2, run(rows))).toEqual([{ id: 1, add: 665000 }]);
		const lone = [t(1, "PT", 1665000), { id: 3, kind: "tunai", amount: 335000 }];
		expect(planRemove(lone, 1, run(lone))).toEqual([{ id: 3, add: 1665000 }]);
	});

	it("deleting cash gives each nota's share to a row of that nota", () => {
		const rows = [t(1, "PT", 1000000), t(2, "CV", 100000), { id: 3, kind: "tunai", amount: 800000 }];
		const before = run(rows);
		const plan = planRemove(rows, 3, before);
		expect(plan).toContainEqual({ id: 2, add: 235000 });
		expect(plan).toContainEqual({ id: 1, add: 565000 });
	});

	it("deleting credit goes to cash, else a named row; deleting the last row drops it", () => {
		const rows = [{ id: 9, kind: "saldo", amount: 550000 }, t(1, "PT", 1450000)];
		expect(planRemove(rows, 9, run(rows))).toEqual([{ id: 1, add: 550000 }]);
		expect(planRemove([t(1, "PT", 5)], 1, run([t(1, "PT", 5)]))).toEqual([]);
	});
});

describe("shrinkAfterCredit", () => {
	it("lowers the transfer by what the credit now pays", () => {
		const rows = [{ id: "s", kind: "saldo", amount: 550000 }, t(1, "PT", 1665000), t(2, "CV", 335000)];
		const changes = shrinkAfterCredit({ notas, rows, credit, cashOrder });
		const amounts = Object.fromEntries(changes.map((c) => [c.id, c.amount]));
		expect(amounts[2]).toBe(0);
		expect(amounts[1]).toBe(1450000);
	});
});

describe("a row naming a company that is not in the sale", () => {
	it("pays nothing and is never counted as cash", () => {
		const result = allocate({
			notas: [{ id: "PT", total: 100 }],
			rows: [{ id: 1, kind: "transfer", to: "CV", amount: 100 }],
		});
		expect(result.totalKurang).toBe(100);
		expect(result.change).toBe(0);
	});
});
