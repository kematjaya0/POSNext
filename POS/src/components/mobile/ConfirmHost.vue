<template>
	<ConfirmSheet
		:model-value="confirmState.open"
		:title="confirmState.title"
		:message="confirmState.message"
		:confirm-label="confirmState.confirmLabel"
		:cancel-label="confirmState.cancelLabel"
		:danger="confirmState.danger"
		@confirm="answerConfirm(true)"
		@update:model-value="(open) => !open && confirmState.open && answerConfirm(false)"
	/>
</template>

<script setup>
import ConfirmSheet from "@/components/mobile/ConfirmSheet.vue"
import { answerConfirm, confirmState } from "@/composables/useConfirm"
</script>
