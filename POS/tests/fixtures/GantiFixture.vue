<template>
	<CekBayarDialog v-model="buka" :info="info" start-ganti pos-profile="Kasir" />
</template>

<script setup>
import CekBayarDialog from "@/components/sale/CekBayarDialog.vue";
import { onMounted, ref } from "vue";

const buka = ref(false);
onMounted(() => (buka.value = true));
const info = {
	status: "menunggu_cek", keadaan: "ditolak", jenis: "nota", doctype: "Sales Invoice", name: "PT-00121",
	invoices: [{ name: "PT-00121" }, { name: "CV-00087" }], customer_name: "Toko Makmur", grand_total: 450000, dibayar: 450000,
	cek: [{ transfer: "TRF-1", urutan: 1, status: "Ditolak", keadaan: "ditolak", nominal: 450000, total_transfer: 450000, alasan: "uang belum masuk ke rekening" }],
};
</script>
