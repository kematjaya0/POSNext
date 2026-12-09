import { formatRupiah } from "@/utils/angkaId";

/**
 * Ringkasan kembalian ke customer untuk popup tutup shift. Angkanya dihitung server
 * (`change_total`/`change_count` per company dan gabungan); di sini hanya disusun
 * menjadi teks yang bisa dibaca kasir. Kosong bila tidak ada kembalian.
 */
export function ringkasKembalian(closingData) {
	const total = Number(closingData?.change_total) || 0;
	const count = Number(closingData?.change_count) || 0;
	if (total <= 0) return null;
	const perCompany = (closingData.companies || [])
		.filter((c) => Number(c.change_total) > 0)
		.map((c) => ({
			company: c.company,
			total: Number(c.change_total),
			count: Number(c.change_count) || 0,
			teks: `${formatRupiah(Number(c.change_total))} (${__("{0} nota", [Number(c.change_count) || 0])})`,
		}));
	return {
		total,
		count,
		teks: `${formatRupiah(total)} (${__("{0} nota", [count])})`,
		perCompany,
	};
}
