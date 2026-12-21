<template>
	<div class="h-screen" style="max-width: 460px">
		<InvoiceCart
			:items="cart.invoiceItems"
			currency="IDR"
			pos-profile="POS"
			:mobile="mobile"
			:subtotal="cart.subtotal"
			:grand-total="cart.grandTotal"
			:customer="{ name: 'CUST-1', customer_name: 'Toko Maju' }"
		/>
		<TintChoiceDialog :pending="cart.pendingTintChoice" @answer="cart.resolveTintChoice" />
	</div>
</template>
<script setup>
import InvoiceCart from "/src/components/sale/InvoiceCart.vue";
import TintChoiceDialog from "/src/components/sale/TintChoiceDialog.vue";
import { usePOSCartStore } from "/src/stores/posCart";

// Cart of scenarios 1 + 3: a cream and a dark grey tinted can, and two plain cans.
const mobile = location.hash.includes("mobile");
const cart = usePOSCartStore();
const base = { item_code: "BASE-A", item_name: "Base A 2.5L", uom: "Nos", stock_uom: "Nos", warehouse: "W1", conversion_factor: 1 };
const add = (extra, qty = 1) => cart.addItem({ ...base, rate: 150000, price_list_rate: 150000, ...extra }, qty, false, null, { into: "new" });
const cream = add({});
cart.setItemTinting(cream.line_id, "Nos", { job: "J1", hpp_tinta: 12000 });
cart.updateItemDetails(cream.line_id, { rate: 185000, is_rate_manually_edited: 1, original_rate: 150000 }, "Nos");
const grey = add({});
cart.setItemTinting(grey.line_id, "Nos", { job: "J2", hpp_tinta: 31000 });
cart.updateItemDetails(grey.line_id, { rate: 210000, is_rate_manually_edited: 1, original_rate: 150000 }, "Nos");
add({ item_code: "BASE-A" }, 2);
if (location.hash.includes("choice")) cart.pendingTintChoice = { item: { ...base, rate: 150000, price_list_rate: 150000 }, qty: 1 };
</script>
