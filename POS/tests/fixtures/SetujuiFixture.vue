<template>
	<div class="mx-auto max-w-[430px] bg-[#F5F6F8]" style="min-height: 100vh">
		<ApprovalsPage :jenis-list="jenis" active="tutup_shift" :items="items" @done="() => {}" />
	</div>
</template>
<script setup>
import ApprovalsPage from "/src/components/mobile/approvals/ApprovalsPage.vue";
const jenis = [{ key: "tutup_shift", label: "Tutup Shift", jumlah: 1 }];
const items = [
	{
		name: "POS-OPE-2026-01842", opening_shift: "POS-OPE-2026-01842", kasir: "rina@x.id", kasir_nama: "Rina Puspita",
		pos_profile: "Toko Pusat", diajukan_pada: "2026-12-19 16:05:00", total_tunai: 9400000, selisih: -20000,
		catatan_selisih: "Uang kembalian pecahan 20.000 terselip, sudah dicari belum ketemu.",
		omset: 15970000, saldo_awal: 500000,
		metode: [
			{ mode: "Cash", is_cash: true, seharusnya: 9420000, dihitung: 9400000, selisih: -20000, company: [{ company: "MAJU JAYA PT", nominal: 6350000 }, { company: "BUANA INDAH SENTOSA, CV", nominal: 2570000 }] },
			{ mode: "Transfer BCA", is_cash: false, seharusnya: 5800000, dihitung: 5800000, selisih: 0, company: [{ company: "MAJU JAYA PT", nominal: 4050000 }, { company: "BUANA INDAH SENTOSA, CV", nominal: 1750000 }] },
			{ mode: "QRIS", is_cash: false, seharusnya: 1250000, dihitung: 1250000, selisih: 0, company: [{ company: "MAJU JAYA PT", nominal: 1250000 }, { company: "BUANA INDAH SENTOSA, CV", nominal: 0 }] },
		],
		per_company: [
			{ company: "MAJU JAYA PT", tunai_dihitung: 6850000, tunai_seharusnya: 6850000, omset: 11650000 },
			{ company: "BUANA INDAH SENTOSA, CV", tunai_dihitung: 2550000, tunai_seharusnya: 2570000, omset: 4320000 },
		],
		cadangan: false,
	},
];
</script>
