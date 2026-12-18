<template>
	<BottomSheet :model-value="modelValue" test-prefix="stok-brand" role="dialog" @update:model-value="tutup">
		<div class="flex flex-col gap-3" data-test="stok-brand-sheet-body">
			<h2 class="text-[17px] font-semibold text-[#36414C]">{{ __("Pilih brand") }}</h2>
			<label class="flex h-11 items-center gap-2 rounded-[10px] border border-gray-300 px-3">
				<MobileIcon name="search" class="h-[18px] w-[18px] text-[#6B7682]" />
				<input
					v-model="cari"
					type="search"
					class="min-w-0 flex-1 border-0 bg-transparent p-0 text-[15px] text-[#36414C] shadow-none outline-none focus:border-0 focus:shadow-none focus:outline-none focus:ring-0"
					:placeholder="__('Cari brand')"
					data-test="brand-cari"
				/>
			</label>
			<div v-if="loading" class="flex flex-col gap-2" data-test="brand-loading">
				<SkeletonBlock v-for="n in 5" :key="n" height="48px" radius="12px" />
			</div>
			<p v-else-if="error" class="rounded-xl bg-[#FDECEA] p-3 text-sm text-[#8A2A1B]" data-test="brand-error">
				{{ error }}
			</p>
			<div v-else class="max-h-[50dvh] divide-y divide-gray-100 overflow-y-auto rounded-xl border border-gray-200">
				<label
					v-for="b in tampil"
					:key="b.value ?? 'semua'"
					class="flex min-h-[52px] cursor-pointer items-center gap-3 px-3.5"
					:data-test="`brand-${b.value ?? 'semua'}`"
				>
					<input
						v-model="draft"
						type="radio"
						name="stok-brand"
						:value="b.value"
						class="h-5 w-5 border-gray-400 text-[#DC4C31] accent-[#DC4C31] focus:ring-[#DC4C31]"
					/>
					<span class="flex-1 text-sm">{{ b.label }}</span>
					<span class="text-xs text-[#5F6B78]">{{ b.jumlah }}</span>
				</label>
				<p v-if="!tampil.length" class="p-4 text-center text-sm text-[#5F6B78]">
					{{ __("Brand tidak ditemukan.") }}
				</p>
			</div>
			<p class="text-xs leading-[17px] text-[#5F6B78]">
				{{ hanya ? __("Angka di kanan = jumlah barang yang ada stok di gudang terpilih.") : __("Angka di kanan = jumlah barang di gudang terpilih.") }}
			</p>
			<button
				type="button"
				class="h-12 rounded-xl bg-[#DC4C31] text-[15px] font-semibold text-white"
				data-test="brand-terapkan"
				@click="terapkan"
			>
				{{ __("Terapkan") }}
			</button>
		</div>
	</BottomSheet>
</template>

<script setup>
import BottomSheet from "@/components/mobile/BottomSheet.vue"
import MobileIcon from "@/components/mobile/MobileIcon.vue"
import SkeletonBlock from "@/components/mobile/SkeletonBlock.vue"
import { TANPA_BRAND } from "@/components/mobile/stok/stokHelpers"
import { computed, ref, watch } from "vue"

const props = defineProps({
	modelValue: Boolean,
	// { brands: [{brand, jumlah}], tanpa_brand, total } or null while loading
	data: { type: Object, default: null },
	loading: Boolean,
	error: { type: String, default: "" },
	selected: { type: String, default: null },
	hanya: { type: Boolean, default: true },
})
const emit = defineEmits(["update:modelValue", "apply"])

const draft = ref(props.selected)
const cari = ref("")
watch(
	() => props.modelValue,
	(open) => {
		if (open) {
			draft.value = props.selected
			cari.value = ""
		}
	}
)

const semua = computed(() => {
	const d = props.data
	if (!d) return []
	const rows = [{ value: null, label: __("Semua brand"), jumlah: d.total }]
	for (const b of d.brands) rows.push({ value: b.brand, label: b.brand, jumlah: b.jumlah })
	if (d.tanpa_brand) rows.push({ value: TANPA_BRAND, label: __("Tanpa brand"), jumlah: d.tanpa_brand })
	return rows
})
const tampil = computed(() => {
	const q = cari.value.trim().toLowerCase()
	if (!q) return semua.value
	return semua.value.filter((b) => b.value !== null && b.label.toLowerCase().includes(q))
})

function tutup(value) {
	emit("update:modelValue", Boolean(value))
}
function terapkan() {
	emit("apply", draft.value)
	emit("update:modelValue", false)
}
</script>
