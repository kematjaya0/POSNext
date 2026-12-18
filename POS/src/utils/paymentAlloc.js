/**
 * Who pays what in the Bayar step: one row per payment, shared over the notas
 * (one per company). A preview for the cashier; the server decides on submit
 * (pos_next split_invoice) and follows the same order:
 *
 * 1. Customer credit pays the nota of its own company first, then the others.
 * 2. A transfer (or any row that names a company) pays the nota of that company.
 * 3. What is left of such a row pays the other notas (recorded between companies).
 * 4. Cash and rows without a company fill what is still owed, `cashOrder` first.
 * 5. Left over: a transfer row's excess is cash change (ticked) or customer credit;
 *    cash left over is plain change.
 */

const round = (n) => Math.round((Number(n) || 0) * 100) / 100;
const num = (n) => Math.max(0, Number(n) || 0);

/**
 * @typedef {{id: string|number, kind: string, to?: string, amount: number, kembali?: boolean}} PayRow
 * kind: "tunai" | "transfer" | "qris" | "debit" | "other" | "saldo"
 */

/**
 * @param {{notas: Array<{id: string, total: number}>, rows: PayRow[],
 *   credit?: Array<{co: string, amt: number}>, cashOrder?: string[]}} input
 */
export function allocate({ notas, rows, credit = [], cashOrder } = {}) {
	const due = {};
	const paid = {};
	const cashTo = {};
	const via = {};
	for (const nota of notas) {
		due[nota.id] = round(nota.total);
		paid[nota.id] = 0;
		cashTo[nota.id] = 0;
		via[nota.id] = 0;
	}
	const owed = (id) => round(due[id] - paid[id]);
	const pool = {};
	for (const source of credit) pool[source.co] = round((pool[source.co] || 0) + num(source.amt));
	const saldoMax = round(Object.values(pool).reduce((sum, v) => sum + v, 0));

	const lines = rows.map((row) => ({
		row,
		left: num(row.amount),
		own: 0,
		other: 0,
		used: {},
		cross: 0,
		over: 0,
	}));

	// 1. Customer credit: own company first, then the others.
	for (const line of lines) {
		if (line.row.kind !== "saldo") continue;
		line.left = Math.min(line.left, saldoMax);
		for (const pass of ["own", "other"]) {
			for (const nota of notas) {
				for (const co of Object.keys(pool)) {
					if ((pass === "own") !== (co === nota.id)) continue;
					const use = Math.min(line.left, pool[co], owed(nota.id));
					if (use <= 0) continue;
					line.left = round(line.left - use);
					pool[co] = round(pool[co] - use);
					paid[nota.id] = round(paid[nota.id] + use);
					line.used[nota.id] = round((line.used[nota.id] || 0) + use);
					if (co !== nota.id) line.cross = round(line.cross + use);
				}
			}
		}
		line.over = line.left;
		line.left = 0;
	}

	const named = (line) => line.row.kind !== "saldo" && line.row.to && due[line.row.to] !== undefined;
	// 2. Rows that name a company pay that company's nota.
	for (const line of lines) {
		if (!named(line)) continue;
		const use = Math.min(line.left, owed(line.row.to));
		line.own = use;
		line.left = round(line.left - use);
		paid[line.row.to] = round(paid[line.row.to] + use);
	}
	// 3. What is left of them pays the other notas.
	for (const line of lines) {
		if (!named(line) || line.left <= 0) continue;
		for (const nota of notas) {
			if (nota.id === line.row.to) continue;
			const use = Math.min(line.left, owed(nota.id));
			if (use <= 0) continue;
			line.other = round(line.other + use);
			line.left = round(line.left - use);
			paid[nota.id] = round(paid[nota.id] + use);
			via[nota.id] = round(via[nota.id] + use);
		}
	}
	// 4. Cash and rows without a company.
	let cash = round(
		lines
			.filter((line) => line.row.kind !== "saldo" && !named(line))
			.reduce((sum, line) => sum + line.left, 0)
	);
	const order = cashOrder?.length ? cashOrder : notas.map((nota) => nota.id);
	for (const id of order) {
		if (due[id] === undefined) continue;
		const use = Math.min(owed(id), cash);
		if (use <= 0) continue;
		cashTo[id] = use;
		paid[id] = round(paid[id] + use);
		cash = round(cash - use);
	}

	const kurang = {};
	for (const nota of notas) kurang[nota.id] = Math.max(0, owed(nota.id));
	const lebih = lines.filter((line) => named(line) && line.left > 0);
	const kembaliTransfer = round(
		lebih.filter((line) => line.row.kembali).reduce((sum, line) => sum + line.left, 0)
	);
	const saldo = round(
		lebih.filter((line) => !line.row.kembali).reduce((sum, line) => sum + line.left, 0)
	);
	const totalKurang = round(Object.values(kurang).reduce((sum, v) => sum + v, 0));
	return {
		due,
		paid,
		cashTo,
		via,
		kurang,
		totalKurang,
		lines,
		change: cash,
		kembaliTransfer,
		saldo,
		saldoMax,
	};
}

/**
 * Where a deleted row's amount goes: another row of the same nota, else the cash
 * row, else any row that names a company (that one is then paid between companies).
 * A deleted cash row hands each nota's share to a row of that nota; deleted credit
 * goes to the cash row, else any named row.
 * @returns {Array<{id: string|number, add: number}>} amounts to add to existing rows
 */
export function planRemove(rows, id, before) {
	const gone = rows.find((row) => row.id === id);
	if (!gone) return [];
	const rest = rows.filter((row) => row.id !== id);
	const named = (row) => row.kind !== "saldo" && row.kind !== "tunai" && row.to;
	const cashRow = rest.find((row) => row.kind === "tunai");
	const anyNamed = rest.find(named);
	if (gone.kind === "saldo") {
		const target = cashRow || anyNamed;
		return target && num(gone.amount) > 0 ? [{ id: target.id, add: num(gone.amount) }] : [];
	}
	if (gone.kind === "tunai") {
		const plan = [];
		for (const [nota, amount] of Object.entries(before?.cashTo || {})) {
			const target = rest.find((row) => named(row) && row.to === nota) || anyNamed;
			if (amount > 0 && target) plan.push({ id: target.id, add: amount });
		}
		return plan;
	}
	const amount = num(gone.amount);
	if (amount <= 0) return [];
	const target = rest.find((row) => named(row) && row.to === gone.to) || cashRow || anyNamed;
	return target ? [{ id: target.id, add: amount }] : [];
}

/**
 * Amounts that shrink the other rows when credit joins: credit goes first, so a row that now
 * pays too much is lowered by its excess; cash is lowered by what is left over.
 * @returns {Array<{id: string|number, amount: number}>} new amounts for the rows that change
 */
export function shrinkAfterCredit(input) {
	const first = allocate(input);
	const changes = new Map();
	for (const line of first.lines) {
		if (line.row.kind === "saldo" || line.row.kind === "tunai" || !line.row.to) continue;
		if (line.left > 0) changes.set(line.row.id, Math.max(0, round(num(line.row.amount) - line.left)));
	}
	const rows = input.rows.map((row) => (changes.has(row.id) ? { ...row, amount: changes.get(row.id) } : row));
	const second = allocate({ ...input, rows });
	const cashRow = rows.find((row) => row.kind === "tunai");
	if (cashRow && second.change > 0) {
		changes.set(cashRow.id, Math.max(0, round(num(cashRow.amount) - second.change)));
	}
	return [...changes].map(([id, amount]) => ({ id, amount }));
}
