<template>
	<div :inert="open || undefined"><label>Keranjang <input v-model="cart" data-test="cart" /></label><button @click="open = true">Operasional</button></div>
	<OperasionalToko v-model="open" :context="context" default-warehouse="WH-A" />
</template>
<script setup>
import { ref } from "vue";
import OperasionalToko from "/src/components/operations/OperasionalToko.vue";
const open = ref(true), cart = ref("Cat putih · 3 kaleng");
const context = { today: "2026-12-14", receiving_barcode_asset: "/assets/nextend/test-receiving-barcode.js", capabilities: { requests: true, check_receipts: true }, warehouses: [{ name: "WH-A", warehouse_name: "Gudang Toko A", warehouse_group_label: "Cabang A", company: "PT" }] };
</script>
