/**
 * Hitungan layar Tutup Shift (lima langkah). Murni, tanpa Vue, supaya bisa diuji.
 *
 * Kasir menghitung tunai SEKALI untuk satu laci. Sistem membaginya: company pertama
 * (PT) dipenuhi sampai tunai seharusnya, sisanya ke company berikutnya. Pembagian bisa
 * diedit, tetapi jumlahnya harus tetap sama dengan total. Transfer dan QRIS tidak
 * dihitung kasir; angkanya diisi server (yang sudah Diterima treasury).
 */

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
 * Bagi total tunai ke company berurutan. Tiap company dipenuhi sampai tunai seharusnya
 * lebih dulu; company terakhir menampung sisanya (termasuk kelebihan).
 * @returns {Record<string, number>} company -> bagian
 */
export function bagiTunai(total, companies, cashMode) {
	const bagian = {};
	let sisa = Math.max(angka(total), 0);
	companies.forEach((c, i) => {
		const seharusnya = Math.max(angka(barisTunai(c, cashMode)?.expected_amount), 0);
		const ambil = i === companies.length - 1 ? sisa : Math.min(sisa, seharusnya);
		bagian[c.company] = ambil;
		sisa -= ambil;
	});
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
	bagianCocok,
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

export { sama };
