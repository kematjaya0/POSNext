<template>
	<Transition
		enter-active-class="transition-opacity duration-150"
		enter-from-class="opacity-0"
		leave-active-class="transition-opacity duration-100"
		leave-to-class="opacity-0"
	>
		<div
			v-if="modelValue"
			class="fixed inset-0 z-[400] flex items-end bg-black/40"
			data-test="confirm-sheet-overlay"
			@click.self="close"
		>
			<div
				class="w-full rounded-t-[22px] bg-white px-4 pt-2"
				style="padding-bottom: calc(1rem + env(safe-area-inset-bottom))"
				role="alertdialog"
				aria-labelledby="confirm-sheet-title"
				data-test="confirm-sheet"
			>
				<div class="mx-auto mb-3 h-1 w-10 rounded-full bg-gray-300" data-test="confirm-handle"></div>
				<h2 id="confirm-sheet-title" class="text-base font-semibold text-[#36414C]" data-test="confirm-title">
					{{ title }}
				</h2>
				<p v-if="message" class="mt-1 text-sm text-[#5F6B78]" data-test="confirm-message">
					{{ message }}
				</p>
				<div class="mt-4 flex gap-2">
					<button
						type="button"
						class="min-h-[48px] flex-1 rounded-[14px] border border-gray-300 px-3 text-sm font-medium text-[#36414C]"
						data-test="confirm-cancel"
						@click="close"
					>
						{{ cancelLabel }}
					</button>
					<button
						type="button"
						class="min-h-[48px] flex-1 rounded-[14px] px-3 text-sm font-semibold text-white"
						:class="danger ? 'bg-[#B83A23]' : 'bg-[#36414C]'"
						data-test="confirm-ok"
						@click="confirm"
					>
						{{ confirmLabel }}
					</button>
				</div>
			</div>
		</div>
	</Transition>
</template>

<script setup>
defineProps({
	modelValue: Boolean,
	title: { type: String, default: "" },
	message: { type: String, default: "" },
	confirmLabel: { type: String, default: "Ya" },
	cancelLabel: { type: String, default: "Tidak" },
	danger: { type: Boolean, default: false },
})
const emit = defineEmits(["confirm", "update:modelValue"])

function close() {
	emit("update:modelValue", false)
}

function confirm() {
	emit("confirm")
	emit("update:modelValue", false)
}
</script>
