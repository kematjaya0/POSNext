/**
 * Hitungan layar Tutup Shift (tiga langkah). Murni, tanpa Vue, supaya bisa diuji.
 *
 * Kasir tidak menghitung uang (keputusan user 2026-12-23): nilai penutupan semua metode bayar
 * = angka sistem, ditetapkan server (`_periksa` di nextend/tutup_shift.py).
 */

import { formatRupiah } from "./angkaId";

/** Rupiah yang tidak pecah baris di tengah ("Rp" dan angkanya satu kesatuan). */
export const rupiahRapat = (n) => formatRupiah(n).replace(/ /g, "\u00a0");

const angka = (v) => Number.parseFloat(v) || 0;

/** 9100000 -> "9.100.000"; null/"" -> "". */
export function tulisRupiah(nilai) {
	if (nilai === null || nilai === undefined || nilai === "") return "";
	return Number(nilai).toLocaleString("id-ID", { maximumFractionDigits: 0 });
}

/**
 * Alasan Setujui & kirim belum bisa ditekan, satu kalimat; kosong = boleh.
 * Urutan = urutan yang dikerjakan kasir.
 */
export function alasanBelumBisaKirim({ menunggu, rows = [], disetujui, adaCompany, menungguHp = false }) {
	if (!adaCompany) return __("Data tutup shift belum termuat.");
	if (menunggu > 0) {
		const jumlah = (keadaan) => rows.filter((r) => r.keadaan === keadaan).length;
		if (jumlah("ditolak") === menunggu)
			return __("{0} transaksi ditolak treasury: ganti cara bayar atau batalkan", [menunggu]);
		if (jumlah("gagal_terbit") === menunggu)
			return __("{0} transaksi gagal terbit: terbitkan ulang atau batalkan", [menunggu]);
		if (jumlah("harga_ditolak") === menunggu)
			return __("{0} transaksi harganya ditolak: kembalikan uang lalu batalkan", [menunggu]);
		if (jumlah("persetujuan_harga") === menunggu)
			return __("{0} transaksi menunggu persetujuan harga: tunggu, kirim ulang, atau batalkan", [menunggu]);
		if (["ditolak", "gagal_terbit", "harga_ditolak", "persetujuan_harga"].some(jumlah))
			return __("Selesaikan dulu {0} transaksi di daftar belum selesai", [menunggu]);
		return __("Tunggu {0} transfer selesai dicek treasury", [menunggu]);
	}
	if (menungguHp) return __("Menunggu persetujuan dari HP penyetuju");
	if (!disetujui) return __("Minta persetujuan penyetuju dulu");
	return "";
}

/** "MAJU JAYA PT" -> "PT"; nama yang tidak berujung PT/CV dipakai utuh. */
export function singkatanCompany(nama) {
	const m = String(nama).match(/(?:^|[\s,])(PT|CV)\.?\s*$/i) || String(nama).match(/^(PT|CV)\.?\s/i);
	return m ? m[1].toUpperCase() : nama;
}

/** Fungsi nama company -> label; nama kembar (dua PT) dipakai utuh. */
export function buatLabelCompany(companies) {
	return (nama) => {
		const label = singkatanCompany(nama);
		const kembar = companies.filter((c) => singkatanCompany(c.company) === label).length > 1;
		return kembar ? nama : label;
	};
}

/** Uang masuk bersih sebuah baris rekonsiliasi (tanpa saldo awal; retur dan kembalian sudah terhitung). */
const masukBersih = (p) => angka(p.expected_amount) - angka(p.opening_amount);

/**
 * Angka kartu Ringkasan/Kirim.
 *  - omset: uang masuk bersih semua metode setelah retur (tunai = diterima - kembalian - retur
 *    tunai, tanpa saldo awal), per company di `omsetPerCompany`.
 *  - tunaiSistem: tunai seharusnya menurut sistem = saldo awal + tunai masuk bersih.
 *  - nonTunai: transfer/QRIS/dll masuk bersih.
 */
export function hitungKartu(companies, cashMode) {
	const perCompany = companies.map((c) => {
		const rows = c.payment_reconciliation || [];
		const omset = rows.reduce((s, p) => s + masukBersih(p), 0);
		const tunai = rows.filter((p) => p.mode_of_payment === cashMode);
		return {
			company: c.company,
			omset,
			nonTunai: omset - tunai.reduce((s, p) => s + masukBersih(p), 0),
			tunaiSistem: tunai.reduce((s, p) => s + angka(p.expected_amount), 0),
			saldoAwal: rows.reduce((s, p) => s + angka(p.opening_amount), 0),
		};
	});
	const jumlah = (k) => perCompany.reduce((s, c) => s + c[k], 0);
	return {
		perCompany,
		omset: jumlah("omset"),
		nonTunai: jumlah("nonTunai"),
		tunaiSistem: jumlah("tunaiSistem"),
		saldoAwal: jumlah("saldoAwal"),
	};
}

/**
 * Tabel Ringkasan: satu baris per metode bayar, nilai per company (urutan `companies`) dan
 * total; baris `total` = omset. Tunai paling atas.
 * @returns {{kolom: string[], baris: Array, total: {nilai: number[], total: number}}}
 */
export function tabelMetode(companies, cashMode) {
	const per = new Map();
	companies.forEach((c, i) => {
		for (const p of c.payment_reconciliation || []) {
			const ada = per.get(p.mode_of_payment) || {
				mode_of_payment: p.mode_of_payment,
				is_cash: p.mode_of_payment === cashMode,
				nilai: companies.map(() => 0),
			};
			ada.nilai[i] += masukBersih(p);
			per.set(p.mode_of_payment, ada);
		}
	});
	const baris = [...per.values()]
		.sort((a, b) => Number(b.is_cash) - Number(a.is_cash))
		.map((r) => ({ ...r, total: r.nilai.reduce((s, n) => s + n, 0) }));
	const nilai = companies.map((_, i) => baris.reduce((s, r) => s + r.nilai[i], 0));
	return { kolom: companies.map((c) => c.company), baris, total: { nilai, total: nilai.reduce((s, n) => s + n, 0) } };
}
