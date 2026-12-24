<template>
	<section :aria-label="__('Ringkasan shift')" class="grid grid-cols-1 gap-3 sm:grid-cols-3" data-test="kartu-ringkasan">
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
	</section>
</template>

<script setup>
import { rupiahRapat } from "@/utils/tutupShift";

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
</script>
