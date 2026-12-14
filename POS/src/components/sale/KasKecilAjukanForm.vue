<template>
	<form class="space-y-3" data-test="ajukan-form" @submit.prevent="kirim">
		<div class="text-sm font-semibold">{{ __("Ajukan Dana ke Accounting") }}</div>
		<div class="text-xs text-gray-500" data-test="ajukan-jatah">
			<template v-if="sisaJatah > 0">
				{{ __("Paling banyak bisa diminta Rp {0} (plafon Rp {1} dikurangi saldo dan kiriman yang menunggu).", [format(sisaJatah), format(plafon)]) }}
			</template>
			<template v-else>
				{{ __("Saldo kas kecil sudah mencapai plafon Rp {0}, jadi belum bisa meminta dana lagi.", [format(plafon)]) }}
			</template>
		</div>

		<div>
			<label class="block text-xs font-medium text-gray-500" for="ajukan-jumlah">{{ __("Jumlah dana") }}</label>
			<input
				id="ajukan-jumlah"
				:value="jumlahShown"
				type="text"
				inputmode="numeric"
				:placeholder="__('Rp 0')"
				class="mt-1 w-full rounded-md border border-gray-300 px-3 py-2 text-right text-base"
				data-test="ajukan-jumlah"
				@input="onInput"
			/>
			<button
				v-if="sisaJatah > 0"
				type="button"
				class="mt-1 text-xs text-blue-600 underline"
				data-test="ajukan-semua"
				@click="jumlah = sisaJatah"
			>
				{{ __("Isi sebesar sisa jatah") }}
			</button>
			<div v-if="melebihi" class="mt-1 text-xs text-red-600" data-test="ajukan-melebihi">
				{{ __("Jumlah ini melebihi sisa jatah Rp {0}. Kurangi jumlahnya.", [format(sisaJatah)]) }}
			</div>
		</div>

		<div>
			<label class="block text-xs font-medium text-gray-500" for="ajukan-alasan">{{ __("Alasan") }}</label>
			<textarea
				id="ajukan-alasan"
				v-model="alasan"
				rows="2"
				:placeholder="__('Mis. saldo awal toko, atau kas kecil hampir habis')"
				class="mt-1 w-full rounded-md border border-gray-300 px-3 py-2 text-sm"
				data-test="ajukan-alasan"
			></textarea>
		</div>

		<div v-if="error" class="whitespace-pre-wrap text-xs text-red-600" data-test="ajukan-error">{{ error }}</div>

		<div class="flex gap-2">
			<button
				type="button"
				class="min-h-[44px] flex-1 rounded-md border border-gray-300 px-3 text-sm font-medium"
				data-test="ajukan-batal"
				@click="$emit('cancel')"
			>
				{{ __("Batal") }}
			</button>
			<Button
				class="flex-1"
				variant="solid"
				:label="__('Kirim Pengajuan')"
				:disabled="!bisaKirim || busy"
				:loading="busy"
				data-test="ajukan-kirim"
				@click="kirim"
			/>
		</div>
	</form>
</template>

<script setup>
import { Button } from "frappe-ui"
import { computed, ref } from "vue"

const props = defineProps({
	plafon: { type: Number, default: 0 },
	sisaJatah: { type: Number, default: 0 },
	busy: { type: Boolean, default: false },
	error: { type: String, default: "" },
})
const emit = defineEmits(["submit", "cancel"])

const nf = new Intl.NumberFormat("id-ID")
const MAX_DIGITS = 15
const jumlah = ref(null)
const alasan = ref("")

function format(value) {
	return nf.format(Number(value) || 0)
}

const jumlahShown = computed(() => (jumlah.value == null ? "" : nf.format(jumlah.value)))
const melebihi = computed(() => Number(jumlah.value) > props.sisaJatah)
const bisaKirim = computed(
	() => Number(jumlah.value) > 0 && !melebihi.value && alasan.value.trim().length > 0,
)

function onInput(event) {
	const input = event.target
	const before = input.value.slice(0, input.selectionStart).replace(/\D/g, "").length
	const digits = input.value.replace(/\D/g, "").slice(0, MAX_DIGITS)
	const text = digits ? nf.format(Number(digits)) : ""
	input.value = text
	let at = 0
	let seen = 0
	while (seen < before && at < text.length) {
		if (text[at] >= "0" && text[at] <= "9") seen += 1
		at += 1
	}
	input.setSelectionRange(at, at)
	jumlah.value = digits ? Number(digits) : null
}

function kirim() {
	if (!bisaKirim.value || props.busy) return
	emit("submit", { jumlah: Number(jumlah.value), alasan: alasan.value.trim() })
}
</script>
