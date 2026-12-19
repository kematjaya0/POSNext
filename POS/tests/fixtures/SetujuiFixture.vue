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
		pos_profile: "Toko Pusat", diajukan_pada: "2026-12-19 16:05:00", total_tunai: 9100000, selisih: -20000,
		catatan_selisih: "Uang kembalian pecahan 20.000 terselip, sudah dicari belum ketemu.",
		metode: [
			{ mode: "Cash", seharusnya: 9120000, dihitung: 9100000, selisih: -20000 },
			{ mode: "Transfer BCA", seharusnya: 9150000, dihitung: 9150000, selisih: 0 },
			{ mode: "QRIS", seharusnya: 4850000, dihitung: 4850000, selisih: 0 },
		],
		per_company: [
			{ company: "MAJU JAYA PT", tunai_dihitung: 6350000, tunai_seharusnya: 6350000 },
			{ company: "BUANA INDAH SENTOSA, CV", tunai_dihitung: 2750000, tunai_seharusnya: 2770000 },
		],
		cadangan: false,
	},
];
</script>
