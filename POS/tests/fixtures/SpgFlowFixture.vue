<template>
	<div v-if="cashier" class="h-full bg-white" style="max-width: 520px">
		<InvoiceCart
			:items="cart.invoiceItems"
			:customer="cart.customer"
			:subtotal="cart.subtotal"
			:grand-total="cart.grandTotal"
			pos-profile="POS"
			company="PT Cipta Warna"
			currency="IDR"
			:applied-offers="[]"
			:warehouses="[]"
		/>
		<Toast />
	</div>
	<div v-else class="flex h-full flex-col">
		<MobileShell role="spg" :active="tab" :title="tab === 'pesanan' ? 'Pesanan Saya' : 'Jual'" @navigate="go">
			<template #header>
				<h1 class="flex-1 truncate text-base font-semibold">{{ tab === "pesanan" ? "Pesanan Saya" : "Jual" }}</h1>
			</template>
			<div v-show="tab === 'jual'" class="flex min-h-0 flex-1 flex-col">
				<div v-show="ui.mobileActiveTab === 'items'" class="flex min-h-0 flex-1 flex-col overflow-hidden bg-white">
					<ItemsSelector mobile pos-profile="POS" :cart-items="cart.invoiceItems" currency="IDR" @item-selected="onSelected" />
				</div>
				<div v-show="ui.mobileActiveTab === 'cart'" class="flex min-h-0 flex-1 flex-col overflow-hidden bg-gray-50">
					<button type="button" class="flex min-h-[44px] flex-shrink-0 items-center gap-1 border-b border-gray-200 bg-white px-3 text-sm font-medium text-[#B83A23]" @click="ui.setMobileTab('items')">
						Lanjut pilih barang
					</button>
					<InvoiceCart
						mobile
						spg-mode
						:items="cart.invoiceItems"
						:customer="cart.customer"
						:subtotal="cart.subtotal"
						:grand-total="cart.grandTotal"
						pos-profile="POS"
						company="PT Cipta Warna"
						currency="IDR"
						:applied-offers="cart.appliedOffers"
						:warehouses="[]"
						@edit-tinting="openTinting"
						@proceed-to-payment="saveOpen = true"
						@remove-item="(c, u) => cart.removeItem(c, u)"
						@update-quantity="(c, q, u) => cart.updateItemQuantity(c, q, u)"
					/>
				</div>
			</div>
			<SpgOrdersPage v-if="tab === 'pesanan'" currency="IDR" pos-profile="POS" :highlight="highlight" />
			<template #above-nav>
				<button v-if="tab === 'jual' && ui.mobileActiveTab === 'items' && cart.itemCount > 0" type="button" class="flex min-h-[52px] flex-shrink-0 items-center justify-between gap-3 bg-[#B83A23] px-4 text-white" data-test="mobile-cart-bar" @click="ui.setMobileTab('cart')">
					<span class="text-sm">{{ cart.itemCount }} barang · <strong>{{ fmt(cart.grandTotal) }}</strong></span>
					<span class="text-sm font-semibold">Lihat keranjang</span>
				</button>
			</template>
		</MobileShell>
		<TintChoiceDialog :pending="cart.pendingTintChoice" @answer="(c) => cart.resolveTintChoice(c)" />
		<TintingDialog v-model="tintOpen" :item="tintItem" :lines="cart.invoiceItems" currency="IDR" @save="onTintSaved" />
		<SpgSaveOrderDialog
			v-model="saveOpen"
			mobile
			:customer="cart.customer?.name || ''"
			:customer-name="cart.customer?.customer_name || ''"
			:items="cart.invoiceItems"
			:short-items="[]"
			:split="split"
			:subtotal="cart.subtotal"
			:discount="discount"
			:grand-total="cart.grandTotal - discount"
			:offer-count="offerCount"
			currency="IDR"
			@pick-customer="pickCustomer"
			@save="onSave"
		/>
	</div>
</template>
<script setup>
import Toast from "/src/components/common/Toast.vue";
import { useToast } from "/src/composables/useToast";
import MobileShell from "/src/components/mobile/MobileShell.vue";
import SpgOrdersPage from "/src/components/mobile/SpgOrdersPage.vue";
import InvoiceCart from "/src/components/sale/InvoiceCart.vue";
import ItemsSelector from "/src/components/sale/ItemsSelector.vue";
import SpgSaveOrderDialog from "/src/components/sale/SpgSaveOrderDialog.vue";
import TintChoiceDialog from "/src/components/sale/TintChoiceDialog.vue";
import TintingDialog from "/src/components/sale/TintingDialog.vue";
import { formatCurrency } from "/src/utils/currency";
import { refreshAddonCatalog } from "/src/utils/itemAddons";
import { usePOSCartStore } from "/src/stores/posCart";
import { useCustomerSearchStore } from "/src/stores/customerSearch";
import { usePOSUIStore } from "/src/stores/posUI";
import { ref, onMounted } from "vue";

document.body.classList.add("pos-mobile-ui");
const cart = usePOSCartStore();
const ui = usePOSUIStore();
// Without a server the cart search would spin until customers are loaded
useCustomerSearchStore().allCustomers = [{ name: "C1", customer_name: "Ibu Ratna Wulandari" }];
const cashier = location.hash.includes("cashier");
const tab = ref("jual");
const tintOpen = ref(false);
const tintItem = ref(null);
const saveOpen = ref(false);
const highlight = ref(null);
const split = ref(null);
const discount = ref(0);
const offerCount = ref(0);
const fmt = (n) => formatCurrency(Number(n) || 0, "IDR");
ui.setMobileTab?.("items");

onMounted(() => refreshAddonCatalog());
function go(key) { tab.value = key; }
function onSelected(item) { cart.addItem(item, 1, false, null, {}); }
function openTinting(item) { tintItem.value = item; tintOpen.value = true; }
async function onTintSaved(tinting, rate = null) {
	const item = tintItem.value;
	const ref_ = item.line_id || item.item_code;
	const r = cart.setItemTinting(ref_, item.uom, tinting);
	if (r && !r.ok) { window.__lastError = r.reason; return; }
	if (rate === null) return;
	const pl = item.price_list_rate || item.rate;
	await cart.updateItemDetails(ref_, { rate, price_list_rate: pl, is_rate_manually_edited: rate !== pl ? 1 : 0, original_rate: rate !== pl ? pl : null }, item.uom);
}
function pickCustomer() { window.__pick?.(); }
function onSave(payload) { window.__saved?.(payload); }
// Hooks for the screenshot driver (customer picker and order result are not part of this harness)
window.__fx = { cart, ui, showError: useToast().showError, setCustomer: (c) => (cart.customer = c), setSplit: (s) => (split.value = s), setDiscount: (d, n) => { discount.value = d; offerCount.value = n; }, showSaved: (h) => { highlight.value = h; saveOpen.value = false; tab.value = "pesanan"; }, tab, saveOpen };
</script>
