<template>
	<div>
		<!-- ?n=ditolak,menunggu pada kartu di keranjang kosong -->
		<div style="max-width: 520px; height: 420px; display: flex">
			<InvoiceCart
				:items="[]"
				currency="IDR"
				:so-aktif-count="4"
				:nota-ditolak="ditolak"
				:nota-menunggu="menunggu"
				@show-history="buka = true"
			/>
		</div>
		<InvoiceManagement
			v-model="buka"
			pos-profile="Kasir"
			pos-opening-shift="SHIFT-1"
			currency="IDR"
			:offline="offline"
			:history-invoices="cache"
		/>
	</div>
</template>

<script setup>
import InvoiceManagement from "@/components/invoices/InvoiceManagement.vue";
import InvoiceCart from "@/components/sale/InvoiceCart.vue";
import { ref } from "vue";

const q = new URLSearchParams(location.search);
const ditolak = Number(q.get("ditolak") || 0);
const menunggu = Number(q.get("menunggu") || 0);
const offline = q.has("offline");
const buka = ref(false);
// Lebih dari 20 baris: simpanan perangkat juga dibagi per halaman.
const cache = Array.from({ length: 25 }, (_, i) => ({
	name: `PT-${String(118 - i).padStart(5, "0")}`,
	customer_name: "Bu Sari",
	posting_date: "2026-12-27",
	posting_time: "13:21:00",
	grand_total: 163000,
	docstatus: 1,
	status: "Paid",
}));
</script>
