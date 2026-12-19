<template>
	<div class="flex flex-col gap-5" data-test="step-ringkasan">
		<TutupBlokir :menunggu="menunggu" @buka="emit('buka-menunggu')" />

		<section :aria-label="__('Ringkasan shift')" class="grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-5">
			<div class="col-span-2 rounded-2xl bg-[#DC4C31] md:col-span-1 px-4 py-4 text-white">
				<p class="m-0 text-[13px] opacity-90">{{ __("Penjualan bersih shift ini") }}</p>
				<p class="m-0 mt-1.5 text-xl font-extrabold tabular-nums">{{ formatRupiah(data.grand_total) }}</p>
				<p class="m-0 mt-1 text-[13px] opacity-90">
					{{ __("{0} perusahaan · {1} nota", [data.companies.length, data.sales_count || 0]) }}
				</p>
			</div>
			<div class="rounded-2xl border border-[#E6E8EB] bg-white px-4 py-4">
				<p class="m-0 text-[13px] text-[#5F6B76]">{{ __("Penjualan kotor") }}</p>
				<p class="m-0 mt-1.5 text-xl font-bold tabular-nums">{{ formatRupiah(data.sales_total ?? data.grand_total) }}</p>
				<p class="m-0 mt-1 text-[13px] text-[#5F6B76]">
					{{ data.returns_count ? __("Retur {0} nota · {1}", [data.returns_count, formatRupiah(-data.returns_total)]) : __("Tidak ada retur") }}
				</p>
			</div>
			<div class="rounded-2xl border border-[#E6E8EB] bg-white px-4 py-4">
				<p class="m-0 text-[13px] text-[#5F6B76]">{{ __("Pajak terkumpul") }}</p>
				<p class="m-0 mt-1.5 text-xl font-bold tabular-nums">{{ formatRupiah(totalPajak) }}</p>
				<p class="m-0 mt-1 text-[13px] text-[#5F6B76]">{{ pajakKeterangan }}</p>
			</div>
			<div class="rounded-2xl border border-[#E6E8EB] bg-white px-4 py-4" data-test="kartu-kembalian">
				<p class="m-0 text-[13px] text-[#5F6B76]">{{ __("Kembalian ke pelanggan") }}</p>
				<p class="m-0 mt-1.5 text-xl font-bold tabular-nums">{{ formatRupiah(kembalian?.total || 0) }}</p>
				<p class="m-0 mt-1 text-[13px] text-[#5F6B76]">
					<template v-if="kembalian">{{ kembalian.perCompany.map((c) => `${labelCompany(c.company)} ${formatRupiah(c.total)}`).join(" · ") }}</template>
					<template v-else>{{ __("Tidak ada kembalian") }}</template>
				</p>
			</div>
			<div v-if="!sembunyi" class="rounded-2xl border border-[#E6E8EB] bg-white px-4 py-4" data-test="kartu-selisih">
				<p class="m-0 text-[13px] text-[#5F6B76]">{{ __("Selisih hitung") }}</p>
				<p class="m-0 mt-1.5 text-xl font-bold tabular-nums" :class="warnaSelisih(hasil.difference)">{{ tandaRupiah(hasil.difference) }}</p>
				<p class="m-0 mt-1 text-[13px]" :class="warnaSelisih(hasil.difference)">
					{{ hasil.adaSelisih ? __("Ada selisih · wajib diberi catatan") : __("Tidak ada selisih") }}
				</p>
			</div>
		</section>

		<section class="flex flex-col gap-3.5 rounded-2xl border border-[#E6E8EB] bg-white px-4 py-[18px] md:px-6">
			<div class="flex flex-wrap items-baseline justify-between gap-x-5 gap-y-2">
				<h2 class="m-0 text-xl font-bold text-[#1F2933]">{{ __("Tunai di laci") }}</h2>
				<p class="m-0 text-sm text-[#5F6B76]">{{ __("Dihitung sekali untuk satu laci, lalu dibagi sistem: {0} dipenuhi dulu, sisanya ke berikutnya", [labelCompany(data.companies[0].company)]) }}</p>
			</div>
			<div class="grid grid-cols-[repeat(auto-fit,minmax(240px,1fr))] items-stretch gap-3">
				<div class="rounded-xl bg-[#F4F5F7] px-4 py-3.5">
					<p class="m-0 text-[13px] text-[#5F6B76]">{{ __("Uang dihitung kasir (langkah 1)") }}</p>
					<p class="m-0 mt-1 text-[26px] font-extrabold tabular-nums">{{ formatRupiah(totalTunai) }}</p>
					<p v-if="!sembunyi" class="m-0 mt-1 text-[13px] text-[#5F6B76]">
						{{ __("Seharusnya {0} · kembalian {1} sudah dikurangkan", [formatRupiah(tunaiSeharusnya), formatRupiah(data.change_total || 0)]) }}
					</p>
				</div>
				<div v-for="c in hasil.perCompany" :key="c.company" class="flex flex-col gap-1.5 rounded-xl border border-[#E6E8EB] px-4 py-3.5">
					<label :for="`bagian-${c.company}`" class="text-[13px] text-[#5F6B76]">
						{{ __("Bagian {0}", [c.company]) }}
						<span v-if="!sembunyi" class="font-semibold" :class="warnaSelisih(selisihTunai(c))">· {{ labelSelisih(selisihTunai(c)) }}</span>
					</label>
					<input
						:id="`bagian-${c.company}`"
						:value="bagianText[c.company]"
						type="text"
						inputmode="numeric"
						:data-test="`bagian-${c.company}`"
						class="h-11 rounded-lg border border-[#C9CED4] px-3 text-end text-lg font-semibold text-[#1F2933] focus:border-[#DC4C31] focus:ring-0"
						@input="(e) => ubahBagian(c.company, e)"
					/>
					<p v-if="!sembunyi" class="m-0 text-[13px] text-[#5F6B76]">{{ __("Seharusnya {0}", [tulisRupiah(seharusnyaTunai(c))]) }}</p>
				</div>
			</div>
			<p v-if="!bagianCocok" role="alert" class="m-0 text-sm font-semibold text-[#B42318]" data-test="bagian-tidak-cocok">
				{{ __("Jumlah bagian {0} harus sama dengan total yang dihitung {1}.", [formatRupiah(jumlahBagian), formatRupiah(totalTunai)]) }}
			</p>
			<p v-else class="m-0 text-[13px] text-[#5F6B76]">
				{{ __("Pembagian bisa diubah bila selisih sebenarnya ada di perusahaan lain. Jumlah semua bagian harus tetap {0}. Transfer dan QRIS tidak dihitung kasir: angkanya dari yang sudah disetujui treasury.", [formatRupiah(totalTunai)]) }}
			</p>
		</section>

		<section :aria-label="__('Per perusahaan')" class="grid grid-cols-[repeat(auto-fit,minmax(300px,1fr))] gap-3">
			<button
				v-for="(c, i) in hasil.perCompany"
				:key="c.company"
				type="button"
				class="flex flex-col gap-1.5 rounded-2xl border border-[#E6E8EB] bg-white px-5 py-[18px] text-start"
				@click="emit('pilih-rekap', i)"
			>
				<span class="flex items-center justify-between gap-2">
					<span class="text-lg font-bold text-[#1F2933]">{{ c.company }}</span>
					<span class="text-sm font-semibold text-[#B83A23]">{{ __("Lihat rekap") }}</span>
				</span>
				<span class="text-sm text-[#5F6B76]">{{ __("{0} nota · {1}", [jumlahNota(i), namaMetode(i)]) }}</span>
				<span class="text-[22px] font-bold tabular-nums text-[#1F2933]">{{ formatRupiah(data.companies[i].grand_total) }}</span>
				<span v-if="!sembunyi" class="text-sm font-semibold" :class="warnaSelisih(c.difference)">{{ c.adaSelisih ? __("Selisih {0}", [tandaRupiah(c.difference)]) : __("Selisih 0") }}</span>
			</button>
		</section>

		<section v-if="belumMasuk.length" id="tertahan" class="flex flex-col gap-2.5 rounded-2xl border border-[#E6E8EB] bg-white px-4 py-[18px] md:px-6" data-test="belum-masuk">
			<h2 class="m-0 text-lg font-bold text-[#1F2933]">{{ __("Belum masuk hitungan shift ini") }}</h2>
			<p class="m-0 text-sm text-[#5F6B76]">{{ __("Transaksi ini tidak dihitung di tabel atas. Uangnya bisa sudah ada di laci, jadi pisahkan saat menghitung.") }}</p>
			<div class="overflow-x-auto">
				<table class="w-full min-w-[640px] border-separate border-spacing-0 text-sm">
					<thead>
						<tr class="bg-[#FAFAFB] text-xs font-semibold text-[#5F6B76]">
							<th class="p-2.5 text-start">{{ __("No. nota") }}</th>
							<th class="p-2.5 text-start">{{ __("Pelanggan") }}</th>
							<th class="p-2.5 text-start">{{ __("Menunggu") }}</th>
							<th class="p-2.5 text-end">{{ __("Nominal") }}</th>
						</tr>
					</thead>
					<tbody>
						<tr v-for="row in belumMasuk" :key="row.nota" class="border-b border-[#E6E8EB]">
							<td class="border-b border-[#E6E8EB] p-2.5">{{ row.nota }}</td>
							<td class="border-b border-[#E6E8EB] p-2.5">{{ row.pelanggan }}</td>
							<td class="border-b border-[#E6E8EB] p-2.5">
								<span class="rounded-full px-2 py-0.5 text-xs font-semibold" :class="row.menghalangi ? 'bg-[#FFF4E5] text-[#8A4B0F]' : 'bg-[#EEF0F3] text-[#36414C]'">{{ row.menunggu }}</span>
							</td>
							<td class="border-b border-[#E6E8EB] p-2.5 text-end tabular-nums">{{ tulisRupiah(row.total) }}</td>
						</tr>
					</tbody>
				</table>
			</div>
		</section>
	</div>
</template>

<script setup>
import { computed } from "vue";
import { formatRupiah } from "@/utils/angkaId";
import { bacaRupiah, barisTunai, sama, tulisRupiah } from "@/utils/tutupShift";
import TutupBlokir from "./TutupBlokir.vue";

const props = defineProps({
	data: { type: Object, required: true },
	hasil: { type: Object, required: true },
	bagianText: { type: Object, required: true },
	totalTunai: { type: Number, default: 0 },
	cashMode: { type: String, required: true },
	held: { type: Object, default: () => ({ count: 0, rows: [] }) },
	menunggu: { type: Object, default: () => ({ jumlah: 0, rows: [] }) },
	kembalian: { type: Object, default: null },
	sembunyi: { type: Boolean, default: false },
	labelCompany: { type: Function, required: true },
});
const emit = defineEmits(["update-bagian", "pilih-rekap", "buka-menunggu"]);

const totalPajak = computed(() =>
	props.data.companies.flatMap((c) => c.taxes || []).reduce((s, t) => s + (Number.parseFloat(t.amount) || 0), 0)
);
const pajakKeterangan = computed(() => {
	const ada = props.data.companies.filter((c) => (c.taxes || []).length).map((c) => c.company);
	return ada.length ? __("PPN, {0}", [ada.join(", ")]) : __("Tidak ada pajak");
});
const tunaiSeharusnya = computed(() =>
	props.data.companies.reduce((s, c) => s + (Number.parseFloat(barisTunai(c, props.cashMode)?.expected_amount) || 0), 0)
);
const jumlahBagian = computed(() =>
	props.hasil.perCompany.reduce((s, c) => s + (bacaRupiah(props.bagianText[c.company]) || 0), 0)
);
const bagianCocok = computed(() => sama(jumlahBagian.value, props.totalTunai));

const belumMasuk = computed(() => {
	const rows = (props.menunggu.rows || []).map((r) => ({
		nota: r.name,
		pelanggan: r.customer_name,
		menunggu: __("Cek treasury · menghalangi tutup shift"),
		menghalangi: true,
		total: r.grand_total,
	}));
	for (const r of props.held.rows || []) {
		rows.push({
			nota: r.invoice,
			pelanggan: r.customer,
			menunggu: __("Persetujuan harga · {0}", [r.pending_role]),
			menghalangi: false,
			total: r.grand_total,
		});
	}
	return rows;
});

function seharusnyaTunai(c) {
	return c.rows.find((r) => r.is_cash)?.expected || 0;
}
function selisihTunai(c) {
	return c.rows.find((r) => r.is_cash)?.difference || 0;
}
function jumlahNota(i) {
	return (props.data.companies[i].pos_transactions || []).length;
}
function namaMetode(i) {
	return (props.data.companies[i].rincian || []).map((r) => r.mode_of_payment).join(", ") || "-";
}
function ubahBagian(company, event) {
	const teks = tulisRupiah(bacaRupiah(event.target.value));
	event.target.value = teks;
	emit("update-bagian", company, teks);
}
function warnaSelisih(n) {
	return sama(n, 0) ? "text-[#067647]" : "text-[#B42318]";
}
function tandaRupiah(n) {
	if (sama(n, 0)) return formatRupiah(0);
	return n > 0 ? `+${formatRupiah(n)}` : formatRupiah(n);
}
function labelSelisih(n) {
	if (sama(n, 0)) return __("sesuai seharusnya");
	return n > 0 ? __("lebih {0}", [tulisRupiah(n)]) : __("kurang {0}", [tulisRupiah(-n)]);
}
</script>
