<template>
	<Dialog v-model="show" :options="{ title: __('Warna kaleng ini?'), size: 'md' }">
		<template #body-content>
			<div v-if="pending" class="flex flex-col gap-3 text-start" data-test="tint-choice">
				<p class="text-sm text-gray-700">
					{{
						__(
							"{0} di keranjang sudah bertinta. Kaleng yang baru ini warnanya sama dengan baris itu, atau warna/campuran lain?",
							[pending.item.item_name || pending.item.item_code]
						)
					}}
				</p>
				<p class="text-xs text-gray-500">
					{{
						__(
							"Warna sama: jumlahnya ditambah ke baris yang sudah ada (No. job dan HPP tinta tetap). Warna lain: dibuat baris baru, lalu isi No. job dan HPP tintanya lewat tombol + Tinta."
						)
					}}
				</p>
			</div>
		</template>
		<template #actions>
			<div class="flex flex-col gap-2 sm:flex-row sm:justify-end">
				<Button variant="subtle" data-test="tint-choice-cancel" @click="answer(null)">
					{{ __("Batal") }}
				</Button>
				<Button variant="outline" data-test="tint-choice-new" @click="answer('new')">
					{{ __("Baris baru (warna/campuran lain)") }}
				</Button>
				<Button
					theme="blue"
					variant="solid"
					class="m-primary"
					data-test="tint-choice-same"
					@click="answer('tinted')"
				>
					{{ __("Tambah ke baris yang sama (warna sama)") }}
				</Button>
			</div>
		</template>
	</Dialog>
</template>

<script setup>
import { Button, Dialog } from "frappe-ui";
import { computed } from "vue";

/**
 * The cashier adds a tintable base while all its cart lines are tinted
 * (posCart.pendingTintChoice): same colour joins the tinted line, another
 * colour starts a new line. Closing the dialog cancels the add.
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

function answer(choice) {
	emit("answer", choice);
}
</script>
