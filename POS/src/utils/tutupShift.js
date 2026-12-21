/**
 * Hitungan layar Tutup Shift (empat langkah). Murni, tanpa Vue, supaya bisa diuji.
 *
 * Kasir menghitung tunai SEKALI untuk satu laci. Sistem membaginya otomatis (tidak bisa
 * diedit): company lain tepat sebesar seharusnya, seluruh selisih masuk ke company yang
 * diproses dulu (pemilik rekening transfer terbesar, bila tidak ada company POS Profile). Transfer dan QRIS tidak dihitung kasir; angkanya diisi server (yang
 * sudah Diterima treasury).
 */

import { formatRupiah } from "./angkaId";

/** Rupiah yang tidak pecah baris di tengah ("Rp" dan angkanya satu kesatuan). */
export const rupiahRapat = (n) => formatRupiah(n).replace(/ /g, "\u00a0");

const angka = (v) => Number.parseFloat(v) || 0;
const sama = (a, b) => Math.abs(angka(a) - angka(b)) < 0.01;

/** Baris metode tunai sebuah company, atau null. */
export function barisTunai(company, cashMode) {
	return (company.payment_reconciliation || []).find((p) => p.mode_of_payment === cashMode) || null;
}

/** "9100000" -> 9100000; titik/koma/spasi diabaikan, kosong -> null. */
export function bacaRupiah(teks) {
	const digit = String(teks ?? "").replace(/\D/g, "");
	return digit === "" ? null : Number(digit);
}

/** 9100000 -> "9.100.000"; null/"" -> "". */
export function tulisRupiah(nilai) {
	if (nilai === null || nilai === undefined || nilai === "") return "";
	return Number(nilai).toLocaleString("id-ID", { maximumFractionDigits: 0 });
}

/**
 * Company yang menampung seluruh selisih tunai laci: selalu CV, yaitu company selain
 * company POS Profile (keputusan user 2026-12-21). Hanya satu company = company itu;
 * profil tidak dikenal = company terakhir di daftar. Sama dengan `company_penampung` di tutup_shift.py.
 */
export function companyPenampung(companies, companyProfil = null) {
	const nama = companies.map((c) => c.company);
	// Profil tidak dikenal: company terakhir di daftar (urutan data PT lalu CV).
	if (!nama.includes(companyProfil)) return nama[nama.length - 1] ?? null;
	return nama.find((n) => n !== companyProfil) ?? companyProfil;
}

/**
 * Bagi total tunai ke company. Company lain tepat sebesar seharusnya (selisih 0);
 * company penampung (CV) mendapat sisanya, jadi seluruh selisih ada di sana. Bagian CV
 * boleh negatif (CV memberi kembalian dari laci, atau laci kurang). Jumlah bagian = total.
 * Sama dengan `bagi_tunai` di tutup_shift.py.
 * @returns {Record<string, number>} company -> bagian
 */
export function bagiTunai(total, companies, cashMode, companyProfil = null) {
	const penampung = companyPenampung(companies, companyProfil);
	const bagian = {};
	for (const c of companies) {
		if (c.company === penampung) continue;
		bagian[c.company] = angka(barisTunai(c, cashMode)?.expected_amount);
	}
	if (penampung !== null) {
		const lain = Object.values(bagian).reduce((s, v) => s + v, 0);
		bagian[penampung] = Math.round((angka(total) - lain) * 100) / 100;
	}
	return bagian;
}

/** Selisih per company dan gabungan, dari bagian tunai (transfer/QRIS = seharusnya). */
export function hitungSelisih(companies, cashMode, bagian) {
	const perCompany = companies.map((c) => {
		const rows = (c.payment_reconciliation || []).map((p) => {
			const tunai = p.mode_of_payment === cashMode;
			const dihitung = tunai ? angka(bagian[c.company]) : angka(p.expected_amount);
			return {
				mode_of_payment: p.mode_of_payment,
				is_cash: tunai,
				opening: angka(p.opening_amount),
				expected: angka(p.expected_amount),
				counted: dihitung,
				difference: dihitung - angka(p.expected_amount),
			};
		});
		return {
			company: c.company,
			rows,
			opening: rows.reduce((s, r) => s + r.opening, 0),
			expected: rows.reduce((s, r) => s + r.expected, 0),
			counted: rows.reduce((s, r) => s + r.counted, 0),
			difference: rows.reduce((s, r) => s + r.difference, 0),
			adaSelisih: rows.some((r) => !sama(r.difference, 0)),
		};
	});
	return {
		perCompany,
		expected: perCompany.reduce((s, c) => s + c.expected, 0),
		counted: perCompany.reduce((s, c) => s + c.counted, 0),
		difference: perCompany.reduce((s, c) => s + c.difference, 0),
		adaSelisih: perCompany.some((c) => c.adaSelisih),
	};
}

/** Saldo akhir gabungan per metode bayar (langkah Setujui & kirim). */
export function saldoPerMetode(hasil) {
	const per = new Map();
	for (const c of hasil.perCompany) {
		for (const r of c.rows) {
			const ada = per.get(r.mode_of_payment) || {
				mode_of_payment: r.mode_of_payment,
				is_cash: r.is_cash,
				opening: 0,
				expected: 0,
				counted: 0,
			};
			ada.opening += r.opening;
			ada.expected += r.expected;
			ada.counted += r.counted;
			per.set(r.mode_of_payment, ada);
		}
	}
	return [...per.values()].map((r) => ({ ...r, difference: r.counted - r.expected }));
}

/**
 * Alasan Setujui & kirim belum bisa ditekan, satu kalimat; kosong = boleh.
 * Urutan = urutan yang dikerjakan kasir.
 */
export function alasanBelumBisaKirim({
	menunggu,
	totalDiisi,
	bagianCocok = true,
	adaSelisih,
	catatan,
	disetujui,
	adaCompany,
	lokasiSelisih = [],
	menungguHp = false,
}) {
	if (!adaCompany) return __("Data tutup shift belum termuat.");
	if (menunggu > 0)
		return __("Tunggu {0} transfer selesai dicek treasury", [menunggu]);
	if (!totalDiisi) return __("Isi total uang tunai di langkah 1");
	if (!bagianCocok) return __("Jumlah bagian tunai harus sama dengan total yang dihitung");
	if (adaSelisih && !String(catatan || "").trim())
		return lokasiSelisih.length
			? __("Ada selisih di {0}. Tulis catatan sebelum kirim", [lokasiSelisih.join(", ")])
			: __("Isi catatan selisih");
	if (menungguHp) return __("Menunggu persetujuan dari HP penyetuju");
	if (!disetujui) return __("Minta persetujuan penyetuju dulu");
	return "";
}

/**
 * Di mana ada selisih, tanpa nominal: ["Tunai PT", "Tunai CV"]. Dipakai saat jumlah
 * seharusnya disembunyikan, supaya kasir tahu harus menulis catatan tanpa melihat angka.
 */
export function lokasiSelisih(hasil, labelCompany = (c) => c) {
	const lokasi = [];
	for (const c of hasil.perCompany || []) {
		for (const r of c.rows || []) {
			if (!sama(r.difference, 0)) {
				lokasi.push(`${r.is_cash ? __("Tunai") : r.mode_of_payment} ${labelCompany(c.company)}`);
			}
		}
	}
	return lokasi;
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
 * Angka empat kartu Ringkasan/Kirim.
 *  - omset: uang masuk bersih semua metode setelah retur (tunai = diterima - kembalian - retur
 *    tunai, tanpa saldo awal), per company di `omsetPerCompany`.
 *  - tunaiSistem: tunai seharusnya menurut sistem = saldo awal + tunai masuk bersih.
 *  - nonTunai: transfer/QRIS/dll masuk bersih.
 *  - selisih: tunai dihitung kasir - tunaiSistem (saldo awal ikut di sistem).
 * @param {number} totalTunai tunai yang dihitung kasir di langkah 1
 */
export function hitungKartu(companies, cashMode, totalTunai) {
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
	const tunaiSistem = jumlah("tunaiSistem");
	const tunaiDihitung = Math.max(angka(totalTunai), 0);
	const selisih = tunaiDihitung - tunaiSistem;
	return {
		perCompany,
		omset: jumlah("omset"),
		nonTunai: jumlah("nonTunai"),
		tunaiSistem,
		saldoAwal: jumlah("saldoAwal"),
		tunaiDihitung,
		selisih,
		adaSelisih: !sama(selisih, 0),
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

export { sama };
