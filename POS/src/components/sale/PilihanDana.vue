<template>
	<fieldset class="rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-sm" data-test="pilihan-dana">
		<legend class="px-1 text-xs font-semibold text-amber-900">
			{{ __("Uang transfer pelanggan {0}", [nominal]) }}
		</legend>
		<label v-for="opsi in OPSI" :key="opsi.value" class="flex cursor-pointer items-start gap-2 py-1">
			<input
				type="radio"
				class="mt-1"
				:name="name"
				:value="opsi.value"
				:checked="modelValue === opsi.value"
				:data-test="`pilih-${opsi.value}`"
				@change="emit('update:modelValue', opsi.value)"
			/>
			<span>
				<span class="font-medium text-gray-900">{{ __(opsi.label) }}</span>
				<span class="block text-xs text-gray-600">{{ __(opsi.keterangan) }}</span>
			</span>
		</label>
	</fieldset>
</template>

<script setup>
/**
 * Choice the approver must make for money already received by transfer when a sale is
 * cancelled (nextend.dana_batal): refund it, or keep it as the customer's balance.
 */
defineProps({
	modelValue: { type: String, default: "" },
	/** Formatted amount, shown in the legend. */
	nominal: { type: String, default: "" },
	/** Radio group name, unique per row. */
	name: { type: String, required: true },
});
const emit = defineEmits(["update:modelValue"]);

const OPSI = [
	{
		value: "Dikembalikan",
		label: "Dikembalikan",
		keterangan: "Bagian keuangan mentransfer balik ke rekening pelanggan.",
	},
	{
		value: "Dititip",
		label: "Dititip",
		keterangan: "Jadi saldo pelanggan, dipakai lewat kredit customer saat belanja berikutnya.",
	},
];
</script>
