<!--
Kepala Toko / Wakil, the "Pesanan" tab: one button to make an order, then two lists -
pesanan (ready goods) and Sales Order (goods without stock). The list is the slot.
-->
<template>
	<div class="px-4 pt-4" data-test="kt-pesanan-tab">
		<button
			type="button"
			class="min-h-[48px] w-full rounded-xl bg-[#B83A23] px-4 text-sm font-semibold text-white"
			data-test="kt-buat-pesanan"
			@click="$emit('buat')"
		>
			{{ __("Buat pesanan") }}
		</button>
		<div class="mt-3 grid grid-cols-2 gap-1 rounded-xl bg-gray-100 p-1">
			<button
				v-for="item in segments"
				:key="item.key"
				type="button"
				class="min-h-[44px] rounded-lg px-2 text-sm"
				:class="
					modelValue === item.key
						? 'bg-white font-semibold text-[#36414C] shadow-sm'
						: 'text-[#5F6B78]'
				"
				:aria-pressed="modelValue === item.key"
				:data-test="`kt-segment-${item.key}`"
				@click="$emit('update:modelValue', item.key)"
			>
				{{ item.label }} ({{ item.count }})
			</button>
		</div>
		<p class="mt-2 text-xs text-[#5F6B78]" data-test="kt-segment-hint">
			{{
				modelValue === "so"
					? __("Sales Order: barang tanpa stok, dibayar di kasir.")
					: __("Pesanan: barang ready, dibayar di kasir.")
			}}
		</p>
	</div>
	<slot />
</template>

<script setup>
import { computed } from "vue"

const props = defineProps({
	/** "pesanan" or "so" */
	modelValue: { type: String, required: true },
	pesananCount: { type: Number, default: 0 },
	soCount: { type: Number, default: 0 },
})
defineEmits(["update:modelValue", "buat"])

const segments = computed(() => [
	{ key: "pesanan", label: __("Pesanan"), count: props.pesananCount },
	{ key: "so", label: __("Sales Order"), count: props.soCount },
])
</script>
