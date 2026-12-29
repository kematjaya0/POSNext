<template>
	<section class="flex flex-col gap-1 rounded-2xl border border-[#ECEEF1] bg-white px-4 py-[18px] md:px-6" data-test="cash-di-rekening">
		<h2 class="m-0 text-lg font-bold text-[#36414C]">{{ __("Cash yang masih di rekening") }}</h2>
		<div v-if="!sembunyi" class="flex items-baseline justify-between gap-4 py-2 text-sm text-[#36414C]" data-test="cash-laci">
			<span>{{ __("Cash di laci") }}</span>
			<span class="whitespace-nowrap font-semibold tabular-nums">{{ rupiahRapat(laci) }}</span>
		</div>
		<div
			v-for="(r, i) in rekening"
			:key="r.company"
			class="flex items-baseline justify-between gap-4 py-2 text-sm text-[#36414C]"
			:data-test="`cash-rekening-${i}`"
		>
			<span class="min-w-0">
				<span class="block font-semibold">{{ __("Masih di rekening {0}, perlu ditarik", [labelCompany(r.company)]) }}</span>
				<span class="block text-[13px] text-[#5F6B78]">{{ rincian(r) }}</span>
			</span>
			<span class="whitespace-nowrap text-base font-bold tabular-nums text-[#B83A23]">{{ rupiahRapat(r.amount) }}</span>
		</div>
		<div v-if="!sembunyi" class="flex items-baseline justify-between gap-4 border-t border-[#ECEEF1] pt-3 text-sm font-bold text-[#36414C]" data-test="cash-total">
			<span>{{ __("Total cash (laci + rekening)") }}</span>
			<span class="whitespace-nowrap tabular-nums">{{ rupiahRapat(total) }}</span>
		</div>
	</section>
</template>

<script setup>
import { computed } from "vue";
import { rupiahRapat } from "@/utils/tutupShift";

const props = defineProps({
	// cash_di_rekening dari nextend.tutup_shift.get_data
	rekening: { type: Array, required: true },
	laci: { type: Number, required: true },
	sembunyi: { type: Boolean, default: false },
	labelCompany: { type: Function, default: (nama) => nama },
});

const total = computed(() => props.rekening.reduce((s, r) => s + r.amount, props.laci));

function rincian(r) {
	const bagian = r.nota_lain.map((n) => __("untuk nota {0} {1}", [props.labelCompany(n.company), rupiahRapat(n.amount)]));
	if (r.kembalian > 0) bagian.push(__("mengganti kembalian pelanggan {0}", [rupiahRapat(r.kembalian)]));
	return bagian.join(" · ");
}
</script>
