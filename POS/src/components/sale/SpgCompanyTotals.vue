<!--
Total of each nota (PT / CV) of an SPG order, big, so the customer and the SPG know what is paid
at the cashier for each company; the overall total sits smaller below. Shown only when the order
has more than one company (see minGroups).
-->
<template>
	<div v-if="groups.length >= minGroups" class="spg-ct" :class="mobile ? 'spg-ct-m' : 'spg-ct-d'" data-test="company-totals">
		<p class="spg-ct-title">{{ __("Dibayar terpisah per nota") }}</p>
		<div class="spg-ct-cards">
			<div v-for="group in groups" :key="group.key" class="spg-ct-card" data-test="company-total">
				<span class="spg-ct-tag" data-test="company-total-tag">{{ group.tag }}</span>
				<span v-if="group.label" class="spg-ct-label">{{ group.label }}</span>
				<span class="spg-ct-amount" data-test="company-total-amount">{{ money(group.payable) }}</span>
				<span v-if="group.note" class="spg-ct-label">{{ group.note }}</span>
			</div>
		</div>
		<p class="spg-ct-all" data-test="company-total-all">
			<span>{{ __("Total keseluruhan") }}</span>
			<span class="tabular-nums">{{ money(total) }}</span>
		</p>
	</div>
</template>

<script setup>
import { formatCurrency } from "@/utils/currency";

const props = defineProps({
	/** [{key, tag, label?, note?, payable}] */
	groups: { type: Array, default: () => [] },
	total: { type: Number, default: 0 },
	currency: { type: String, default: "IDR" },
	mobile: { type: Boolean, default: true },
	/** Fewest companies for which the cards show (a single company needs no split) */
	minGroups: { type: Number, default: 2 },
});

const money = (value) => formatCurrency(Number(value) || 0, props.currency);
</script>

<style scoped>
.spg-ct-m { --ct-accent: #dc4c31; --ct-strong: #b83a23; --ct-tint: #fbedea; --ct-text: #36414c; --ct-muted: #5f6b78; --ct-line: #eceef1; }
.spg-ct-d { --ct-accent: #2563eb; --ct-strong: #1d4ed8; --ct-tint: #eff6ff; --ct-text: #1f2937; --ct-muted: #6b7280; --ct-line: #e5e7eb; }
.spg-ct { color: var(--ct-text); }
.spg-ct-title { font-size: 12px; font-weight: 600; color: var(--ct-muted); margin-bottom: 6px; }
.spg-ct-cards { display: grid; grid-template-columns: repeat(auto-fit, minmax(150px, 1fr)); gap: 8px; }
.spg-ct-card { display: flex; flex-direction: column; gap: 2px; border: 1px solid var(--ct-accent); background: var(--ct-tint); border-radius: 12px; padding: 10px 12px; }
.spg-ct-tag { font-size: 13px; font-weight: 700; color: var(--ct-strong); }
.spg-ct-label { font-size: 11px; color: var(--ct-muted); }
.spg-ct-amount { font-size: 18px; white-space: nowrap; font-weight: 800; line-height: 1.2; font-variant-numeric: tabular-nums; word-break: break-word; }
.spg-ct-all { display: flex; justify-content: space-between; margin-top: 8px; font-size: 13px; color: var(--ct-muted); }
</style>
