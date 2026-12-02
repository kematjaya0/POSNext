<template>
	<!-- Icon-Only Sidebar - Hidden on Mobile, Visible on Desktop -->
	<div
		class="hidden lg:flex w-16 flex-shrink-0 bg-white border-e border-gray-200 flex-col items-center py-4 flex flex-col gap-2"
	>
		<!-- Promotions -->
		<button
			@click="handleMenuClick('promotions')"
			:class="[
				'w-12 h-12 rounded-lg flex items-center justify-center transition-all relative group',
				activeMenu === 'promotions'
					? 'bg-green-100 text-green-600'
					: 'text-gray-600 hover:bg-gray-100 hover:text-gray-900',
			]"
			:title="__('Promotions')"
		>
			<FeatherIcon name="tag" class="w-5 h-5" />
			<div
				class="absolute start-full ms-2 px-2 py-1 bg-gray-900 text-white text-xs rounded opacity-0 group-hover:opacity-100 transition-opacity pointer-events-none whitespace-nowrap z-50"
			>
				{{ __("Promotions") }}
			</div>
		</button>

		<!-- Products -->
		<button
			@click="handleMenuClick('products')"
			:class="[
				'w-12 h-12 rounded-lg flex items-center justify-center transition-all relative group',
				activeMenu === 'products'
					? 'bg-purple-100 text-purple-600'
					: 'text-gray-600 hover:bg-gray-100 hover:text-gray-900',
			]"
			:title="__('Products')"
		>
			<FeatherIcon name="package" class="w-5 h-5" />
			<div
				class="absolute start-full ms-2 px-2 py-1 bg-gray-900 text-white text-xs rounded opacity-0 group-hover:opacity-100 transition-opacity pointer-events-none whitespace-nowrap z-50"
			>
				{{ __("Products") }}
			</div>
		</button>

		<!-- Invoices -->
		<button
			@click="handleMenuClick('invoices')"
			:class="[
				'w-12 h-12 rounded-lg flex items-center justify-center transition-all relative group',
				activeMenu === 'invoices'
					? 'bg-indigo-100 text-indigo-600'
					: 'text-gray-600 hover:bg-gray-100 hover:text-gray-900',
			]"
			:title="__('Invoice Management')"
		>
			<FeatherIcon name="file-text" class="w-5 h-5" />
			<div
				class="absolute start-full ms-2 px-2 py-1 bg-gray-900 text-white text-xs rounded opacity-0 group-hover:opacity-100 transition-opacity pointer-events-none whitespace-nowrap z-50"
			>
				{{ __("Invoice Management") }}
			</div>
		</button>

		<!-- Perlu Persetujuan (nextend.persetujuan): penyetuju saja, angka = antrean -->
		<button
			v-if="showApproval"
			data-test="sidebar-persetujuan"
			@click="handleMenuClick('persetujuan')"
			:class="[
				'w-12 h-12 rounded-lg flex items-center justify-center transition-all relative group',
				activeMenu === 'persetujuan'
					? 'bg-red-100 text-red-600'
					: 'text-gray-600 hover:bg-gray-100 hover:text-gray-900',
			]"
			:title="__('Perlu Persetujuan')"
		>
			<FeatherIcon name="check-square" class="w-5 h-5" />
			<span
				v-if="approvalCount"
				class="absolute -top-1 -end-1 min-w-[1.25rem] rounded-full bg-red-500 px-1 text-center text-[11px] font-semibold leading-5 text-white"
				data-test="badge-persetujuan"
			>
				{{ approvalCount > 99 ? "99+" : approvalCount }}
			</span>
			<div
				class="absolute start-full ms-2 px-2 py-1 bg-gray-900 text-white text-xs rounded opacity-0 group-hover:opacity-100 transition-opacity pointer-events-none whitespace-nowrap z-50"
			>
				{{ __("Perlu Persetujuan") }}
			</div>
		</button>

		<!-- Pemakaian Tinta (nextend): SPG & kepala toko -->
		<button
			v-if="showTintaUsage"
			@click="handleMenuClick('tinta')"
			:class="[
				'w-12 h-12 rounded-lg flex items-center justify-center transition-all relative group',
				activeMenu === 'tinta'
					? 'bg-teal-100 text-teal-600'
					: 'text-gray-600 hover:bg-gray-100 hover:text-gray-900',
			]"
			:title="__('Tinta')"
		>
			<FeatherIcon name="droplet" class="w-5 h-5" />
			<div
				class="absolute start-full ms-2 px-2 py-1 bg-gray-900 text-white text-xs rounded opacity-0 group-hover:opacity-100 transition-opacity pointer-events-none whitespace-nowrap z-50"
			>
				{{ __("Tinta") }}
			</div>
		</button>

		<!-- Pengeluaran Kas (nextend): kasir dengan shift terbuka, online saja -->
		<button
			v-if="showCashExpense"
			@click="handleMenuClick('pengeluaran')"
			:class="[
				'w-12 h-12 rounded-lg flex items-center justify-center transition-all relative group',
				activeMenu === 'pengeluaran'
					? 'bg-teal-100 text-teal-600'
					: 'text-gray-600 hover:bg-gray-100 hover:text-gray-900',
			]"
			:title="__('Pengeluaran Kas')"
		>
			<FeatherIcon name="dollar-sign" class="w-5 h-5" />
			<div
				class="absolute start-full ms-2 px-2 py-1 bg-gray-900 text-white text-xs rounded opacity-0 group-hover:opacity-100 transition-opacity pointer-events-none whitespace-nowrap z-50"
			>
				{{ __("Pengeluaran Kas") }}
			</div>
		</button>

		<!-- Panduan (nextend): docs marked "Tampil di POS" -->
		<button
			@click="handleMenuClick('panduan')"
			:class="[
				'w-12 h-12 rounded-lg flex items-center justify-center transition-all relative group',
				activeMenu === 'panduan'
					? 'bg-blue-100 text-blue-600'
					: 'text-gray-600 hover:bg-gray-100 hover:text-gray-900',
			]"
			:title="__('Panduan')"
		>
			<FeatherIcon name="book-open" class="w-5 h-5" />
			<div
				class="absolute start-full ms-2 px-2 py-1 bg-gray-900 text-white text-xs rounded opacity-0 group-hover:opacity-100 transition-opacity pointer-events-none whitespace-nowrap z-50"
			>
				{{ __("Panduan") }}
			</div>
		</button>

		<!-- Spacer to push settings to bottom -->
		<div class="flex-1"></div>

		<!-- Divider -->
		<div class="w-8 border-t border-gray-200 my-2"></div>

		<!-- Settings -->
		<button
			@click="handleMenuClick('settings')"
			:class="[
				'w-12 h-12 rounded-lg flex items-center justify-center transition-all relative group',
				activeMenu === 'settings'
					? 'bg-gray-100 text-gray-900'
					: 'text-gray-600 hover:bg-gray-100 hover:text-gray-900',
			]"
			:title="__('Settings')"
		>
			<FeatherIcon name="settings" class="w-5 h-5" />
			<div
				class="absolute start-full ms-2 px-2 py-1 bg-gray-900 text-white text-xs rounded opacity-0 group-hover:opacity-100 transition-opacity pointer-events-none whitespace-nowrap z-50"
			>
				{{ __("Settings") }}
			</div>
		</button>
	</div>
</template>

<script setup>
import { FeatherIcon } from "frappe-ui";
import { ref } from "vue";

defineProps({
	showApproval: { type: Boolean, default: false },
	approvalCount: { type: Number, default: 0 },
	showTintaUsage: { type: Boolean, default: false },
	showCashExpense: { type: Boolean, default: false },
});

const emit = defineEmits(["menu-clicked"]);

const activeMenu = ref("");

function handleMenuClick(menuItem) {
	activeMenu.value = menuItem;
	emit("menu-clicked", menuItem);
}
</script>
