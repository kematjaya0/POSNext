<!--
Read-only item list of a saved SPG order (nextend.pos_order.get_my_orders `items`), so the
SPG can check what was ordered while it waits for the cashier. Long orders show the first
rows; the rest opens with a button.
-->
<template>
	<section v-if="items.length" class="spg-items" data-test="order-items">
		<p class="spg-items-title">{{ __("Daftar barang") }} ({{ mainCount }})</p>
		<ul>
			<li
				v-for="item in shown"
				:key="item.name"
				class="spg-items-row"
				:class="{ 'spg-items-addon': item.addon_parent_key }"
				data-test="order-item"
			>
				<div class="min-w-0 flex-1">
					<p class="break-words">
						<template v-if="item.addon_parent_key">+ </template>{{ itemName(item) }}
						<span v-if="companies.size > 1 && !item.addon_parent_key" class="spg-items-tag">{{
							companyTag(item.company)
						}}</span>
					</p>
					<p class="spg-items-muted">
						{{ Number(item.qty) }} {{ item.uom }} × {{ formatCurrency(item.rate || 0, currency) }}
					</p>
					<p v-if="item.tinting_job" class="spg-items-muted">
						{{ __("Tinting job") }}: {{ item.tinting_job }}
					</p>
					<p v-if="item.keterangan" class="spg-items-muted break-words">{{ item.keterangan }}</p>
					<p v-if="item.kurang_stok" class="spg-items-short">{{ __("Stok kurang") }}</p>
				</div>
				<span class="shrink-0 whitespace-nowrap tabular-nums">
					{{ item.is_free_item ? __("Gratis") : formatCurrency(item.amount || 0, currency) }}
				</span>
			</li>
		</ul>
		<button
			v-if="items.length > limit"
			type="button"
			class="spg-items-more"
			:aria-expanded="open"
			data-action="semua-barang"
			@click="open = !open"
		>
			{{ open ? __("Tampilkan lebih sedikit") : __("Lihat semua barang") }}
		</button>
	</section>
</template>

<script setup>
import { DEFAULT_CURRENCY, formatCurrency } from "@/utils/currency";
import { companyTag } from "@/utils/spgOrderSummary";
import { computed, ref } from "vue";

const props = defineProps({
	items: { type: Array, default: () => [] },
	currency: { type: String, default: DEFAULT_CURRENCY },
	limit: { type: Number, default: 4 },
});

const open = ref(false);
const shown = computed(() => (open.value ? props.items : props.items.slice(0, props.limit)));
const mainCount = computed(() => props.items.filter((item) => !item.addon_parent_key).length);
const companies = computed(
	() => new Set(props.items.map((item) => item.company).filter(Boolean))
);

// Gelondongan add-on rows are named after their group
function itemName(item) {
	if (item.addon_parent_key && !item.addon_item) return item.addon_group || item.item_name;
	return item.item_name || item.addon_item || item.item_code;
}
</script>

<style scoped>
.spg-items { margin-top: 12px; border-top: 1px solid #eceef1; padding-top: 10px; font-size: 14px; color: #36414c; }
.spg-items-title { font-size: 12px; font-weight: 600; color: #5f6b78; }
.spg-items-row { display: flex; align-items: flex-start; justify-content: space-between; gap: 12px; padding: 8px 0; border-bottom: 1px solid #eceef1; }
.spg-items-row:last-child { border-bottom: 0; }
.spg-items-addon { padding-inline-start: 12px; }
.spg-items-muted { font-size: 12px; color: #5f6b78; }
.spg-items-short { font-size: 12px; font-weight: 600; color: #8f2c1a; }
.spg-items-tag { margin-inline-start: 4px; border-radius: 9999px; background: #f5f6f8; padding: 1px 6px; font-size: 11px; font-weight: 600; color: #5f6b78; }
.spg-items-more { min-height: 44px; width: 100%; font-size: 14px; font-weight: 600; color: #36414c; text-decoration: underline; }
</style>
