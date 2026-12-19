<template>
	<div>
		<button data-test="buka" @click="open = true">Tutup shift</button>
		<ShiftClosingDialog v-model="open" opening-shift="POS-OPE-2026-01842" @shift-closed="closed = true" />
		<p v-if="closed" data-test="closed">closed</p>
	</div>
</template>
<script setup>
import { ref } from "vue";
import ShiftClosingDialog from "/src/components/ShiftClosingDialog.vue";
const open = ref(false), closed = ref(false);
</script>
