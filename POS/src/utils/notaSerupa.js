// Peringatan untuk penyetuju: nota lain yang persis sama sudah ada hari ini
// (nextend.sales_approval.nota_serupa). Tidak memblokir apa pun.
export function peringatanNotaGanda(rows) {
	if (!rows?.length) return "";
	const daftar = rows
		.map((row) => __("{0} pukul {1}, {2}", [row.name, row.jam, row.status]))
		.join("; ");
	return __("Kemungkinan nota ganda: {0}. Pastikan ke kasir sebelum menyetujui.", [daftar]);
}
