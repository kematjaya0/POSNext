<template>
	<BottomSheet
		:model-value="visible"
		test-prefix="install"
		:backdrop="false"
		z-class="z-[300]"
		labelledby="install-sheet-title"
		panel-class="border-t border-gray-200"
		@update:model-value="(open) => !open && later()"
	>
		<h2 id="install-sheet-title" class="text-base font-semibold text-[#36414C]">
			{{ __("Pasang aplikasi di HP") }}
		</h2>
		<p class="mt-1 text-sm text-[#5F6B78]" data-test="install-text">
			{{ hintText }}
		</p>
		<div class="mt-4 flex gap-2">
			<button
				type="button"
				class="min-h-[44px] flex-1 rounded-lg border border-gray-300 px-3 text-sm font-medium text-[#36414C]"
				data-action="nanti"
				@click="later"
			>
				{{ __("Nanti saja") }}
			</button>
			<button
				v-if="!isIos && isInstallable"
				type="button"
				class="min-h-[44px] flex-1 rounded-lg bg-[#B83A23] px-3 text-sm font-semibold text-white disabled:opacity-60"
				:disabled="installing"
				data-action="pasang"
				@click="install"
			>
				<MobileSpinner v-if="installing" class="me-1" />
				{{ __("Pasang") }}
			</button>
		</div>
	</BottomSheet>
</template>

<script setup>
import BottomSheet from "@/components/mobile/BottomSheet.vue"
import MobileSpinner from "@/components/mobile/MobileSpinner.vue"
import { usePWAInstall } from "@/composables/usePWAInstall"
import { computed, ref } from "vue"

const {
	isInstallable,
	isInstalled,
	isIos,
	showInstallBadge,
	showIosHint,
	promptInstall,
	snoozeBadge,
} = usePWAInstall()

// Opened from the menu even when the automatic offer was snoozed
const forced = ref(false)

const visible = computed(
	() =>
		!isInstalled.value &&
		(forced.value || showInstallBadge.value || showIosHint.value),
)
// The menu item stays available: without Chrome's offer the sheet shows manual steps
const canInstall = computed(() => !isInstalled.value)

const hintText = computed(() => {
	if (isIos) return __("Ketuk Bagikan lalu Tambah ke Layar Utama")
	if (isInstallable.value) return __("Buka lebih cepat dari layar utama, tanpa mengetik alamat lagi.")
	return __("Di Chrome: ketuk menu titik tiga (kanan atas), lalu pilih Instal aplikasi atau Tambahkan ke layar utama.")
})

const installing = ref(false)

async function install() {
	if (installing.value) return
	installing.value = true
	try {
		await promptInstall()
		forced.value = false
	} finally {
		installing.value = false
	}
}

function later() {
	forced.value = false
	snoozeBadge()
}

defineExpose({
	canInstall,
	open: () => {
		forced.value = true
	},
})
</script>
