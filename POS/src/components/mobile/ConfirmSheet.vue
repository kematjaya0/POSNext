<template>
	<BottomSheet
		:model-value="modelValue"
		test-prefix="confirm"
		role="alertdialog"
		labelledby="confirm-sheet-title"
		z-class="z-[650]"
		panel-class="pt-0"
		@update:model-value="(v) => emit('update:modelValue', v)"
	>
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
	</BottomSheet>
</template>

<script setup>
import BottomSheet from "@/components/mobile/BottomSheet.vue"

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
