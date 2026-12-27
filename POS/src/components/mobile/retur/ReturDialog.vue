<!-- Retur barang untuk Kepala Toko/Wakil di layar lebar: halaman HP yang sama, dalam dialog. -->
<template>
	<Dialog
		:model-value="modelValue"
		:options="{ title: judul, size: 'lg' }"
		@update:model-value="$emit('update:modelValue', $event)"
	>
		<template #body-content>
			<button
				v-if="halaman?.view === 'isi' || halaman?.view === 'periksa'"
				type="button"
				class="mb-2 flex min-h-[44px] items-center gap-1 text-sm font-semibold text-[#B83A23]"
				data-test="retur-dialog-kembali"
				@click="halaman.back()"
			>
				<FeatherIcon name="chevron-left" class="h-5 w-5" />
				{{ __("Kembali") }}
			</button>
			<div class="flex h-[65vh] flex-col overflow-y-auto rounded-xl bg-[#F5F6F8]">
				<ReturPage
					ref="halaman"
					:offline="offline"
					:bisa-retur-supplier="bisaReturSupplier"
					@title="(value) => (judul = value)"
					@retur-supplier="$emit('retur-supplier')"
					@selesai="$emit('update:modelValue', false)"
				/>
			</div>
		</template>
	</Dialog>
</template>

<script setup>
import ReturPage from "@/components/mobile/retur/ReturPage.vue"
import { Dialog, FeatherIcon } from "frappe-ui"
import { ref } from "vue"

defineProps({
	modelValue: Boolean,
	offline: Boolean,
	bisaReturSupplier: Boolean,
})
defineEmits(["update:modelValue", "retur-supplier"])

const halaman = ref(null)
const judul = ref("Retur barang")
</script>
