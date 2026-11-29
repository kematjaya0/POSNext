/**
 * Down payment of a Sales Order split per company (nextend POS Terpadu PT/CV).
 *
 * Mirrors nextend.penjualan_grup.alokasi: the server re-checks the cashier's
 * split with validasi_dp and uses bagi_dp_default when none is sent.
 */

const round = (n) => Math.round((Number(n) || 0) * 100) / 100;

/**
 * @typedef {Object} DpGroup
 * @property {string} company
 * @property {string} [abbr]
 * @property {number|boolean} [is_pkp] - the PT (PKP company)
 * @property {number} sisa - what the company's order still bills, PPN included
 */

/**
 * The proposed split, `{company: amount}`. One order takes everything; two
 * orders: the CV half rounded down to `unit`, the PT the rest, and what an
 * order cannot take moves to the other one.
 * @param {number} total
 * @param {DpGroup[]} groups
 */
export function defaultDpSplit(total, groups, unit = 1000) {
	const amount = round(total);
	if (!groups?.length) return {};
	if (groups.length === 1) return { [groups[0].company]: amount };

	// PT (PKP) first, stable for equal flags - urutan_bayar
	const [pt, cv] = [...groups].sort((a, b) => Boolean(b.is_pkp) - Boolean(a.is_pkp));
	const split = { [pt.company]: 0, [cv.company]: 0 };
	split[cv.company] = Math.floor(amount / 2 / unit + 1e-9) * unit;
	split[pt.company] = round(amount - split[cv.company]);
	for (const [from, to] of [
		[pt, cv],
		[cv, pt],
	]) {
		const over = round(split[from.company] - Math.max(0, round(from.sisa)));
		if (over > 0) {
			split[from.company] = Math.max(0, round(from.sisa));
			split[to.company] = round(split[to.company] + over);
		}
	}
	return split;
}

/**
 * What is wrong with the cashier's split, worded for the customer:
 * `{rows: {company: message}, total: message|null}` - empty when valid.
 * @param {number} total - down payment received (change excluded)
 * @param {Object<string, number>} split
 * @param {DpGroup[]} groups
 * @param {(amount: number) => string} format - currency formatter
 */
export function dpSplitProblems(total, split, groups, format) {
	const rows = {};
	const label = (group) => __("SO {0}", [group.abbr || group.company]);
	for (const group of groups || []) {
		const amount = round(split?.[group.company]);
		if (amount < 0) {
			rows[group.company] = __("DP {0} tidak boleh minus. Isi 0 bila tidak ada DP untuk {0}.", [
				label(group),
			]);
		} else if (amount > round(group.sisa)) {
			rows[group.company] = __("DP {0} {1} melebihi sisa tagihan {0} {2}.", [
				label(group),
				format(amount),
				format(round(group.sisa)),
			]);
		}
	}
	const splitTotal = round((groups || []).reduce((sum, g) => sum + round(split?.[g.company]), 0));
	const diff = round(round(total) - splitTotal);
	let message = null;
	if (Math.abs(diff) >= 0.01) {
		const names = (groups || []).map(label).join(__(" dan "));
		message = __(
			diff > 0
				? "DP belum terbagi {0}. Jumlah DP {1} harus sama dengan total DP {2}."
				: "DP terbagi lebih {0}. Jumlah DP {1} harus sama dengan total DP {2}.",
			[format(Math.abs(diff)), names, format(round(total))]
		);
	}
	return { rows, total: message };
}
