<template>
	<section
		v-if="pending.jumlah > 0"
		role="status"
		class="flex flex-col gap-3 rounded-2xl border border-[#F5B969] bg-[#FFF8EC] px-4 py-3.5 md:px-6"
		data-test="closing-cod-pending"
	>
		<div class="flex flex-wrap items-start justify-between gap-3">
			<div class="flex min-w-[min(280px,100%)] flex-1 items-start gap-3">
				<span class="flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px] bg-[#FDE7C3] text-[#8A4B0F]">
					<FeatherIcon name="alert-triangle" class="h-[18px] w-[18px]" />
				</span>
				<div class="min-w-0">
					<p class="m-0 font-bold text-[#7C3A06]">
						{{ __("{0} kiriman COD belum menyetor uang", [pending.jumlah]) }}
					</p>
					<p class="m-0 mt-0.5 text-[13px] leading-5 text-[#8A4B0F]">
						{{ __("Uang hasil kiriman sudah diterima petugas, tetapi belum masuk laci shift ini.") }}
					</p>
				</div>
			</div>
			<div class="flex shrink-0 flex-col items-end">
				<span class="text-[11px] font-semibold uppercase tracking-wide text-[#8A4B0F]">{{ __("Belum disetor") }}</span>
				<span class="text-lg font-bold tabular-nums text-[#7C3A06]" data-test="cod-total">{{ rupiahRapat(pending.total) }}</span>
			</div>
		</div>

		<ul class="m-0 flex list-none flex-col gap-2 p-0">
			<li
				v-for="row in pending.rows"
				:key="row.name"
				class="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 rounded-xl border border-[#F5D9A8] bg-white/70 px-3 py-2"
				data-test="cod-row"
			>
				<div class="min-w-0">
					<span class="block text-sm font-semibold text-[#36414C]">
						{{ row.sales_invoice }} · {{ row.customer_name }}
					</span>
					<span class="block text-xs text-[#5F6B78]">{{ petugasText(row) }}</span>
				</div>
				<span class="whitespace-nowrap text-sm font-bold tabular-nums text-[#B83A23]">
					{{ rupiahRapat(row.uang_diterima) }}
				</span>
			</li>
		</ul>
	</section>
</template>

<script setup>
import { FeatherIcon } from "frappe-ui";
import { rupiahRapat } from "@/utils/tutupShift";

const props = defineProps({
	// cod_pending dari nextend.tutup_shift.get_data
	pending: {
		type: Object,
		default: () => ({ jumlah: 0, total: 0, rows: [] }),
	},
	labelCompany: { type: Function, default: (nama) => nama },
});

function petugasText(row) {
	const bagian = [__("Petugas: {0}", [row.courier || "-"])];
	if (row.company) bagian.push(props.labelCompany(row.company));
	return bagian.join(" · ");
}
</script>
