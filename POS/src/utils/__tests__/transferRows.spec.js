import { describe, expect, it, vi } from "vitest";
import {
	cashChange,
	entriesPayload,
	newRow,
	removeRow,
	seedRows,
	setRowAmount,
	totalsByMode,
	transferExcess,
} from "../transferRows";

const dest = (company, amount, mode = "BCA") => ({ company, amount, modes: [mode] });

describe("transfer rows", () => {
	it("defaults new transfers to now and preserves an edited time when reseeding", () => {
		vi.useFakeTimers();
		try {
			vi.setSystemTime(new Date(2026, 11, 23, 9, 5));
			const row = newRow("PT", "BCA", 100);
			expect(row.jam).toBe("09:05");
			row.jam = "08:40";
			vi.setSystemTime(new Date(2026, 11, 23, 10, 20));
			const [kept] = seedRows([dest("PT", 150)], [row]);
			expect(kept.jam).toBe("08:40");
			expect(entriesPayload([kept])[0].jam).toBe("08:40");
			expect(newRow("CV", "BCA", 100).jam).toBe("10:20");
		} finally {
			vi.useRealTimers();
		}
	});

	it("starts with one row per company still owed", () => {
		const rows = seedRows([dest("PT", 1665000), dest("CV", 335000), dest("X", 0)]);
		expect(rows.map((r) => [r.company, r.amount])).toEqual([["PT", 1665000], ["CV", 335000]]);
	});

	it("keeps the proof of a row that survives a new proposal", () => {
		const [first] = seedRows([dest("PT", 100)]);
		first.bukti = "/private/files/a.jpg";
		const [again] = seedRows([dest("PT", 150)], [first]);
		expect(again.bukti).toBe("/private/files/a.jpg");
		expect(again.amount).toBe(150);
		expect(again.id).not.toBe(first.id);
	});

	it("totals the transfers per mode (C16: two transfers to one account)", () => {
		const rows = [newRow("PT", "BCA", 1000000), newRow("PT", "BCA", 665000), newRow("CV", "BCA", 335000)];
		expect(totalsByMode(rows)).toEqual({ BCA: 2000000 });
	});

	it("sets a row amount and never goes below zero", () => {
		const [row] = [newRow("PT", "BCA", 10)];
		expect(setRowAmount([row], row.id, 2000000)[0].amount).toBe(2000000);
		expect(setRowAmount([row], row.id, -5)[0].amount).toBe(0);
	});

	describe("delete", () => {
		it("moves the amount to the same company's other transfer first", () => {
			const a = newRow("PT", "BCA", 1000000);
			const b = newRow("PT", "BCA", 665000);
			const c = newRow("CV", "BCA", 335000);
			const { rows, moved } = removeRow([a, b, c], b.id);
			expect(moved).toMatchObject({ to: "same", amount: 665000, id: a.id });
			expect(rows.find((r) => r.id === a.id).amount).toBe(1665000);
		});

		it("then to cash", () => {
			const a = newRow("PT", "BCA", 1665000);
			const c = newRow("CV", "BCA", 335000);
			const { rows, moved } = removeRow([a, c], c.id);
			expect(moved).toEqual({ to: "cash", amount: 335000 });
			expect(rows).toHaveLength(1);
		});

		it("then to the other company's row when the shop takes no cash", () => {
			const a = newRow("PT", "BCA", 1665000);
			const c = newRow("CV", "BCA", 335000);
			const { rows, moved } = removeRow([a, c], c.id, { hasCash: false });
			expect(moved.to).toBe("other");
			expect(rows[0].amount).toBe(2000000);
		});

		it("deleting the last row with no cash leaves nothing to move", () => {
			const a = newRow("PT", "BCA", 100);
			expect(removeRow([a], a.id, { hasCash: false }).moved.to).toBe("none");
		});

		it("an unknown or empty row changes nothing", () => {
			const a = newRow("PT", "BCA", 100);
			expect(removeRow([a], 9999).rows).toEqual([a]);
			const z = newRow("CV", "BCA", 0);
			expect(removeRow([a, z], z.id).moved.to).toBe("none");
		});
	});

	describe("excess and change (C14)", () => {
		it("excess is the transfer beyond the total", () => {
			const rows = [newRow("PT", "BCA", 1680000)];
			expect(transferExcess(rows, 1680000, 1665000)).toBe(15000);
			expect(transferExcess(rows, 1665000, 1665000)).toBe(0);
		});

		it("cash overpaid is not transfer excess", () => {
			const rows = [newRow("PT", "BCA", 1000000)];
			expect(transferExcess(rows, 1700000, 1665000)).toBe(35000);
			expect(cashChange(1700000, 1665000, rows)).toBe(35000);
			expect(cashChange(1700000, 1665000, [newRow("PT", "BCA", 1700000)])).toBe(0);
		});

		it("has no tick any more: rows carry no kembalian flag and the payload does not send one", () => {
			const [row] = [newRow("PT", "BCA", 1680000)];
			expect(row).not.toHaveProperty("kembalian");
			expect(entriesPayload([row])[0]).not.toHaveProperty("kembalian_tunai");
		});
	});

	it("builds the entries the server reads with the cashier's transfer time", () => {
		const row = newRow("PT", "BCA", 2000000, { tanggal: "2026-12-18", jam: "09:05" });
		const [entry] = entriesPayload([row, newRow("CV", "BCA", 0)], { fallbackSender: "Budi", today: "2026-12-17" });
		expect(entry).toEqual({
			id: row.id,
			company: "PT",
			mode: "BCA",
			amount: 2000000,
			pengirim: "Budi",
			tanggal: "2026-12-18",
			jam: "09:05",
			bukti: null,
		});
		expect(entry).not.toHaveProperty("referensi");
	});
});
