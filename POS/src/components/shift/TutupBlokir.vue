<template>
	<section
		v-if="menunggu.jumlah > 0"
		role="alert"
		class="flex flex-wrap items-center justify-between gap-3 rounded-[14px] border border-[#F5B969] bg-[#FFF4E5] px-[18px] py-3.5"
		data-test="closing-cek-menunggu"
	>
		<div class="flex min-w-[min(260px,100%)] flex-1 items-start gap-3">
			<FeatherIcon name="clock" class="mt-0.5 h-[22px] w-[22px] shrink-0 text-[#B45309]" />
			<div class="min-w-0">
				<p class="m-0 font-bold text-[#7C3A06]">
					{{ __("Shift belum bisa ditutup: {0} transaksi belum selesai", [menunggu.jumlah]) }}
				</p>
				<ul class="m-0 mt-2 list-none space-y-2 p-0 text-sm text-[#8A4B0F]">
					<li v-for="row in menunggu.rows" :key="row.name" class="break-words" data-test="blokir-baris">
						<div class="flex flex-wrap items-center gap-x-2">
							<span :class="['rounded-full px-2 text-xs font-bold', KEADAAN[keadaanOf(row)].badge]">
								{{ __(KEADAAN[keadaanOf(row)].label) }}
							</span>
							<span class="font-semibold text-[#7C3A06]">
								{{ invoiceNames(row).join(" + ") }} · {{ row.customer_name }} · {{ rupiahRapat(row.grand_total) }}
							</span>
						</div>
						<div v-for="teks in transferTutup(row)" :key="teks">{{ teks }}</div>
						<div class="font-semibold">{{ tindakanTutup(row) }}</div>
					</li>
				</ul>
			</div>
		</div>
		<button
			type="button"
			class="inline-flex min-h-[44px] items-center rounded-[10px] border border-[#F5B969] bg-white px-4 font-semibold text-[#7C3A06]"
			@click="emit('buka')"
		>
			{{ __("Buka transaksi belum selesai") }}
		</button>
	</section>
</template>

<script setup>
import { FeatherIcon } from "frappe-ui";
import { KEADAAN, invoiceNames, keadaanOf, tindakanTutup, transferTutup } from "@/utils/cekBayar";
import { rupiahRapat } from "@/utils/tutupShift";

defineProps({ menunggu: { type: Object, required: true } });
const emit = defineEmits(["buka"]);
</script>
