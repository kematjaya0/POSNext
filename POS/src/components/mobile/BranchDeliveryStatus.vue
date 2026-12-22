<template>
	<div class="mobile-queue-page flex flex-col gap-3 p-4 text-sm" data-test="branch-delivery-status">
		<form class="flex items-end gap-2" role="search" @submit.prevent="load">
			<label class="flex min-w-0 flex-1 flex-col gap-1 text-sm font-medium">
				{{ __("Cari kiriman") }}
				<input
					v-model="search"
					type="search"
					:placeholder="__('No. nota atau nama pelanggan')"
					class="min-h-11 rounded-xl border border-gray-200 bg-white px-3"
				/>
			</label>
			<button type="submit" class="min-h-11 rounded-xl bg-[#B83A23] px-4 text-sm font-semibold text-white">
				{{ __("Cari") }}
			</button>
		</form>

		<p v-if="loading" class="text-sm text-[#5F6B78]" role="status">{{ __("Memuat kiriman…") }}</p>
		<p v-else-if="error" class="rounded-xl bg-red-50 p-3 text-sm text-red-700" role="alert">{{ error }}</p>
		<p v-else-if="!rows.length" class="py-6 text-center text-sm text-[#5F6B78]">
			{{ __("Tidak ada kiriman cabang yang cocok.") }}
		</p>
		<ul v-else class="flex flex-col gap-2">
			<li v-for="row in rows" :key="row.name" class="rounded-xl border border-gray-200 bg-white p-3">
				<div class="flex flex-wrap items-center justify-between gap-2">
					<span class="min-w-0 flex-1 break-words text-sm font-semibold">{{ row.customer_name }}</span>
					<span
						class="inline-flex shrink-0 items-center rounded-full px-2 py-1 text-xs font-semibold"
						:class="statusClasses[row.status] || 'bg-gray-100 text-gray-700'"
					>
						{{ __(row.status) }}
					</span>
				</div>
				<p class="mt-1 break-words text-xs text-[#5F6B78]">{{ row.sales_invoice }} · {{ row.warehouse_group }}</p>
			</li>
		</ul>
	</div>
</template>

<script setup>
import { call } from "@/utils/apiWrapper"
import { ref, watch } from "vue"

const props = defineProps({ posProfile: { type: String, default: "" } })
const search = ref("")
const rows = ref([])
const loading = ref(false)
const error = ref("")
const statusClasses = {
	"Menunggu Helper": "bg-gray-100 text-gray-700",
	"Diambil Helper": "bg-amber-100 text-amber-800",
	"Di Jalan": "bg-blue-100 text-blue-800",
	Diserahkan: "bg-green-100 text-green-800",
	Gagal: "bg-red-100 text-red-800",
}

let request = 0
async function load() {
	const id = ++request
	loading.value = true
	error.value = ""
	try {
		const result = await call("nextend.pengiriman.get_branch_status", {
			search: search.value,
			pos_profile: props.posProfile,
		})
		if (id === request) rows.value = result
	} catch (e) {
		if (id === request) error.value = e?.messages?.[0] || e?.message || __("Kiriman belum bisa dimuat.")
	} finally {
		if (id === request) loading.value = false
	}
}

watch(() => props.posProfile, load, { immediate: true })
</script>
