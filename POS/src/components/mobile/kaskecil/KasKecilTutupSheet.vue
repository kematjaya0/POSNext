<template>
	<form class="flex flex-col gap-4 text-[#36414C]" data-test="tutup-form" @submit.prevent="tutup">
		<div class="flex items-center justify-between">
			<h2 id="tutup-judul" class="text-lg font-bold">{{ __("Tutup kas") }}</h2>
			<button
				type="button"
				class="-me-2 flex h-11 w-11 items-center justify-center rounded-full text-[#5F6B78] active:bg-gray-100"
				:aria-label="__('Tutup')"
				@click="$emit('close')"
			>
				<MobileIcon name="x" class="h-5 w-5" />
			</button>
		</div>

		<p class="text-sm text-[#5F6B78]">
			{{ __("Hitung semua dana kas kecil: uang tunai di tangan ditambah saldo rekening atau e-wallet kas kecil.") }}
		</p>

		<div class="flex items-center justify-between rounded-2xl bg-[#F5F6F8] px-4 py-3">
			<span class="text-sm text-[#5F6B78]">{{ __("Saldo seharusnya") }}</span>
			<span class="text-base font-bold tabular-nums" data-test="tutup-seharusnya">
				Rp {{ formatNumber(kk.saldo.seharusnya) }}
			</span>
		</div>

		<div>
			<label for="tutup-nominal" class="text-sm font-medium">{{ __("Dana yang Anda hitung") }}</label>
			<div
				class="mt-1.5 flex items-baseline gap-2 rounded-2xl border-2 border-[#ECEEF1] bg-white px-4 py-3 focus-within:border-[#DC4C31]"
			>
				<span class="text-lg font-semibold text-[#5F6B78]">Rp</span>
				<input
					id="tutup-nominal"
					:value="kk.tutupNominal"
					type="text"
					inputmode="numeric"
					autocomplete="off"
					placeholder="0"
					class="kk-input-bare min-w-0 flex-1 bg-transparent text-[28px] font-bold tabular-nums outline-none placeholder:text-gray-300"
					data-test="tutup-nominal"
					@input="onInput"
				/>
			</div>
		</div>

		<!-- Difference, live -->
		<div
			v-if="kk.selisihTampil !== null"
			class="rounded-2xl px-4 py-3"
			:class="hasil.kelas"
			role="status"
			data-test="tutup-selisih"
		>
			<div class="flex items-center justify-between gap-2">
				<span class="text-sm font-semibold">{{ hasil.judul }}</span>
				<span v-if="kk.selisihTampil !== 0" class="text-base font-bold tabular-nums">
					Rp {{ formatNumber(Math.abs(kk.selisihTampil)) }}
				</span>
			</div>
			<p class="mt-1 text-xs">{{ hasil.teks }}</p>
		</div>

		<p class="flex gap-2 text-xs text-[#5F6B78]">
			<MobileIcon name="lock" class="mt-px h-4 w-4 shrink-0" />
			<span>
				{{ __("Pengeluaran periode ini dikirim ke accounting untuk diperiksa dan tidak bisa ditambah lagi. Periode baru langsung dimulai dengan saldo sebesar dana yang Anda hitung.") }}
			</span>
		</p>

		<p
			v-if="kk.error"
			class="whitespace-pre-wrap rounded-xl bg-[#FBE4E0] px-3 py-2.5 text-sm text-[#8F2C1A]"
			role="alert"
			data-test="tutup-error"
		>
			{{ kk.error }}
		</p>

		<button
			type="submit"
			class="flex min-h-[52px] w-full items-center justify-center gap-2 rounded-xl bg-[#DC4C31] text-base font-semibold text-white active:bg-[#B83A23] disabled:opacity-40"
			:disabled="kk.tutupDigits == null || kk.saving"
			data-test="tutup-kirim"
		>
			<MobileSpinner v-if="kk.saving" class="h-5 w-5" />
			{{ __("Tutup kas & kirim ke accounting") }}
		</button>
	</form>
</template>

<script setup>
import MobileIcon from "@/components/mobile/MobileIcon.vue"
import MobileSpinner from "@/components/mobile/MobileSpinner.vue"
import { haptic } from "@/composables/useHaptics"
import { formatNumber, onMoneyInput } from "@/composables/useKasKecil"
import { useToast } from "@/composables/useToast"
import { computed } from "vue"

// kk: reactive(useKasKecil()) owned by KasKecilPage.
const props = defineProps({ kk: { type: Object, required: true } })
const emit = defineEmits(["close"])
const { showSuccess } = useToast()

const hasil = computed(() => {
	const s = props.kk.selisihTampil
	if (s === 0)
		return {
			kelas: "bg-[#E3F4E8] text-[#1F6B3A]",
			judul: __("Pas, tidak ada selisih"),
			teks: __("Dana yang dihitung sama dengan catatan."),
		}
	if (s < 0)
		return {
			kelas: "bg-[#FBE4E0] text-[#8F2C1A]",
			judul: __("Kurang"),
			teks: __(
				"Accounting memutuskan apakah kekurangan ini ditagih ke kepala toko atau dibebankan ke toko. Periksa lagi nota yang belum dicatat.",
			),
		}
	return {
		kelas: "bg-[#FFF4DB] text-[#7A5200]",
		judul: __("Lebih"),
		teks: __("Kelebihan dicatat sebagai pendapatan selisih kas."),
	}
})

function onInput(event) {
	const n = onMoneyInput(event)
	props.kk.tutupNominal = n == null ? "" : event.target.value
}

async function tutup() {
	if (props.kk.tutupDigits == null) return
	if (await props.kk.tutupPeriode()) {
		haptic(15)
		showSuccess(__("Kas ditutup dan dikirim ke accounting"))
		emit("close")
	}
}
</script>
