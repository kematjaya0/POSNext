<template>
	<div class="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-gray-700">
		<p class="me-1">{{ __("Bukti transfer (opsional)") }}</p>
		<div class="flex flex-wrap gap-2">
			<label :class="buttonClass">
				{{ __("Ambil foto") }}
				<input
					type="file"
					accept="image/*"
					capture="environment"
					class="sr-only"
					:disabled="disabled || uploading"
					@change="pick"
				/>
			</label>
			<label :class="buttonClass">
				{{ __("Pilih file") }}
				<input
					type="file"
					accept="image/*,application/pdf"
					class="sr-only"
					:disabled="disabled || uploading"
					@change="pick"
				/>
			</label>
		</div>
		<p aria-live="polite" class="empty:hidden">
			<span v-if="uploading">{{ __("Mengunggah…") }}</span>
			<span v-else-if="fileUrl" class="font-medium text-emerald-800">{{ __("Bukti terlampir") }}</span>
		</p>
	</div>
</template>

<script setup>
import { computed } from "vue";

const props = defineProps({ disabled: Boolean, uploading: Boolean, fileUrl: String });
const emit = defineEmits(["pick"]);
const buttonClass = computed(() => [
	"inline-flex min-h-10 items-center rounded-md border border-gray-300 bg-white px-3 font-medium focus-within:ring-2 focus-within:ring-blue-600",
	props.disabled || props.uploading ? "opacity-50" : "cursor-pointer",
]);

function pick(event) {
	const input = event.target;
	const file = input.files?.[0];
	input.value = "";
	if (file) emit("pick", file);
}
</script>
