import { formatRupiah } from "@/utils/angkaId";

/**
 * Ringkasan kembalian ke customer untuk popup tutup shift. Angkanya dihitung server
 * (`change_total`/`change_count` per company dan gabungan); di sini hanya disusun
 * menjadi teks yang bisa dibaca kasir.
 *
 * Kembalian yang dipakai membayar nota company lain (kelebihan transfer atau cara bayar
 * non-tunai lain, dibayarkan tunai ke nota lain) dipisah: `change_dipakai`. Yang tampil
 * sebagai "kembalian ke pelanggan" adalah `change_pelanggan`, yaitu uang yang benar-benar
 * keluar dari laci ke pelanggan (server lama tanpa kolom itu: `change_total`).
 * Kosong bila tidak ada kembalian maupun pindahan.
 */
const baca = (company, kunci, cadangan) => Number(company?.[kunci] ?? cadangan) || 0;

export function ringkasKembalian(closingData) {
	const dipakai = Number(closingData?.change_dipakai) || 0;
	const total = Number(closingData?.change_pelanggan ?? closingData?.change_total) || 0;
	const count = Number(closingData?.change_pelanggan_count ?? closingData?.change_count) || 0;
	if (total <= 0 && dipakai <= 0) return null;
	const perCompany = (closingData.companies || [])
		.map((c) => ({
			company: c.company,
			total: baca(c, "change_pelanggan", c.change_total),
			dipakai: baca(c, "change_dipakai", 0),
			count: Number(c.change_pelanggan_count ?? c.change_count) || 0,
		}))
		.filter((c) => c.total > 0 || c.dipakai > 0)
		.map((c) => ({
			...c,
			teks: `${formatRupiah(c.total)} (${__("{0} nota", [c.count])})`,
			dipakaiTeks: c.dipakai > 0 ? __("dipakai bayar nota company lain {0}", [formatRupiah(c.dipakai)]) : "",
		}));
	return {
		total,
		count,
		dipakai,
		teks: `${formatRupiah(total)} (${__("{0} nota", [count])})`,
		dipakaiTeks: dipakai > 0 ? __("Kembalian {0} dipakai bayar nota company lain", [formatRupiah(dipakai)]) : "",
		perCompany,
	};
}
