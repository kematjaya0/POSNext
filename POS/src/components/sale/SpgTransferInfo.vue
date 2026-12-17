<template>
	<section class="mt-3 space-y-2 border-t border-gray-200 pt-3">
		<button
			type="button"
			data-action="transfer-info"
			class="min-h-11 w-full rounded-lg border border-gray-300 px-3 text-sm font-medium"
			:aria-expanded="open"
			:disabled="loading"
			@click="toggle"
		>
			<MobileSpinner v-if="loading" class="me-1" />
			{{ open ? __("Sembunyikan info transfer") : __("Lihat info transfer") }}
		</button>
		<div v-if="open" class="space-y-2">
			<p class="text-xs text-gray-700">{{ __("Perkiraan untuk pembayaran penuh. Pastikan nominal akhir di kasir sebelum transfer.") }}</p>
			<label v-if="transferModes.length > 1" class="flex flex-col gap-1 text-xs text-gray-700">
				{{ __("Metode transfer") }}
				<select v-model="transferMode" class="min-h-10 rounded-md border border-gray-300 px-2 text-sm">
					<option v-for="mode in transferModes" :key="mode" :value="mode">{{ mode }}</option>
				</select>
			</label>
			<template v-if="transferParts.length && transferMode">
				<TransferDestination
					v-for="part in transferParts"
					:key="part.name"
					:company="part.company"
					:account="transferSetup?.rekening_mode?.[transferMode]?.[part.company]"
					:amount="Number(part.grand_total || 0)"
					:currency="currency"
				/>
			</template>
			<p v-else class="text-sm text-gray-700">{{ __("Rincian rekening per perusahaan belum tersedia. Cek di kasir.") }}</p>
		</div>
	</section>
</template>

<script setup>
import MobileSpinner from "@/components/mobile/MobileSpinner.vue"
import TransferDestination from "@/components/sale/TransferDestination.vue"
import { useToast } from "@/composables/useToast"
import { call } from "@/utils/apiWrapper"
import { computed, ref } from "vue"

const props = defineProps({ orderName: { type: String, required: true }, currency: String, posProfile: String })
const { showError } = useToast()

const open = ref(false)
const loading = ref(false)
const transferSetup = ref(null)
const transferMode = ref("")
const transferParts = ref([])
const transferModes = computed(() => {
	const modes = transferSetup.value?.modes || []
	const available = modes.filter((mode) =>
		transferParts.value.every((part) => transferSetup.value?.rekening_mode?.[mode]?.[part.company]?.nomor),
	)
	return available.length ? available : modes
})

async function toggle() {
	if (open.value) {
		open.value = false
		return
	}
	if (loading.value) return
	loading.value = true
	try {
		const [pesanan, setup] = await Promise.all([
			call("nextend.pos_order.get_order", { name: props.orderName }),
			transferSetup.value || call("nextend.treasury.transfer.get_kasir_setup", { pos_profile: props.posProfile }),
		])
		transferSetup.value = setup
		transferParts.value = (pesanan?.parts || []).filter((part) => part.company)
		transferMode.value = transferModes.value[0] || ""
		open.value = true
	} catch (error) {
		showError(error?.messages?.[0] || error?.message || __("Gagal memuat info transfer"))
	} finally {
		loading.value = false
	}
}
</script>
