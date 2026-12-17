<template>
	<label class="flex flex-wrap items-center gap-2 text-xs font-semibold">
		{{ __("Jalur pengiriman") }}
		<select
			:value="modelValue"
			data-test="jalur-pengiriman"
			class="rounded border border-gray-300 bg-white px-2 py-1.5 text-sm"
			@change="changeRoute"
		>
			<option value="Pusat">{{ __("Kirim Pusat") }}</option>
			<option value="Cabang">{{ __("Kirim Cabang Sendiri") }}</option>
		</select>
	</label>
</template>

<script setup>
defineProps({ modelValue: { type: String, default: "Pusat" } });
const emit = defineEmits(["update:modelValue"]);

function changeRoute(event) {
	emit("update:modelValue", event.target.value);
	event.target.blur();
}
</script>
