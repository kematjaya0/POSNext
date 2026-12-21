<template>
	<section class="flex flex-col gap-4" data-test="step-rekap">
		<div
			role="tablist"
			:aria-label="__('Rekap per perusahaan')"
			class="grid gap-1 rounded-xl bg-[#ECEEF1] p-1"
			:style="{ gridTemplateColumns: `repeat(${data.companies.length}, minmax(0, 1fr))` }"
		>
			<button
				v-for="(c, i) in data.companies"
				:id="`rekap-tab-${i}`"
				:key="c.company"
				type="button"
				role="tab"
				:aria-selected="i === aktif"
				:aria-controls="`rekap-panel-${i}`"
				:data-test="`rekap-tab-${i}`"
				class="flex min-h-[44px] flex-col items-center justify-center rounded-lg px-3 py-1.5 text-center leading-tight focus-visible:outline focus-visible:outline-[3px] focus-visible:outline-offset-2 focus-visible:outline-[#DC4C31]"
				:class="i === aktif ? 'bg-white text-[#36414C] shadow-sm' : 'text-[#5F6B78]'"
				@click="aktif = i"
			>
				<span class="text-sm font-bold">{{ labelCompany(c.company) }}</span>
				<span class="text-xs tabular-nums" :class="i === aktif ? 'text-[#B83A23]' : ''">{{ rupiahRapat(kartu.perCompany[i].omset) }}</span>
			</button>
		</div>

		<div
			v-for="(c, i) in data.companies"
			v-show="i === aktif"
			:id="`rekap-panel-${i}`"
			:key="c.company"
			role="tabpanel"
			:aria-labelledby="`rekap-tab-${i}`"
			class="flex flex-col gap-2.5"
			:data-test="`rekap-panel-${i}`"
		>
			<p class="m-0 text-sm text-[#5F6B78]">
				{{ c.company }} · {{ __("{0} nota", [(c.pos_transactions || []).length]) }}
				<template v-if="c.returns_count"> · {{ __("retur {0}", [c.returns_count]) }}</template>
				· {{ pajakTeks(c) }}
			</p>
			<p v-if="!(c.rincian || []).length" class="m-0 rounded-xl border border-[#ECEEF1] bg-white p-4 text-sm text-[#5F6B78]" data-test="rekap-kosong">
				{{ __("Tidak ada transaksi di {0} pada shift ini. Tidak ada yang perlu direkap.", [labelCompany(c.company)]) }}
			</p>
			<details
				v-for="r in c.rincian || []"
				:key="r.mode_of_payment"
				:open="r.is_cash"
				class="group rounded-xl border border-[#ECEEF1] bg-white"
				:data-test="`rincian-${i}-${r.mode_of_payment}`"
			>
				<summary class="flex min-h-[52px] cursor-pointer list-none items-center gap-2.5 px-4 py-2 [&::-webkit-details-marker]:hidden">
					<FeatherIcon name="chevron-right" class="h-4 w-4 shrink-0 text-[#5F6B78] transition-transform group-open:rotate-90" />
					<span class="min-w-0 flex-1">
						<span class="block font-semibold text-[#36414C]">{{ r.mode_of_payment }} <span class="font-normal text-[#5F6B78]">· {{ __("{0} transaksi", [r.jumlah]) }}</span></span>
						<span v-if="info(r)" class="block text-xs text-[#5F6B78]" data-test="rincian-info">{{ info(r) }}</span>
					</span>
					<span class="whitespace-nowrap font-bold tabular-nums text-[#36414C]">{{ rupiahRapat(r.total) }}</span>
				</summary>
				<div class="overflow-x-auto border-t border-[#ECEEF1]">
					<table class="w-full min-w-[640px] border-separate border-spacing-0 text-sm">
						<thead>
							<tr class="bg-[#F5F6F8] text-xs font-semibold text-[#5F6B78]">
								<th class="p-2.5 text-start" scope="col">{{ __("Jam") }}</th>
								<th class="p-2.5 text-start" scope="col">{{ __("No. nota") }}</th>
								<th class="p-2.5 text-start" scope="col">{{ __("Pelanggan") }}</th>
								<th class="p-2.5 text-start" scope="col">{{ __("Jenis") }}</th>
								<template v-if="r.is_cash">
									<th class="whitespace-nowrap p-2.5 text-end" scope="col">{{ __("Diterima") }}</th>
									<th class="whitespace-nowrap p-2.5 text-end" scope="col">{{ __("Kembalian") }}</th>
								</template>
								<template v-else-if="adaTreasury(r)">
									<th class="p-2.5 text-start" scope="col">{{ __("No. referensi") }}</th>
									<th class="p-2.5 text-start" scope="col">{{ __("Treasury") }}</th>
								</template>
								<th class="sticky right-0 whitespace-nowrap bg-[#F5F6F8] p-2.5 text-end" scope="col">{{ __("Nominal") }}</th>
							</tr>
						</thead>
						<tbody>
							<tr v-for="(b, j) in r.baris" :key="`${b.nota}-${j}`">
								<td class="border-b border-[#ECEEF1] p-2.5">{{ b.jam }}</td>
								<td class="whitespace-nowrap border-b border-[#ECEEF1] p-2.5">
									{{ b.nota }}
									<span v-if="b.keterangan" class="block text-xs text-[#DC4C31]" data-test="keterangan-pindah">{{ b.keterangan }}</span>
								</td>
								<td class="border-b border-[#ECEEF1] p-2.5">{{ b.pelanggan }}</td>
								<td class="border-b border-[#ECEEF1] p-2.5">
									<span v-if="b.is_return" class="rounded-full bg-[#FDECEA] px-2 py-0.5 text-xs font-semibold text-[#B42318]">{{ __("Retur") }}</span>
									<span v-else-if="b.jenis !== 'Penjualan'" class="rounded-full bg-[#EEF0F3] px-2 py-0.5 text-xs font-semibold text-[#36414C]">{{ b.jenis }}</span>
									<template v-else>{{ b.jenis }}</template>
								</td>
								<template v-if="r.is_cash">
									<td class="border-b border-[#ECEEF1] p-2.5 whitespace-nowrap text-end tabular-nums">{{ b.diterima ? tulisRupiah(b.diterima) : "—" }}</td>
									<td class="border-b border-[#ECEEF1] p-2.5 whitespace-nowrap text-end tabular-nums" data-test="kembalian-baris">{{ tulisRupiah(b.kembalian) }}</td>
								</template>
								<template v-else-if="adaTreasury(r)">
									<td class="border-b border-[#ECEEF1] p-2.5">{{ b.no_referensi || "—" }}</td>
									<td class="border-b border-[#ECEEF1] p-2.5">
										<span v-if="b.status_treasury" class="rounded-full px-2 py-0.5 text-xs font-semibold" :class="b.status_treasury === 'Diterima' ? 'bg-[#E7F6EC] text-[#067647]' : 'bg-[#FFF4E5] text-[#8A4B0F]'">{{ b.status_treasury }}</span>
									</td>
								</template>
								<td class="sticky right-0 border-b border-[#ECEEF1] bg-white p-2.5 whitespace-nowrap text-end font-semibold tabular-nums shadow-[-6px_0_6px_-6px_rgba(0,0,0,0.15)]" :class="b.nominal < 0 ? 'text-[#B42318]' : ''">{{ tulisRupiah(b.nominal) }}</td>
							</tr>
						</tbody>
					</table>
				</div>
			</details>

			<div class="flex items-center justify-between gap-3 rounded-xl bg-[#FBEDEA] px-4 py-3 font-bold text-[#B83A23]" data-test="rekap-total">
				<span>{{ __("Total {0}", [labelCompany(c.company)]) }}</span>
				<span class="tabular-nums">{{ rupiahRapat(kartu.perCompany[i].omset) }}</span>
			</div>
		</div>
	</section>
</template>

<script setup>
import { FeatherIcon } from "frappe-ui";
import { ref } from "vue";
import { formatRupiah } from "@/utils/angkaId";
import { rupiahRapat, tulisRupiah } from "@/utils/tutupShift";

defineProps({
	data: { type: Object, required: true },
	// hasil hitungKartu(): total per company di tab dan bar bawah
	kartu: { type: Object, required: true },
	labelCompany: { type: Function, default: (nama) => nama },
});

const aktif = ref(0);

function pajakTeks(c) {
	const total = (c.taxes || []).reduce((s, t) => s + (Number.parseFloat(t.amount) || 0), 0);
	return total ? __("PPN {0}", [rupiahRapat(total)]) : __("tanpa PPN");
}

function adaTreasury(r) {
	return r.baris.some((b) => b.no_referensi || b.status_treasury);
}

// Info tambahan di kepala grup: kembalian (tunai) atau status treasury (transfer).
function info(r) {
	if (r.is_cash && r.kembalian) {
		const pelanggan = r.kembalian - (r.dipakai || 0);
		let teks = __("kembalian {0}", [rupiahRapat(pelanggan)]);
		if (r.dipakai > 0) teks += ` · ${__("dipakai bayar nota lain {0}", [rupiahRapat(r.dipakai)])}`;
		return teks;
	}
	if (!r.is_cash && adaTreasury(r) && r.baris.every((b) => !b.status_treasury || b.status_treasury === "Diterima")) {
		return __("semua diterima treasury");
	}
	return "";
}
</script>
