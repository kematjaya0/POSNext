<template>
	<section :aria-label="__('Ringkasan shift')" class="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4" data-test="kartu-ringkasan">
		<div class="rounded-2xl bg-[#B83A23] px-4 py-4 text-white" data-test="kartu-omset">
			<p class="m-0 text-[13px] opacity-90">{{ __("Omset keseluruhan") }}</p>
			<p class="m-0 mt-1.5 text-2xl font-extrabold tabular-nums" data-test="kartu-omset-angka">{{ rupiahRapat(kartu.omset) }}</p>
			<p class="m-0 mt-1 text-[13px] opacity-90" data-test="kartu-omset-sub">{{ perCompanyTeks("omset") }}</p>
		</div>

		<div class="rounded-2xl border border-[#ECEEF1] bg-white px-4 py-4" data-test="kartu-cash">
			<p class="m-0 text-[13px] text-[#5F6B78]">{{ __("Total cash akhir") }}</p>
			<template v-if="sembunyi">
				<p class="m-0 mt-1.5 text-2xl font-extrabold text-[#5F6B78]" data-test="kartu-cash-angka">{{ __("Disembunyikan") }}</p>
				<p class="m-0 mt-1 text-[13px] text-[#5F6B78]">{{ __("Jumlah seharusnya baru terlihat setelah shift ditutup") }}</p>
			</template>
			<template v-else>
				<p class="m-0 mt-1.5 text-2xl font-extrabold tabular-nums text-[#36414C]" data-test="kartu-cash-angka">{{ rupiahRapat(kartu.tunaiSistem) }}</p>
				<p class="m-0 mt-1 text-[13px] text-[#5F6B78]" data-test="kartu-cash-sub">{{ __("Saldo awal shift {0}", [rupiahRapat(kartu.saldoAwal)]) }}</p>
			</template>
		</div>

		<div class="rounded-2xl border border-[#ECEEF1] bg-white px-4 py-4" data-test="kartu-nontunai">
			<p class="m-0 text-[13px] text-[#5F6B78]">{{ __("Non tunai keseluruhan") }}</p>
			<p class="m-0 mt-1.5 text-2xl font-extrabold tabular-nums text-[#36414C]" data-test="kartu-nontunai-angka">{{ rupiahRapat(kartu.nonTunai) }}</p>
			<p class="m-0 mt-1 text-[13px] text-[#5F6B78]" data-test="kartu-nontunai-sub">{{ perCompanyTeks("nonTunai") }}</p>
		</div>

		<div
			class="rounded-2xl border px-4 py-4"
			:class="kartu.adaSelisih ? 'border-[#F4C7BC] bg-[#FDF1EE]' : 'border-[#ECEEF1] bg-white'"
			data-test="kartu-selisih"
		>
			<p class="m-0 text-[13px] text-[#5F6B78]">{{ __("Selisih tunai") }}</p>
			<template v-if="sembunyi">
				<p class="m-0 mt-1.5 text-2xl font-extrabold" :class="kartu.adaSelisih ? 'text-[#B42318]' : 'text-[#067647]'" data-test="kartu-selisih-angka">
					{{ kartu.adaSelisih ? __("Ada selisih") : __("Tidak ada selisih") }}
				</p>
				<p class="m-0 mt-1 text-[13px] text-[#5F6B78]" data-test="kartu-selisih-sub">
					{{ kartu.adaSelisih ? __("Nominal disembunyikan. Tulis catatan selisih di langkah terakhir.") : __("Uang di laci sesuai hitungan sistem.") }}
				</p>
			</template>
			<template v-else>
				<p class="m-0 mt-1.5 text-2xl font-extrabold tabular-nums" :class="warnaSelisih" data-test="kartu-selisih-angka">{{ tandaRupiah(kartu.selisih) }}</p>
				<p class="m-0 mt-1 text-[13px] text-[#5F6B78]" data-test="kartu-selisih-sub">
					{{ __("Dihitung {0} · sistem {1}", [rupiahRapat(kartu.tunaiDihitung), rupiahRapat(kartu.tunaiSistem)]) }}
				</p>
			</template>
		</div>
	</section>
</template>

<script setup>
import { computed } from "vue";

import { rupiahRapat, sama } from "@/utils/tutupShift";

const props = defineProps({
	// hasil hitungKartu()
	kartu: { type: Object, required: true },
	sembunyi: { type: Boolean, default: false },
	labelCompany: { type: Function, default: (nama) => nama },
});

// "PT Rp 10.000 · CV Rp 5.000"
function perCompanyTeks(kunci) {
	return props.kartu.perCompany
		.map((c) => `${props.labelCompany(c.company)} ${rupiahRapat(c[kunci])}`)
		.join(" · ");
}

const warnaSelisih = computed(() => {
	if (sama(props.kartu.selisih, 0)) return "text-[#067647]";
	return props.kartu.selisih < 0 ? "text-[#B42318]" : "text-[#8A4B0F]";
});

function tandaRupiah(n) {
	if (sama(n, 0)) return rupiahRapat(0);
	return n > 0 ? `+${rupiahRapat(n)}` : rupiahRapat(n);
}
</script>
