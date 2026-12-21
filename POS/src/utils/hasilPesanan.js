/**
 * Baris angka untuk dialog hasil pesanan (Sales Order PT + CV).
 * Pesanan baru wajib lunas, jadi tidak ada lagi "DP": yang ada Dibayar, Kembalian,
 * dan kelebihan transfer satu company yang dibayarkan tunai ke pesanan company lain.
 *
 * `info` = jawaban server: { grand_total, dibayar, kembalian, pindah_tunai: [{dari, ke, amount}] }
 */
export function hasilPesananBaris(info, format) {
	const n = (v) => Number(v) || 0;
	const baris = [];
	if (info?.grand_total != null) baris.push({ kunci: "total", label: "Total pesanan", nilai: format(n(info.grand_total)) });
	baris.push({ kunci: "dibayar", label: "Dibayar", nilai: format(n(info?.dibayar)) });
	const pindah = (info?.pindah_tunai || []).filter((p) => n(p.amount) > 0);
	for (const [i, p] of pindah.entries()) {
		baris.push({
			kunci: `pindah-${i}`,
			label: p.dari && p.ke ? `Kembalian ${p.dari} → tunai pesanan ${p.ke}` : "Kembalian dibayarkan tunai ke pesanan lain",
			nilai: format(n(p.amount)),
		});
	}
	if (n(info?.kembalian) > 0) {
		baris.push({ kunci: "kembalian", label: "Kembalian ke pelanggan", nilai: format(n(info.kembalian)) });
	}
	return baris;
}
