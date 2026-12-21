<template>
	<section
		class="grid grid-cols-1 gap-6 rounded-2xl border border-[#E6E8EB] bg-white p-5 md:grid-cols-2 md:p-7"
		data-test="step-hitung"
	>
		<div class="flex flex-col gap-2.5">
			<div
				v-if="ditolak && ditolak.alasan"
				role="alert"
				class="flex flex-col gap-1 rounded-xl border border-[#F4C7BC] bg-[#FDF1EE] px-4 py-3 text-[#B42318]"
				data-test="hitung-ulang-alasan"
			>
				<p class="m-0 text-sm font-bold">{{ __("{0} minta hitung ulang", [ditolak.nama || __("Kepala Toko")]) }}</p>
				<p class="m-0 text-[15px] text-[#36414C]">{{ ditolak.alasan }}</p>
			</div>
			<h2 class="m-0 text-2xl font-extrabold text-[#1F2933]">{{ __("Hitung uang di laci") }}</h2>
			<p class="m-0 text-[15px] text-[#5F6B76]">
				{{ __("Hitung semua uang tunai di laci, termasuk modal awal. Angka seharusnya baru tampil di langkah berikutnya.") }}
			</p>
			<label for="tutup-tunai" class="mt-2 font-semibold">{{ __("Total uang tunai di laci") }}</label>
			<div class="flex h-16 items-center rounded-xl border-2 border-[#DC4C31] px-4">
				<span class="text-[22px] font-semibold text-[#5F6B76]">Rp</span>
				<input
					id="tutup-tunai"
					:value="modelValue"
					type="text"
					inputmode="numeric"
					autocomplete="off"
					placeholder="0"
					data-test="total-tunai"
					class="min-w-0 flex-1 border-0 bg-transparent text-end text-[30px] font-extrabold text-[#1F2933] outline-none focus:ring-0"
					@input="onInput"
				/>
			</div>
			<p class="m-0 text-[13px] text-[#5F6B76]">
				{{ __("Satu angka untuk satu laci. Sistem membaginya otomatis; bila ada selisih, dicatat di Tunai {0}.", [urutan]) }}
			</p>
		</div>
		<div class="flex flex-col gap-2 self-start rounded-xl bg-[#F4F5F7] px-[18px] py-4 text-sm">
			<p class="m-0 font-semibold">{{ __("Tidak perlu dihitung") }}</p>
			<p class="m-0 text-[#5F6B76]">{{ __("Transfer dan QRIS diambil dari yang sudah disetujui treasury.") }}</p>
			<p v-if="held.count > 0" class="m-0 text-[#5F6B76]" data-test="hitung-held">
				{{ __("Uang nota yang masih menunggu persetujuan harga ({0} nota, {1}) pisahkan dulu dari laci.", [held.count, rupiahRapat(held.total)]) }}
			</p>
		</div>
	</section>
</template>

<script setup>
import { bacaRupiah, rupiahRapat, tulisRupiah } from "@/utils/tutupShift";

defineProps({
	modelValue: { type: String, default: "" },
	held: { type: Object, default: () => ({ count: 0, total: 0 }) },
	urutan: { type: String, default: "" },
	ditolak: { type: Object, default: null },
});
const emit = defineEmits(["update:modelValue"]);

function onInput(event) {
	const nilai = bacaRupiah(event.target.value);
	const teks = tulisRupiah(nilai);
	event.target.value = teks;
	emit("update:modelValue", teks);
}
</script>
