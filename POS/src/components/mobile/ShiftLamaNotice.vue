<template>
	<section
		class="flex flex-wrap items-center gap-3 rounded-xl border border-[#F0C9BF] bg-[#FBEDEA] p-4 text-[#36414C]"
		data-test="shift-lama"
	>
		<p class="min-w-0 flex-1 basis-48 text-sm">
			<strong class="block font-semibold">{{ __("Shift kasir Anda masih terbuka") }}</strong>
			{{ __("{0} · {1}. Tutup shift ini; pembayaran sekarang diterima kasir.", [shift.pos_profile, shift.name]) }}
		</p>
		<button
			type="button"
			class="min-h-[44px] rounded-lg bg-[#B83A23] px-4 text-sm font-semibold text-white"
			data-action="tutup-shift-lama"
			@click="emit('tutup')"
		>
			{{ __("Tutup shift") }}
		</button>
	</section>
</template>

<script setup>
// Kepala Toko / Wakil who still holds a cashier shift opened before they could only make orders.
defineProps({ shift: { type: Object, required: true } })
const emit = defineEmits(["tutup"])
</script>
