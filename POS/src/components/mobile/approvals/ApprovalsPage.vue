<template>
	<div class="appr-page flex min-h-full flex-col" data-test="appr-page">
		<div class="appr-bar sticky top-0 z-10 flex items-center gap-1 bg-[#F5F6F8] py-2 ps-4 pe-1">
			<div
				v-if="visibleJenis.length"
				ref="chipsEl"
				class="appr-chips flex min-w-0 flex-1 gap-2 overflow-x-auto py-1"
				role="tablist"
				:aria-label="__('Jenis persetujuan')"
				data-test="appr-chips"
			>
				<button
					v-for="row in visibleJenis"
					:key="row.key"
					type="button"
					role="tab"
					:aria-selected="active === row.key"
					:data-key="row.key"
					:data-test="`jenis-${row.key}`"
					class="flex h-11 flex-shrink-0 items-center gap-2 whitespace-nowrap rounded-full border px-4 text-sm font-semibold"
					:class="
						active === row.key
							? 'border-[#DC4C31] bg-[#DC4C31] text-white'
							: 'border-gray-200 bg-white text-[#36414C]'
					"
					@click="emit('update:active', row.key)"
				>
					{{ row.label }}
					<span
						class="flex h-5 min-w-[20px] items-center justify-center rounded-full bg-[#C53030] px-1.5 text-xs font-bold leading-none text-white"
						data-test="chip-badge"
					>
						{{ row.jumlah }}
					</span>
				</button>
			</div>
			<div v-else class="flex-1" />
			<button
				type="button"
				class="flex h-11 w-11 flex-shrink-0 items-center justify-center rounded-full text-[#36414C] disabled:opacity-50"
				:aria-label="__('Segarkan')"
				:disabled="loading"
				data-test="appr-refresh"
				@click="emit('refresh')"
			>
				<MobileIcon name="refresh" class="h-5 w-5" :class="loading ? 'appr-spin' : ''" />
			</button>
		</div>

		<p
			v-if="error"
			class="mx-4 mb-2 whitespace-pre-line break-words rounded-xl bg-red-50 px-3 py-2 text-sm text-red-700"
			role="alert"
			data-test="kotak-error"
		>
			{{ error }}
		</p>

		<div v-if="loading && !shown.length" class="flex flex-col gap-3 px-4 pb-4" data-test="setujui-skeleton" aria-hidden="true">
			<div v-for="n in 3" :key="n" class="rounded-2xl border border-gray-200 bg-white px-4 py-3">
				<div class="flex justify-between">
					<SkeletonBlock height="12px" width="35%" />
					<SkeletonBlock height="12px" width="15%" />
				</div>
				<div class="mt-3 flex justify-between gap-6">
					<SkeletonBlock height="18px" width="50%" />
					<SkeletonBlock height="22px" width="28%" />
				</div>
				<SkeletonBlock class="mt-2" height="12px" width="70%" />
			</div>
		</div>

		<div
			v-else-if="!shown.length"
			class="flex flex-1 flex-col items-center justify-center gap-3 px-8 py-16 text-center"
			data-test="appr-empty"
		>
			<span class="flex h-16 w-16 items-center justify-center rounded-full bg-[#E8F1EC] text-[#2F6B4F]">
				<MobileIcon name="check-circle" class="h-8 w-8" />
			</span>
			<p class="text-base font-semibold text-[#36414C]">{{ __("Tidak ada yang menunggu") }}</p>
			<p class="text-sm text-[#5F6B78]">{{ emptyHint }}</p>
		</div>

		<TransitionGroup v-else name="appr" tag="ul" class="flex flex-col gap-3 px-4 pb-4" data-test="appr-list">
			<li v-for="card in shown" :key="card.id">
				<ApprovalCard :card="card" :now="now" @open="openCard" />
			</li>
		</TransitionGroup>

		<ApprovalDetailSheet
			v-model="detailOpen"
			:card="selected"
			@done="onDone"
		/>
	</div>
</template>

<script setup>
import MobileIcon from "@/components/mobile/MobileIcon.vue"
import SkeletonBlock from "@/components/mobile/SkeletonBlock.vue"
import { computed, nextTick, ref, watch } from "vue"
import ApprovalCard from "./ApprovalCard.vue"
import ApprovalDetailSheet from "./ApprovalDetailSheet.vue"
import { buildCard } from "./approvalCardModel"

// Phone presentation of the Kepala Toko approvals: scrollable jenis chips, one card per row,
// detail bottom sheet with the decision. Data loading stays in PersetujuanDialog.
const props = defineProps({
	jenisList: { type: Array, default: () => [] },
	active: { type: String, default: "" },
	items: { type: Array, default: () => [] },
	loading: Boolean,
	error: { type: String, default: "" },
})
const emit = defineEmits(["update:active", "refresh", "done"])

const chipsEl = ref(null)
const detailOpen = ref(false)
const selectedId = ref("")
const gone = ref(new Set())
const now = ref(new Date())

// Jenis tanpa antrean tidak ditampilkan; urutan tetap dari server.
const visibleJenis = computed(() => props.jenisList.filter((row) => row.jumlah))
const cards = computed(() => props.items.map((row) => buildCard(props.active, row)))
const shown = computed(() => cards.value.filter((card) => !gone.value.has(card.id)))
// Keep the open sheet's card even after its row left the list (the decision just succeeded).
const selected = computed(() => cards.value.find((card) => card.id === selectedId.value) || lastSelected.value)
const lastSelected = ref(null)

const emptyHint = computed(() => {
	const row = props.jenisList.find((j) => j.key === props.active)
	return row
		? __("Permohonan {0} yang baru akan muncul di sini.", [row.label.toLowerCase()])
		: __("Permohonan baru akan muncul di sini.")
})

watch(
	() => props.items,
	() => {
		gone.value = new Set()
		now.value = new Date()
	},
)
watch(
	() => props.active,
	async () => {
		detailOpen.value = false
		await nextTick()
		chipsEl.value?.querySelector(`[data-key="${props.active}"]`)?.scrollIntoView?.({
			inline: "center",
			block: "nearest",
		})
	},
)

function openCard(card) {
	selectedId.value = card.id
	lastSelected.value = card
	detailOpen.value = true
}

function onDone(payload) {
	gone.value = new Set([...gone.value, payload.id])
	emit("done", payload)
}
</script>

<style scoped>
.appr-chips {
	scrollbar-width: none;
	scroll-snap-type: x proximity;
}
.appr-chips::-webkit-scrollbar {
	display: none;
}
.appr-chips > button {
	scroll-snap-align: center;
}
</style>
