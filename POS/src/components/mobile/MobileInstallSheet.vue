<template>
	<Transition
		enter-active-class="transition-transform duration-200 ease-out"
		enter-from-class="translate-y-full"
		leave-active-class="transition-transform duration-150 ease-in"
		leave-to-class="translate-y-full"
	>
		<div
			v-if="visible"
			class="fixed inset-x-0 bottom-0 z-[300] rounded-t-2xl border-t border-gray-200 bg-white p-4 shadow-2xl"
			style="padding-bottom: calc(1rem + env(safe-area-inset-bottom))"
			role="dialog"
			aria-labelledby="install-sheet-title"
			data-test="install-sheet"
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
					class="min-h-[44px] flex-1 rounded-lg bg-[#B83A23] px-3 text-sm font-semibold text-white"
					data-action="pasang"
					@click="install"
				>
					{{ __("Pasang") }}
				</button>
			</div>
		</div>
	</Transition>
</template>

<script setup>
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

async function install() {
	await promptInstall()
	forced.value = false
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
