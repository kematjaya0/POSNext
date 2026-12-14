<template>
	<button
		type="button"
		class="appr-card block w-full rounded-2xl border border-gray-200 bg-white px-4 py-3 text-start shadow-[0_1px_2px_rgba(54,65,76,0.06)]"
		:data-test="`appr-card-${card.id}`"
		@click="emit('open', card)"
	>
		<span class="flex items-baseline justify-between gap-3">
			<span class="min-w-0 truncate text-xs font-semibold uppercase tracking-wide text-[#B83A23]" data-test="appr-title">
				{{ card.title }}
			</span>
			<span class="flex-shrink-0 text-xs text-[#5F6B78]" data-test="appr-time">{{ ago }}</span>
		</span>

		<span class="mt-1.5 flex items-start justify-between gap-3">
			<span
				class="appr-clamp min-w-0 flex-1 break-words text-[15px] font-semibold leading-snug text-[#36414C]"
				data-test="appr-subject"
			>
				{{ card.subject }}
			</span>
			<span
				v-if="amountLabel"
				class="max-w-[48%] flex-shrink-0 break-words text-end text-lg font-bold leading-tight text-[#36414C]"
				data-test="appr-amount"
			>
				{{ amountLabel }}
			</span>
		</span>

		<span v-if="card.meta" class="mt-1 block truncate text-[13px] text-[#5F6B78]" data-test="appr-meta">
			{{ card.meta }}
		</span>
		<span
			v-if="card.snippet"
			class="appr-clamp mt-1.5 block break-words text-[13px] leading-snug text-[#36414C]"
			data-test="appr-snippet"
		>
			{{ card.snippet }}
		</span>

		<span v-if="card.chips.length" class="mt-2 flex flex-wrap gap-1.5">
			<span
				v-for="chip in card.chips"
				:key="chip.text"
				class="rounded-full px-2.5 py-0.5 text-xs font-semibold"
				:class="CHIP[chip.tone] || CHIP.warn"
				data-test="appr-chip"
			>
				{{ chip.text }}
			</span>
		</span>
	</button>
</template>

<script setup>
import { computed } from "vue"
import { rp, waktuLalu } from "./approvalCardModel"

const props = defineProps({
	card: { type: Object, required: true },
	now: { type: Date, default: () => new Date() },
})
const emit = defineEmits(["open"])

const CHIP = {
	warn: "bg-amber-100 text-amber-800",
	danger: "bg-[#C53030] text-white",
	ok: "bg-green-100 text-[#2F6B4F]",
	muted: "bg-gray-100 text-[#5F6B78]",
}

const ago = computed(() => waktuLalu(props.card.time, props.now))
const amountLabel = computed(() =>
	props.card.amountText ? props.card.amountText : props.card.amount === null ? "" : rp(props.card.amount),
)
</script>

<style scoped>
.appr-clamp {
	display: -webkit-box;
	-webkit-box-orient: vertical;
	-webkit-line-clamp: 2;
	line-clamp: 2;
	overflow: hidden;
}
</style>
