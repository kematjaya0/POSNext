<template>
	<form class="flex flex-col gap-4 text-[#36414C]" data-test="catat-form" @submit.prevent="simpan">
		<div class="flex items-center justify-between">
			<h2 id="catat-judul" class="text-lg font-bold">
				{{ kk.form.name ? __("Ubah pengeluaran") : __("Catat pengeluaran") }}
			</h2>
			<button
				type="button"
				class="-me-2 flex h-11 w-11 items-center justify-center rounded-full text-[#5F6B78] active:bg-gray-100"
				:aria-label="__('Tutup')"
				@click="$emit('close')"
			>
				<MobileIcon name="x" class="h-5 w-5" />
			</button>
		</div>

		<!-- Nominal: the biggest field, typed first -->
		<div>
			<label for="catat-nominal" class="text-sm font-medium">{{ __("Nominal") }}</label>
			<div
				class="mt-1.5 flex items-baseline gap-2 rounded-2xl border-2 bg-white px-4 py-3 focus-within:border-[#DC4C31]"
				:class="kk.batasTerlampaui ? 'border-[#C53030]' : 'border-[#ECEEF1]'"
			>
				<span class="text-lg font-semibold text-[#5F6B78]">Rp</span>
				<input
					id="catat-nominal"
					:value="kk.totalShown"
					type="text"
					inputmode="numeric"
					autocomplete="off"
					placeholder="0"
					class="kk-input-bare min-w-0 flex-1 bg-transparent text-[28px] font-bold tabular-nums outline-none placeholder:text-gray-300"
					data-test="catat-nominal"
					@input="kk.onTotalInput"
				/>
			</div>
			<p v-if="kk.batasTerlampaui" class="mt-1.5 text-sm text-[#C53030]" role="alert" data-test="catat-batas">
				{{ kk.batasTerlampaui }}
			</p>
			<p v-else-if="batasJenis" class="mt-1.5 text-xs text-[#5F6B78]">
				{{ __("Maksimal Rp {0} per transaksi untuk {1}.", [formatNumber(batasJenis), kk.form.jenis]) }}
			</p>
		</div>

		<!-- Jenis as chips: every option visible, one tap -->
		<fieldset>
			<legend class="text-sm font-medium">{{ __("Jenis pengeluaran") }}</legend>
			<div class="mt-1.5 flex flex-wrap gap-2" data-test="catat-jenis">
				<button
					v-for="j in kk.context.jenis"
					:key="j.name"
					type="button"
					class="min-h-[44px] rounded-full border px-4 text-sm transition-colors"
					:class="
						kk.form.jenis === j.name
							? 'border-[#DC4C31] bg-[#FBEDEA] font-semibold text-[#B83A23]'
							: 'border-[#ECEEF1] bg-white text-[#36414C] active:bg-gray-50'
					"
					:aria-pressed="kk.form.jenis === j.name"
					:data-jenis="j.name"
					@click="kk.form.jenis = j.name"
				>
					{{ j.name }}
				</button>
			</div>
			<p v-if="!kk.context.jenis.length" class="mt-1.5 text-sm text-[#5F6B78]">
				{{ __("Belum ada jenis pengeluaran. Minta accounting mengisinya di Pengaturan Pengeluaran Kas.") }}
			</p>
		</fieldset>

		<fieldset>
			<legend class="text-sm font-medium">{{ __("Cara bayar") }}</legend>
			<div class="mt-1.5 flex rounded-xl bg-gray-100 p-1" role="radiogroup" data-test="catat-cara">
				<button
					v-for="cara in ['Tunai', 'Non-Tunai']"
					:key="cara"
					type="button"
					role="radio"
					:aria-checked="kk.form.cara_bayar === cara"
					class="min-h-[40px] flex-1 rounded-lg text-sm font-semibold"
					:class="kk.form.cara_bayar === cara ? 'bg-white text-[#36414C] shadow-sm' : 'text-[#5F6B78]'"
					@click="kk.form.cara_bayar = cara"
				>
					{{ cara }}
				</button>
			</div>
		</fieldset>

		<div>
			<label for="catat-penerima" class="text-sm font-medium">{{ __("Penerima") }}</label>
			<input
				id="catat-penerima"
				v-model="kk.form.penerima"
				type="text"
				autocomplete="off"
				:placeholder="__('Kepada siapa uang diberikan')"
				class="kk-input mt-1.5 h-12 w-full rounded-xl border border-[#ECEEF1] bg-white px-3 text-base outline-none focus:border-[#DC4C31]"
			/>
		</div>

		<div>
			<label for="catat-keterangan" class="text-sm font-medium">{{ __("Keterangan") }}</label>
			<textarea
				id="catat-keterangan"
				v-model="kk.form.keterangan"
				rows="2"
				:placeholder="__('Kegiatan apa dan untuk siapa')"
				class="kk-input mt-1.5 w-full rounded-xl border border-[#ECEEF1] bg-white px-3 py-2.5 text-base outline-none focus:border-[#DC4C31]"
			></textarea>
		</div>

		<div>
			<span class="text-sm font-medium">{{ __("Foto bukti") }}</span>
			<label
				class="relative mt-1.5 flex cursor-pointer overflow-hidden rounded-2xl border-2 border-dashed active:bg-gray-50"
				:class="kk.form.bukti ? 'border-transparent' : 'border-[#D5D9DF] bg-white'"
				data-test="catat-foto"
			>
				<input
					:ref="(el) => (kk.fileInput = el)"
					type="file"
					accept="image/*"
					class="sr-only"
					@change="kk.onFileChosen"
				/>
				<template v-if="kk.form.bukti">
					<img :src="kk.form.bukti" :alt="__('Foto bukti')" class="h-44 w-full object-cover" />
					<span
						class="absolute bottom-2 end-2 flex min-h-[36px] items-center gap-1.5 rounded-full bg-black/60 px-3 text-xs font-semibold text-white"
					>
						<MobileIcon name="camera" class="h-4 w-4" />{{ __("Ganti foto") }}
					</span>
				</template>
				<span v-else class="flex h-28 w-full flex-col items-center justify-center gap-1 text-[#5F6B78]">
					<MobileSpinner v-if="kk.uploading" class="h-6 w-6 text-[#DC4C31]" />
					<span v-else class="flex h-10 w-10 items-center justify-center rounded-full bg-[#FBEDEA] text-[#B83A23]">
						<MobileIcon name="camera" class="h-5 w-5" />
					</span>
					<span class="text-sm font-semibold text-[#36414C]">
						{{ kk.uploading ? __("Mengunggah foto…") : __("Foto nota atau bukti bayar") }}
					</span>
					<span v-if="!kk.uploading" class="text-xs">{{ __("Dari kamera atau galeri") }}</span>
				</span>
			</label>
		</div>

		<p
			v-if="kk.error"
			class="whitespace-pre-wrap rounded-xl bg-[#FBE4E0] px-3 py-2.5 text-sm text-[#8F2C1A]"
			role="alert"
			data-test="catat-error"
		>
			{{ kk.error }}
		</p>

		<div class="sticky bottom-0 -mx-4 border-t border-[#ECEEF1] bg-white px-4 pt-3">
			<p v-if="kk.belumLengkap.length" class="mb-2 text-xs text-[#5F6B78]" data-test="catat-kurang">
				{{ __("Belum diisi: {0}.", [kk.belumLengkap.join(", ")]) }}
			</p>
			<button
				type="submit"
				class="flex min-h-[52px] w-full items-center justify-center gap-2 rounded-xl bg-[#DC4C31] text-base font-semibold text-white active:bg-[#B83A23] disabled:opacity-40"
				:disabled="!kk.canSave || kk.saving"
				data-test="catat-simpan"
			>
				<MobileSpinner v-if="kk.saving" class="h-5 w-5" />
				{{ kk.form.name ? __("Simpan perubahan") : __("Simpan pengeluaran") }}
			</button>
		</div>
	</form>
</template>

<script setup>
import MobileIcon from "@/components/mobile/MobileIcon.vue"
import MobileSpinner from "@/components/mobile/MobileSpinner.vue"
import { haptic } from "@/composables/useHaptics"
import { formatNumber } from "@/composables/useKasKecil"
import { useToast } from "@/composables/useToast"
import { computed } from "vue"

// kk: reactive(useKasKecil()) owned by KasKecilPage.
const props = defineProps({ kk: { type: Object, required: true } })
const emit = defineEmits(["close"])
const { showSuccess } = useToast()

const batasJenis = computed(() => {
	const row = (props.kk.context.jenis || []).find(
		(j) => j.name === props.kk.form.jenis,
	)
	return row ? Number(row.batas || 0) : 0
})

async function simpan() {
	if (!props.kk.canSave) return
	const total = props.kk.form.total
	const ubah = !!props.kk.form.name
	if (await props.kk.simpan()) {
		haptic(15)
		showSuccess(
			ubah
				? __("Perubahan pengeluaran disimpan")
				: __("Pengeluaran Rp {0} dicatat", [formatNumber(total)]),
		)
		emit("close")
	}
}
</script>
