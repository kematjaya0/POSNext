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
					{{ __("Shift belum bisa ditutup: {0} transaksi masih menunggu cek treasury", [menunggu.jumlah]) }}
				</p>
				<ul class="m-0 mt-1 list-none space-y-0.5 p-0 text-sm text-[#8A4B0F]">
					<li v-for="row in menunggu.rows" :key="row.name">
						{{ row.name }} · {{ row.customer_name }} · {{ rupiahRapat(row.grand_total) }}
					</li>
				</ul>
				<p class="m-0 mt-1 text-sm text-[#8A4B0F]">
					{{ __("Shift bisa ditutup setelah treasury menerima atau menolak transfer ini, atau transaksinya diganti/dibatalkan.") }}
				</p>
			</div>
		</div>
		<button
			type="button"
			class="inline-flex min-h-[44px] items-center rounded-[10px] border border-[#F5B969] bg-white px-4 font-semibold text-[#7C3A06]"
			@click="emit('buka')"
		>
			{{ __("Buka transaksi menunggu") }}
		</button>
	</section>
</template>

<script setup>
import { FeatherIcon } from "frappe-ui";
import { rupiahRapat } from "@/utils/tutupShift";

defineProps({ menunggu: { type: Object, required: true } });
const emit = defineEmits(["buka"]);
</script>
