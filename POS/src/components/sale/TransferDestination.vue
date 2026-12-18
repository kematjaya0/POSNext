<template>
	<div :class="['space-y-1 rounded-lg border px-3 py-2 text-sm', tone]" data-test="transfer-destination">
		<div class="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
			<span class="font-bold">{{ company }}</span>
			<strong class="text-base tabular-nums" data-test="transfer-amount">{{ formatCurrencyId(amount, currency) }}</strong>
		</div>
		<div class="flex items-center justify-between gap-x-3 gap-y-1">
			<p v-if="account?.nomor" class="min-w-0 flex-1 break-words">
				<span v-if="account.bank">{{ account.bank }} · </span>
				<strong class="text-base tracking-wide tabular-nums" data-test="transfer-account-number">{{ account.nomor }}</strong>
				<span v-if="account.atas_nama"> · {{ __("a.n.") }} {{ account.atas_nama }}</span>
			</p>
			<slot name="actions" />
		</div>
		<p v-if="!account?.nomor" class="font-semibold" data-test="transfer-account-missing">
			{{ __("Nomor rekening tujuan belum diatur.") }}
		</p>
	</div>
</template>

<script setup>
import { computed } from "vue";
import { formatCurrencyId } from "@/utils/currency";

const props = defineProps({
	company: { type: String, default: "" },
	account: { type: Object, default: null },
	amount: { type: Number, required: true },
	currency: String,
});

const tone = computed(() => {
	if (/\bPT\b/i.test(props.company)) return "border-blue-300 bg-blue-50 text-blue-950";
	if (/\bCV\b/i.test(props.company)) return "border-emerald-300 bg-emerald-50 text-emerald-950";
	return "border-gray-300 bg-gray-50 text-gray-900";
});
</script>
