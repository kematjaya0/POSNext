<template>
	<BottomSheet :model-value="modelValue" test-prefix="stok-gudang" role="dialog" @update:model-value="tutup">
		<div class="flex flex-col gap-3" data-test="stok-gudang-sheet-body">
			<div class="flex items-center justify-between">
				<h2 class="text-[17px] font-semibold text-[#36414C]">{{ __("Pilih gudang") }}</h2>
				<button
					type="button"
					class="min-h-[44px] px-1 text-sm font-semibold text-[#B53D26]"
					data-test="gudang-pilih-semua"
					@click="toggleSemua"
				>
					{{ semuaDipilih ? __("Kosongkan") : __("Pilih semua") }}
				</button>
			</div>
			<p class="-mt-1.5 text-xs leading-[17px] text-[#5F6B78]">
				{{ __("Hanya gudang cabang Anda dan gudang di teritori yang sama. Gudang Transit tidak ditampilkan.") }}
			</p>
			<template v-for="blok in blok" :key="blok.group">
				<div v-if="blok.items.length" class="flex flex-col gap-2">
					<div class="text-xs font-semibold uppercase tracking-wide text-[#5F6B78]">{{ blok.title }}</div>
					<div class="divide-y divide-gray-100 overflow-hidden rounded-xl border border-gray-200">
						<label
							v-for="w in blok.items"
							:key="w.name"
							class="flex min-h-[52px] cursor-pointer items-center gap-3 px-3.5"
							:data-test="`gudang-${w.name}`"
						>
							<input
								v-model="draft"
								type="checkbox"
								:value="w.name"
								class="h-5 w-5 border-gray-400 text-[#DC4C31] accent-[#DC4C31] focus:ring-[#DC4C31]"
							/>
							<span class="flex-1 text-sm">{{ w.label }}</span>
							<span
								v-if="w.company"
								class="rounded bg-[#EEF2F7] px-1.5 py-0.5 text-[11px] font-bold text-[#36414C]"
							>
								{{ w.company }}
							</span>
						</label>
					</div>
				</div>
			</template>
			<p v-if="!draft.length" class="text-xs text-[#B83A23]" data-test="gudang-kosong">
				{{ __("Pilih paling sedikit satu gudang.") }}
			</p>
			<div class="mt-1 flex gap-2.5">
				<button
					type="button"
					class="h-12 flex-1 rounded-xl border border-gray-300 text-[15px] font-semibold text-[#36414C]"
					data-test="gudang-batal"
					@click="tutup(false)"
				>
					{{ __("Batal") }}
				</button>
				<button
					type="button"
					class="h-12 flex-[2] rounded-xl bg-[#DC4C31] text-[15px] font-semibold text-white disabled:opacity-40"
					:disabled="!draft.length"
					data-test="gudang-terapkan"
					@click="terapkan"
				>
					{{ __("Terapkan ({0} gudang)", [draft.length]) }}
				</button>
			</div>
		</div>
	</BottomSheet>
</template>

<script setup>
import BottomSheet from "@/components/mobile/BottomSheet.vue"
import { computed, ref, watch } from "vue"

const props = defineProps({
	modelValue: Boolean,
	warehouses: { type: Array, default: () => [] },
	selected: { type: Array, default: () => [] },
})
const emit = defineEmits(["update:modelValue", "apply"])

const draft = ref([...props.selected])
watch(
	() => props.modelValue,
	(open) => {
		if (open) draft.value = [...props.selected]
	}
)

const blok = computed(() => [
	{
		group: "branch",
		title: __("Cabang ini"),
		items: props.warehouses.filter((w) => w.group === "branch"),
	},
	{
		group: "outside",
		title: __("Cabang lain, teritori sama"),
		items: props.warehouses.filter((w) => w.group === "outside"),
	},
])
const semuaDipilih = computed(
	() => props.warehouses.length > 0 && draft.value.length === props.warehouses.length
)

function toggleSemua() {
	draft.value = semuaDipilih.value ? [] : props.warehouses.map((w) => w.name)
}
function tutup(value) {
	emit("update:modelValue", Boolean(value))
}
function terapkan() {
	emit("apply", [...draft.value])
	emit("update:modelValue", false)
}
</script>
