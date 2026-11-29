<template>
	<div
		data-test="dp-split"
		class="rounded-lg border border-orange-200 bg-orange-50 px-2.5 py-2 text-xs text-start"
	>
		<div class="font-semibold text-gray-900">{{ __("Pembagian DP ke Sales Order") }}</div>
		<div class="text-gray-600">
			{{ __("Usulan 50:50, boleh diubah. Jumlahnya harus sama dengan total DP.") }}
		</div>

		<div v-for="group in groups" :key="group.company" class="mt-2">
			<label :for="inputId(group)" class="flex items-baseline justify-between gap-2">
				<span class="font-medium text-gray-800">{{ __("DP SO {0}", [group.abbr || group.company]) }}</span>
				<span class="text-gray-500">{{ __("Sisa tagihan {0}", [format(group.sisa)]) }}</span>
			</label>
			<input
				:id="inputId(group)"
				:data-test="`dp-input-${group.abbr || group.company}`"
				type="number"
				min="0"
				step="1000"
				inputmode="numeric"
				:value="modelValue[group.company] ?? 0"
				:disabled="disabled"
				:class="[
					'mt-0.5 w-full rounded-md border bg-white px-2 py-1.5 text-sm text-end focus:outline-none focus:ring-2',
					problems.rows[group.company]
						? 'border-red-400 focus:ring-red-300'
						: 'border-gray-300 focus:ring-orange-300',
				]"
				@input="update(group.company, $event.target.value)"
			/>
			<p v-if="problems.rows[group.company]" data-test="dp-row-error" class="mt-0.5 text-red-600">
				{{ problems.rows[group.company] }}
			</p>
		</div>

		<p v-if="problems.total" data-test="dp-total-error" class="mt-2 font-medium text-red-600">
			{{ problems.total }}
		</p>
		<button
			type="button"
			data-test="dp-reset"
			class="mt-2 text-orange-700 underline disabled:opacity-50"
			:disabled="disabled"
			@click="reset"
		>
			{{ __("Kembalikan ke usulan 50:50") }}
		</button>
	</div>
</template>

<script setup>
import { computed, watch } from "vue";

import { defaultDpSplit, dpSplitProblems } from "@/utils/dpSplit";

/**
 * Two inputs for the down payment of a Sales Order split into a PT and a CV
 * order (nextend POS Terpadu). The parent owns the split (v-model) and checks
 * it again with dpSplitProblems before saving; the server checks it once more.
 * The split goes back to the 50:50 proposal whenever the total or the orders
 * change, since an old split may no longer add up.
 */
const props = defineProps({
	/** @type {import("@/utils/dpSplit").DpGroup[]} */
	groups: { type: Array, required: true },
	/** Down payment received, change excluded */
	total: { type: Number, required: true },
	/** {company: amount} */
	modelValue: { type: Object, default: () => ({}) },
	format: { type: Function, default: (amount) => String(amount) },
	disabled: { type: Boolean, default: false },
});
const emit = defineEmits(["update:modelValue"]);

const problems = computed(() =>
	dpSplitProblems(props.total, props.modelValue, props.groups, props.format)
);

function inputId(group) {
	return `dp-split-${group.abbr || group.company}`.replace(/[^\w-]/g, "-");
}

function update(company, value) {
	emit("update:modelValue", { ...props.modelValue, [company]: Number(value) || 0 });
}

function reset() {
	emit("update:modelValue", defaultDpSplit(props.total, props.groups));
}

watch(
	() => JSON.stringify([props.total, props.groups.map((g) => [g.company, g.sisa, g.is_pkp])]),
	reset,
	{ immediate: true }
);
</script>
