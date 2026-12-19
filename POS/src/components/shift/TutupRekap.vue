<template>
	<section class="overflow-clip rounded-2xl border border-[#E6E8EB] bg-white" :data-test="`step-rekap`">
		<div class="flex flex-wrap items-baseline justify-between gap-x-5 gap-y-2 border-b border-[#E6E8EB] px-4 py-[18px] md:px-6">
			<h2 class="m-0 text-xl font-bold text-[#1F2933]">{{ company.company }}</h2>
			<p class="m-0 text-sm text-[#5F6B76]">
				{{ __("{0} nota · retur {1} · bersih", [jumlahNota, company.returns_count || 0]) }}
				<b class="tabular-nums text-[#1F2933]">{{ formatRupiah(company.grand_total) }}</b>
				· {{ pajakTeks }}
			</p>
		</div>

		<div class="overflow-x-auto">
			<table class="w-full min-w-[820px] border-separate border-spacing-0 text-sm" data-test="rekap-metode">
				<thead>
					<tr class="bg-[#FAFAFB] text-xs font-semibold text-[#5F6B76]">
						<th class="p-2.5 text-start" scope="col">{{ __("Metode bayar") }}</th>
						<th class="p-2.5 text-end" scope="col">{{ __("Saldo awal") }}</th>
						<th class="p-2.5 text-end" scope="col">{{ __("Masuk") }}</th>
						<th class="p-2.5 text-end" scope="col">{{ __("Keluar") }}</th>
						<th v-if="!sembunyi" class="p-2.5 text-end" scope="col">{{ __("Seharusnya") }}</th>
						<th class="p-2.5 text-end" scope="col">{{ __("Dihitung") }}</th>
						<th v-if="!sembunyi" class="p-2.5 text-end" scope="col">{{ __("Selisih") }}</th>
					</tr>
				</thead>
				<tbody>
					<tr v-for="r in baris" :key="r.mode_of_payment">
						<th scope="row" class="border-b border-[#E6E8EB] p-2.5 text-start font-normal">
							<span class="flex flex-col">
								<span class="font-semibold">{{ r.mode_of_payment }}</span>
								<span class="text-xs font-normal text-[#5F6B76]">{{ r.keterangan }}</span>
							</span>
						</th>
						<td class="border-b border-[#E6E8EB] p-2.5 text-end tabular-nums">{{ tulisRupiah(r.opening) }}</td>
						<td class="border-b border-[#E6E8EB] p-2.5 text-end tabular-nums">{{ tulisRupiah(r.masuk) }}</td>
						<td class="border-b border-[#E6E8EB] p-2.5 text-end tabular-nums">{{ tulisRupiah(r.keluar) }}</td>
						<td v-if="!sembunyi" class="border-b border-[#E6E8EB] p-2.5 text-end font-semibold tabular-nums">{{ tulisRupiah(r.expected) }}</td>
						<td class="border-b border-[#E6E8EB] p-2.5 text-end tabular-nums">
							<span class="font-semibold">{{ tulisRupiah(r.counted) }}</span><br />
							<span class="text-xs text-[#5F6B76]">{{ r.is_cash ? __("bagian dari laci") : r.sumber }}</span>
						</td>
						<td v-if="!sembunyi" class="border-b border-[#E6E8EB] p-2.5 text-end font-bold tabular-nums" :class="sama(r.difference, 0) ? 'text-[#067647]' : 'text-[#B42318]'">{{ sama(r.difference, 0) ? "0" : tulisRupiah(r.difference) }}</td>
					</tr>
				</tbody>
				<tfoot>
					<tr class="bg-[#FAFAFB] font-bold">
						<th scope="row" class="p-2.5 text-start">{{ __("Total {0}", [label]) }}</th>
						<td class="p-2.5 text-end tabular-nums">{{ tulisRupiah(jumlah("opening")) }}</td>
						<td class="p-2.5 text-end tabular-nums">{{ tulisRupiah(jumlah("masuk")) }}</td>
						<td class="p-2.5 text-end tabular-nums">{{ tulisRupiah(jumlah("keluar")) }}</td>
						<td v-if="!sembunyi" class="p-2.5 text-end tabular-nums">{{ tulisRupiah(ringkas.expected) }}</td>
						<td class="p-2.5 text-end tabular-nums">{{ tulisRupiah(ringkas.counted) }}</td>
						<td v-if="!sembunyi" class="p-2.5 text-end tabular-nums" :class="sama(ringkas.difference, 0) ? 'text-[#067647]' : 'text-[#B42318]'">{{ sama(ringkas.difference, 0) ? "0" : tulisRupiah(ringkas.difference) }}</td>
					</tr>
				</tfoot>
			</table>
		</div>

		<div class="flex flex-col gap-2 px-4 pb-5 pt-2 md:px-6">
			<p class="m-0 mt-2 text-[13px] font-semibold text-[#5F6B76]">{{ __("Rincian transaksi per metode") }}</p>
			<p v-if="!(company.rincian || []).length" class="m-0 text-sm text-[#5F6B76]">{{ __("Tidak ada transaksi di perusahaan ini.") }}</p>
			<details
				v-for="(r, i) in company.rincian || []"
				:key="r.mode_of_payment"
				:open="i === 0"
				class="group rounded-xl border border-[#E6E8EB]"
				:data-test="`rincian-${r.mode_of_payment}`"
			>
				<summary class="flex min-h-[48px] cursor-pointer list-none items-center gap-2.5 px-4 [&::-webkit-details-marker]:hidden">
					<FeatherIcon name="chevron-right" class="h-4 w-4 transition-transform group-open:rotate-90" />
					<span class="flex-1 font-semibold">{{ __("{0} · {1} transaksi", [r.mode_of_payment, r.jumlah]) }}</span>
					<span class="font-semibold tabular-nums">{{ formatRupiah(r.total) }}</span>
				</summary>
				<div class="overflow-x-auto border-t border-[#E6E8EB]">
					<table class="w-full min-w-[720px] border-separate border-spacing-0 text-sm">
						<thead>
							<tr class="bg-[#FAFAFB] text-xs font-semibold text-[#5F6B76]">
								<th class="p-2.5 text-start" scope="col">{{ __("Jam") }}</th>
								<th class="p-2.5 text-start" scope="col">{{ __("No. nota") }}</th>
								<th class="p-2.5 text-start" scope="col">{{ __("Pelanggan") }}</th>
								<th class="p-2.5 text-start" scope="col">{{ __("Jenis") }}</th>
								<template v-if="r.is_cash">
									<th class="p-2.5 text-end" scope="col">{{ __("Diterima") }}</th>
									<th class="p-2.5 text-end" scope="col">{{ __("Kembalian") }}</th>
								</template>
								<template v-else-if="adaTreasury(r)">
									<th class="p-2.5 text-start" scope="col">{{ __("No. referensi") }}</th>
									<th class="p-2.5 text-start" scope="col">{{ __("Treasury") }}</th>
								</template>
								<th class="p-2.5 text-end" scope="col">{{ __("Nominal") }}</th>
							</tr>
						</thead>
						<tbody>
							<tr v-for="(b, j) in r.baris" :key="`${b.nota}-${j}`">
								<td class="border-b border-[#E6E8EB] p-2.5">{{ b.jam }}</td>
								<td class="border-b border-[#E6E8EB] p-2.5">{{ b.nota }}</td>
								<td class="border-b border-[#E6E8EB] p-2.5">{{ b.pelanggan }}</td>
								<td class="border-b border-[#E6E8EB] p-2.5">
									<span v-if="b.is_return" class="rounded-full bg-[#FDECEA] px-2 py-0.5 text-xs font-semibold text-[#B42318]">{{ __("Retur") }}</span>
									<span v-else-if="b.jenis !== 'Penjualan'" class="rounded-full bg-[#EEF0F3] px-2 py-0.5 text-xs font-semibold text-[#36414C]">{{ b.jenis }}</span>
									<template v-else>{{ b.jenis }}</template>
								</td>
								<template v-if="r.is_cash">
									<td class="border-b border-[#E6E8EB] p-2.5 text-end tabular-nums">{{ b.diterima ? tulisRupiah(b.diterima) : "—" }}</td>
									<td class="border-b border-[#E6E8EB] p-2.5 text-end tabular-nums">{{ tulisRupiah(b.kembalian) }}</td>
								</template>
								<template v-else-if="adaTreasury(r)">
									<td class="border-b border-[#E6E8EB] p-2.5">{{ b.no_referensi || "—" }}</td>
									<td class="border-b border-[#E6E8EB] p-2.5">
										<span v-if="b.status_treasury" class="rounded-full px-2 py-0.5 text-xs font-semibold" :class="b.status_treasury === 'Diterima' ? 'bg-[#E7F6EC] text-[#067647]' : 'bg-[#FFF4E5] text-[#8A4B0F]'">{{ b.status_treasury }}</span>
									</td>
								</template>
								<td class="border-b border-[#E6E8EB] p-2.5 text-end tabular-nums" :class="b.nominal < 0 ? 'text-[#B42318]' : ''">{{ tulisRupiah(b.nominal) }}</td>
							</tr>
						</tbody>
						<tfoot>
							<tr class="bg-[#FAFAFB] font-bold">
								<th scope="row" colspan="4" class="p-2.5 text-start">{{ __("Total {0}", [r.mode_of_payment]) }}</th>
								<template v-if="r.is_cash">
									<td class="p-2.5 text-end tabular-nums">{{ tulisRupiah(r.diterima) }}</td>
									<td class="p-2.5 text-end tabular-nums">{{ tulisRupiah(r.kembalian) }}</td>
								</template>
								<template v-else-if="adaTreasury(r)"><td class="p-2.5"></td><td class="p-2.5"></td></template>
								<td class="p-2.5 text-end tabular-nums">{{ tulisRupiah(r.total) }}</td>
							</tr>
						</tfoot>
					</table>
				</div>
			</details>
		</div>
	</section>
</template>

<script setup>
import { FeatherIcon } from "frappe-ui";
import { computed } from "vue";
import { formatRupiah } from "@/utils/angkaId";
import { sama, tulisRupiah } from "@/utils/tutupShift";

const props = defineProps({
	company: { type: Object, required: true },
	ringkas: { type: Object, required: true },
	sembunyi: { type: Boolean, default: false },
	label: { type: String, default: "" },
});

const jumlahNota = computed(() => (props.company.pos_transactions || []).length);
const pajakTeks = computed(() => {
	const total = (props.company.taxes || []).reduce((s, t) => s + (Number.parseFloat(t.amount) || 0), 0);
	return total ? __("PPN {0}", [formatRupiah(total)]) : __("tanpa PPN");
});

function adaTreasury(r) {
	return r.baris.some((b) => b.no_referensi || b.status_treasury);
}

const baris = computed(() =>
	props.ringkas.rows.map((row) => {
		const rincian = (props.company.rincian || []).find((x) => x.mode_of_payment === row.mode_of_payment);
		const nominal = (rincian?.baris || []).map((b) => b.nominal);
		const jumlahBaris = rincian?.jumlah || 0;
		let keterangan = jumlahBaris ? __("{0} nota", [jumlahBaris]) : __("tidak ada transaksi");
		let sumber = __("dari sistem");
		if (row.is_cash && rincian?.kembalian) {
			keterangan += ` · ${__("kembalian {0}", [formatRupiah(rincian.kembalian)])}`;
		} else if (rincian && adaTreasury(rincian)) {
			const semua = rincian.baris.every((b) => !b.status_treasury || b.status_treasury === "Diterima");
			if (semua) keterangan += ` · ${__("semua diterima treasury")}`;
			sumber = __("disetujui treasury");
		}
		return {
			...row,
			masuk: nominal.filter((n) => n > 0).reduce((s, n) => s + n, 0),
			keluar: nominal.filter((n) => n < 0).reduce((s, n) => s + n, 0),
			keterangan,
			sumber,
		};
	})
);

function jumlah(kolom) {
	return baris.value.reduce((s, r) => s + r[kolom], 0);
}
</script>
