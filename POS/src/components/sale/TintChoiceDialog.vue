<template>
	<Dialog v-model="show" :options="{ title: __('Warna kaleng ini?'), size: 'md' }">
		<template #body-content>
			<div v-if="pending" class="flex flex-col gap-3 text-start" data-test="tint-choice">
				<p class="text-sm text-gray-700">
					{{
						__(
							"{0} di keranjang sudah bertinta. Kaleng yang baru ini warnanya sama dengan yang mana?",
							[pending.item.item_name || pending.item.item_code]
						)
					}}
				</p>
			</div>
		</template>
		<template #actions>
			<div class="flex flex-col gap-2">
				<Button
					v-for="line in pending?.lines || []"
					:key="line.line_id"
					theme="blue"
					variant="solid"
					class="m-primary w-full"
					data-test="tint-choice-same"
					@click="answer(line.line_id)"
				>
					{{ lineLabel(line) }}
				</Button>
				<Button variant="outline" data-test="tint-choice-new" @click="answer('new')">
					{{ __("Baris baru (warna/campuran lain)") }}
				</Button>
				<Button variant="subtle" data-test="tint-choice-cancel" @click="answer(null)">
					{{ __("Batal") }}
				</Button>
			</div>
		</template>
	</Dialog>
</template>

<script setup>
import { formatCurrencyId } from "@/utils/currency";
import { Button, Dialog } from "frappe-ui";
import { computed } from "vue";

/**
 * The cashier adds a tintable base while all its cart lines are tinted
 * (posCart.pendingTintChoice): same colour joins the tinted line whose button
 * is pressed, another colour starts a new line. Closing the dialog cancels the add.
 */
const props = defineProps({
	pending: { type: Object, default: null },
});
const emit = defineEmits(["answer"]);

const show = computed({
	get: () => Boolean(props.pending),
	set: (value) => {
		if (!value && props.pending) emit("answer", null);
	},
});

function lineLabel(line) {
	const rate = line.is_rate_manually_edited === 1 ? line.rate : line.price_list_rate || line.rate;
	return __("Tambah ke job {0} · {1} · {2} kaleng", [
		line.tinting?.job,
		formatCurrencyId(Number(rate) || 0),
		line.quantity,
	]);
}

function answer(choice) {
	emit("answer", choice);
}
</script>
