/**
 * Transfer rows of the payment dialog: one row per physical transfer, each naming
 * the company that owns the receiving account. The server shares the money over
 * the invoices (pos_next split_invoice._explicit_transfers): an amount beyond the
 * row's own company settles the other invoice, what is left is cash change
 * (ticked per row) or customer credit.
 */

const round = (n) => Math.round((Number(n) || 0) * 100) / 100;

let nextId = 1;

/** A blank row; `defaults` carries sender/date for the customer. */
export function newRow(company, mode, amount = 0, defaults = {}) {
	return {
		id: nextId++,
		company,
		mode,
		amount: round(amount),
		pengirim: defaults.pengirim || "",
		tanggal: defaults.tanggal || "",
		bukti: "",
		uploading: false,
		kembalian: false,
	};
}

/**
 * Rows for the destinations the allocation proposes (one per company still owed).
 * A row of the same company and mode that existed before keeps its proof and tick.
 */
export function seedRows(destinations, previous = [], defaults = {}) {
	const kept = new Map();
	for (const row of previous) {
		const key = `${row.company}|${row.mode}`;
		if (!kept.has(key)) kept.set(key, row);
	}
	return destinations
		.filter((destination) => destination.amount > 0)
		.map((destination) => {
			const mode = destination.modes[0];
			const old = kept.get(`${destination.company}|${mode}`);
			const row = newRow(destination.company, mode, destination.amount, defaults);
			if (old) Object.assign(row, { ...old, id: row.id, amount: row.amount });
			return row;
		});
}

/** Transfer total per mode of payment. */
export function totalsByMode(rows) {
	const totals = Object.create(null);
	for (const row of rows) totals[row.mode] = round((totals[row.mode] || 0) + row.amount);
	return totals;
}

export function setRowAmount(rows, id, amount) {
	return rows.map((row) => (row.id === id ? { ...row, amount: Math.max(0, round(amount)) } : row));
}

/**
 * Delete a row. Its amount goes to another transfer of the same company, else to
 * cash (when the shop takes cash), else to a row of the other company.
 * @returns {{rows: Array, moved: {to: "same"|"cash"|"other"|"none", amount: number, id?: number}}}
 */
export function removeRow(rows, id, { hasCash = true } = {}) {
	const gone = rows.find((row) => row.id === id);
	if (!gone) return { rows, moved: { to: "none", amount: 0 } };
	const rest = rows.filter((row) => row.id !== id);
	const amount = gone.amount;
	if (amount <= 0) return { rows: rest, moved: { to: "none", amount: 0 } };
	const same = rest.find((row) => row.company === gone.company);
	if (same) return merge(rest, same.id, amount, "same");
	if (hasCash) return { rows: rest, moved: { to: "cash", amount } };
	const other = rest[0];
	if (other) return merge(rest, other.id, amount, "other");
	return { rows: rest, moved: { to: "none", amount } };
}

function merge(rows, id, amount, to) {
	return {
		rows: rows.map((row) => (row.id === id ? { ...row, amount: round(row.amount + amount) } : row)),
		moved: { to, amount, id },
	};
}

/**
 * Money beyond the sale: what was tendered minus the grand total. Only a transfer
 * can be ticked as cash change here; cash overpaid is ordinary change.
 */
export function transferExcess(rows, totalPaid, grandTotal) {
	const transfer = rows.reduce((sum, row) => sum + row.amount, 0);
	return round(Math.min(transfer, Math.max(0, totalPaid - grandTotal)));
}

/** The walk-in customer has no balance to keep an excess in, so it must be ticked. */
export function excessProblem(rows, { excess, walkIn }) {
	if (excess <= 0) return null;
	if (rows.some((row) => row.kembalian)) return null;
	if (!walkIn) return null;
	return "walk-in-excess";
}

/** Rows as the server reads them (`nextend_transfer_per_tujuan`). */
export function entriesPayload(rows, { fallbackSender = "", today = "" } = {}) {
	return rows
		.filter((row) => row.amount > 0)
		.map((row) => ({
			id: row.id,
			company: row.company,
			mode: row.mode,
			amount: row.amount,
			pengirim: (row.pengirim || "").trim() || fallbackSender,
			tanggal: row.tanggal || today,
			bukti: row.bukti || null,
			kembalian_tunai: Boolean(row.kembalian),
		}));
}

/** Cash change that is not from a transfer: the amount the basket's change holds beyond the excess. */
export function cashChange(totalPaid, grandTotal, rows) {
	const transfer = rows.reduce((sum, row) => sum + row.amount, 0);
	return round(Math.max(0, totalPaid - Math.max(grandTotal, transfer)));
}
