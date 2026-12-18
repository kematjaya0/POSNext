<template>
	<fieldset data-test="jalur-pengiriman" class="min-w-0">
		<legend class="mb-2 text-xs font-semibold text-[#36414C]">{{ __("Jalur pengiriman") }}</legend>
		<div class="grid grid-cols-2 gap-2">
			<label
				v-for="route in routes"
				:key="route.value"
				class="relative block min-w-0 cursor-pointer"
			>
				<input
					v-model="selected"
					type="radio"
					:name="name"
					:value="route.value"
					:data-route="route.value"
					class="peer sr-only"
				/>
				<span
					class="flex h-full min-h-[76px] flex-col gap-1.5 rounded-xl border border-gray-200 bg-white p-2.5 text-[#36414C] peer-checked:border-[#B83A23] peer-checked:bg-[#FFF3EE] peer-checked:text-[#B83A23] peer-focus-visible:ring-2 peer-focus-visible:ring-[#B83A23] peer-focus-visible:ring-offset-2"
				>
					<span class="flex items-center justify-between gap-1">
						<FeatherIcon :name="route.icon" class="h-4 w-4 shrink-0" aria-hidden="true" />
						<FeatherIcon
							v-if="modelValue === route.value"
							name="check-circle"
							class="h-4 w-4 shrink-0"
							aria-hidden="true"
						/>
					</span>
					<span class="text-sm font-semibold leading-tight">{{ __(route.label) }}</span>
				</span>
			</label>
		</div>
	</fieldset>
</template>

<script setup>
import { FeatherIcon } from "frappe-ui";
import { computed, useId } from "vue";

const props = defineProps({ modelValue: { type: String, default: "Pusat" } });
const emit = defineEmits(["update:modelValue"]);
const name = useId();
const selected = computed({
	get: () => props.modelValue,
	set: (value) => emit("update:modelValue", value),
});
const routes = [
	{ value: "Pusat", label: "Kirim Pusat", icon: "truck" },
	{ value: "Cabang", label: "Kirim Cabang", icon: "home" },
];
</script>
