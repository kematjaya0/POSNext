<template>
	<div class="flex flex-col gap-5" data-test="step-ringkasan">
		<TutupBlokir :menunggu="menunggu" @buka="emit('buka-menunggu')" />

		<TutupCod :pending="codPending" :label-company="labelCompany" />

		<KartuRingkasan :kartu="kartu" :sembunyi="sembunyi" :label-company="labelCompany" />

		<CashDiRekening
			v-if="(data.cash_di_rekening || []).length"
			:rekening="data.cash_di_rekening"
			:laci="kartu.tunaiSistem"
			:sembunyi="sembunyi"
			:label-company="labelCompany"
		/>

		<section class="flex flex-col gap-3 rounded-2xl border border-[#ECEEF1] bg-white px-4 py-[18px] md:px-6" data-test="tabel-metode">
			<div class="flex flex-wrap items-baseline justify-between gap-x-5 gap-y-1">
				<h2 class="m-0 text-lg font-bold text-[#36414C]">{{ __("Uang masuk per metode bayar") }}</h2>
				<p class="m-0 text-sm text-[#5F6B78]">{{ __("Bersih setelah retur dan kembalian, tanpa saldo awal shift") }}</p>
			</div>
			<div class="overflow-x-auto">
				<table class="w-full min-w-[520px] border-separate border-spacing-0 text-sm">
					<thead>
						<tr class="bg-[#F5F6F8] text-xs font-semibold text-[#5F6B78]">
							<th class="p-2.5 text-start" scope="col">{{ __("Metode pembayaran") }}</th>
							<th v-for="k in tabel.kolom" :key="k" class="whitespace-nowrap p-2.5 text-end" scope="col">{{ __("Total {0}", [labelCompany(k)]) }}</th>
							<th class="whitespace-nowrap p-2.5 text-end" scope="col">{{ __("Total keseluruhan") }}</th>
						</tr>
					</thead>
					<tbody>
						<tr v-for="r in tabel.baris" :key="r.mode_of_payment" :data-test="`metode-${r.mode_of_payment}`">
							<th scope="row" class="border-b border-[#ECEEF1] p-2.5 text-start font-semibold text-[#36414C]">{{ r.mode_of_payment }}</th>
							<td v-for="(n, i) in r.nilai" :key="i" class="border-b border-[#ECEEF1] p-2.5 whitespace-nowrap text-end tabular-nums" :class="n < 0 ? 'text-[#B42318]' : ''">{{ formatRupiah(n) }}</td>
							<td class="border-b border-[#ECEEF1] p-2.5 text-end font-semibold tabular-nums">{{ formatRupiah(r.total) }}</td>
						</tr>
					</tbody>
					<tfoot>
						<tr class="bg-[#FBEDEA] font-bold text-[#B83A23]" data-test="metode-total">
							<th scope="row" class="p-2.5 text-start">{{ __("Total") }}</th>
							<td v-for="(n, i) in tabel.total.nilai" :key="i" class="p-2.5 whitespace-nowrap text-end tabular-nums">{{ formatRupiah(n) }}</td>
							<td class="p-2.5 whitespace-nowrap text-end tabular-nums">{{ formatRupiah(tabel.total.total) }}</td>
						</tr>
					</tfoot>
				</table>
			</div>
		</section>

		<section v-if="belumMasuk.length" id="tertahan" class="flex flex-col gap-2.5 rounded-2xl border border-[#ECEEF1] bg-white px-4 py-[18px] md:px-6" data-test="belum-masuk">
			<h2 class="m-0 text-lg font-bold text-[#36414C]">{{ __("Belum masuk hitungan shift ini") }}</h2>
			<p class="m-0 text-sm text-[#5F6B78]">{{ __("Transaksi ini tidak dihitung di tabel atas. Uangnya bisa sudah ada di laci, jadi pisahkan dari uang shift ini.") }}</p>
			<div class="overflow-x-auto">
				<table class="w-full min-w-[640px] border-separate border-spacing-0 text-sm">
					<thead>
						<tr class="bg-[#F5F6F8] text-xs font-semibold text-[#5F6B78]">
							<th class="p-2.5 text-start">{{ __("No. nota") }}</th>
							<th class="p-2.5 text-start">{{ __("Pelanggan") }}</th>
							<th class="p-2.5 text-start">{{ __("Menunggu") }}</th>
							<th class="p-2.5 text-end">{{ __("Nominal") }}</th>
						</tr>
					</thead>
					<tbody>
						<tr v-for="row in belumMasuk" :key="row.nota">
							<td class="border-b border-[#ECEEF1] p-2.5">{{ row.nota }}</td>
							<td class="border-b border-[#ECEEF1] p-2.5">{{ row.pelanggan }}</td>
							<td class="border-b border-[#ECEEF1] p-2.5">
								<span class="rounded-full px-2 py-0.5 text-xs font-semibold" :class="row.menghalangi ? 'bg-[#FFF4E5] text-[#8A4B0F]' : 'bg-[#EEF0F3] text-[#36414C]'">{{ row.menunggu }}</span>
							</td>
							<td class="border-b border-[#ECEEF1] p-2.5 whitespace-nowrap text-end tabular-nums">{{ tulisRupiah(row.total) }}</td>
						</tr>
					</tbody>
				</table>
			</div>
		</section>
	</div>
</template>

<script setup>
import { computed } from "vue";
import { formatRupiah } from "@/utils/angkaId";
import { invoiceNames, keadaanOf } from "@/utils/cekBayar";
import { tabelMetode, tulisRupiah } from "@/utils/tutupShift";
import CashDiRekening from "./CashDiRekening.vue";
import KartuRingkasan from "./KartuRingkasan.vue";
import TutupBlokir from "./TutupBlokir.vue";
import TutupCod from "./TutupCod.vue";

const props = defineProps({
	data: { type: Object, required: true },
	kartu: { type: Object, required: true },
	cashMode: { type: String, required: true },
	held: { type: Object, default: () => ({ count: 0, rows: [] }) },
	menunggu: { type: Object, default: () => ({ jumlah: 0, rows: [] }) },
	codPending: { type: Object, default: () => ({ jumlah: 0, total: 0, rows: [] }) },
	sembunyi: { type: Boolean, default: false },
	labelCompany: { type: Function, default: (nama) => nama },
});
const emit = defineEmits(["buka-menunggu"]);

const tabel = computed(() => tabelMetode(props.data.companies, props.cashMode));

const belumMasuk = computed(() => {
	const rows = (props.menunggu.rows || []).map((r) => ({
		nota: invoiceNames(r).join(" + "),
		pelanggan: r.customer_name,
		menunggu: {
			persetujuan_harga: __("Persetujuan harga · menghalangi tutup shift"),
			harga_ditolak: __("Harga ditolak · menghalangi tutup shift"),
			ditolak: __("Ditolak treasury · menghalangi tutup shift"),
			gagal_terbit: __("Gagal terbit · menghalangi tutup shift"),
			menunggu: __("Cek treasury · menghalangi tutup shift"),
		}[keadaanOf(r)],
		menghalangi: true,
		total: r.grand_total,
	}));
	// A sale of this shift already listed above (it blocks the closing) is not repeated.
	const sudah = new Set((props.menunggu.rows || []).flatMap(invoiceNames));
	for (const r of (props.held.rows || []).filter((h) => !sudah.has(h.invoice))) {
		rows.push({
			nota: r.invoice,
			pelanggan: r.customer,
			menunggu: __("Persetujuan harga · {0}", [r.pending_role]),
			menghalangi: false,
			total: r.grand_total,
		});
	}
	return rows;
});
</script>
