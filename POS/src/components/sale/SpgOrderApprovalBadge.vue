<template>
	<span
		v-if="appearance"
		class="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-semibold leading-4 ring-1 ring-inset"
		:class="appearance.color"
		:title="appearance.description"
		data-test="order-approval"
	>
		<FeatherIcon :name="appearance.icon" class="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
		{{ appearance.label }}
	</span>
</template>

<script setup>
import { FeatherIcon } from "frappe-ui";
import { computed } from "vue";

const props = defineProps({ status: String });

const appearances = {
	Pending: {
		icon: "clock",
		label: __("Menunggu"),
		description: __("Menunggu persetujuan"),
		color: "bg-amber-50 text-amber-900 ring-amber-200",
	},
	Approved: {
		icon: "check-circle",
		label: __("Siap dibayar"),
		description: __("Disetujui"),
		color: "bg-emerald-50 text-emerald-900 ring-emerald-200",
	},
	Rejected: {
		icon: "x-circle",
		label: __("Ditolak"),
		color: "bg-rose-50 text-rose-900 ring-rose-200",
	},
};

const appearance = computed(() => appearances[props.status]);
</script>
