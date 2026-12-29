<template>
	<div class="mobile-shell flex min-h-0 flex-1 flex-col bg-[#F5F6F8] text-[#36414C]">
		<header
			class="flex min-h-[52px] flex-shrink-0 items-center gap-2 border-b border-gray-200 bg-white px-4"
			data-test="mobile-header"
		>
			<slot name="header">
				<h1 class="flex-1 truncate text-base font-semibold">{{ title }}</h1>
			</slot>
		</header>

		<div class="relative h-0 flex-shrink-0"><TopProgress /></div>

		<main class="relative flex min-h-0 flex-1 flex-col overflow-y-auto" data-test="mobile-body">
			<slot />
		</main>

		<slot name="above-nav" />

		<nav
			class="flex flex-shrink-0 border-t border-gray-200 bg-white"
			style="padding-bottom: env(safe-area-inset-bottom)"
			:aria-label="__('Menu utama')"
			data-test="mobile-nav"
		>
			<button
				v-for="tab in tabs"
				:key="tab.key"
				type="button"
				:data-tab="tab.key"
				:aria-current="active === tab.key ? 'page' : undefined"
				class="relative flex min-h-[56px] min-w-[44px] flex-1 touch-manipulation flex-col items-center justify-center gap-0.5 text-[11px] font-medium"
				:class="active === tab.key ? 'text-[#B83A23]' : 'text-[#5F6B78]'"
				@click="emit('navigate', tab.key)"
			>
				<span class="relative">
					<MobileIcon :name="tab.icon" class="h-6 w-6" />
					<span
						v-if="badgeOf(tab.key) > 0"
						data-test="badge"
						class="absolute -end-2 -top-1 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-[#C53030] px-1 text-[10px] font-bold leading-none text-white"
					>
						{{ badgeOf(tab.key) }}
					</span>
				</span>
				<span>{{ tab.label }}</span>
			</button>
		</nav>
	</div>
</template>

<script setup>
import MobileIcon from "@/components/mobile/MobileIcon.vue"
import TopProgress from "@/components/mobile/TopProgress.vue"
import { computed } from "vue"

const props = defineProps({
	role: {
		type: String,
		required: true,
		validator: (v) => ["spg", "kt"].includes(v),
	},
	active: { type: String, default: "" },
	badges: { type: Object, default: () => ({}) },
	/** Kepala Toko: their orders are Sales Orders */
	salesOrder: Boolean,
	title: { type: String, default: "" },
})
const emit = defineEmits(["navigate"])

const tabs = computed(() =>
	props.role === "spg"
		? [
				{ key: "jual", label: __("Jual"), icon: "shopping-bag" },
				{ key: "pesanan", label: __("Pesanan Saya"), icon: "clipboard" },
				{ key: "omset", label: __("Omset"), icon: "bar-chart" },
				{ key: "lainnya", label: __("Lainnya"), icon: "more" },
			]
		: [
				{ key: "beranda", label: __("Beranda"), icon: "home" },
				{
					key: "pesanan",
					label: props.salesOrder ? __("Sales Order") : __("Pesanan"),
					icon: "clipboard",
				},
				{ key: "kaskecil", label: __("Kas Kecil"), icon: "wallet" },
				{ key: "setujui", label: __("Setujui"), icon: "check-circle" },
				{ key: "lainnya", label: __("Lainnya"), icon: "more" },
			],
)

const badgeOf = (key) => Number(props.badges?.[key]) || 0
</script>
