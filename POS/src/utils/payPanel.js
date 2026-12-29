/** Parts of the Bayar panel (PaymentBayar) shared by a new payment and a replacement payment. */

/** Transfers treasury will check, each with the notas it pays. `payRows` is usePayRows(). */
export function cekTreasury(payRows, money) {
	const { lines } = payRows.alloc.value;
	return payRows.rowsView.value
		.map((view, index) => ({ view, line: lines[index] }))
		.filter(({ view }) => view.treasury && view.amount > 0)
		.map(({ view, line }, i) => {
			const untuk = payRows.notas.value
				.map((n) => {
					const amount = n.id === view.to ? line.own : line.other;
					return amount > 0 ? `nota ${n.name} ${money(amount)}` : "";
				})
				.filter(Boolean)
				.join(" + ");
			return {
				n: i + 1,
				title: `${view.account ? `${view.account.bank} ${view.account.nomor}` : view.toName} · ${money(view.amount)}`,
				text: `Untuk ${untuk || "—"}${line.left > 0 ? ` · lebih ${money(line.left)}` : ""}`,
			};
		});
}

/** Change of one company's account paid as cash into the other company's nota. */
export function pindahTunai(payRows) {
	const notas = payRows.notas.value;
	return payRows.alloc.value.lines
		.filter((line) => line.pindah > 0)
		.map((line) => ({
			dari: notas.find((n) => n.id === line.row.to)?.short || line.row.to,
			ke: notas.find((n) => n.id === line.pindahKe)?.name || line.pindahKe,
			amount: line.pindah,
		}));
}
