<template>
	<div class="min-h-full bg-gray-50 p-3">
		<ItemsSelector v-if="screen === 'spg-items'" :mobile="mobile" pos-profile="POS" :cart-items="[]" currency="IDR" />
		<EditItemDialog v-if="screen === 'spg-cap'" v-model="open" :item="capItem" pos-profile="POS" currency="IDR" />
		<SpgSaveOrderDialog
			v-if="screen === 'kt-save'"
			v-model="open"
			kt
			:mobile="mobile"
			customer="CUST-1"
			customer-name="Toko Sinar Abadi Jaya"
			:items="ktItems"
			:subtotal="2000000"
			:grand-total="2000000"
			currency="IDR"
		/>
		<DraftSoDaftar v-if="screen === 'kt-drafts'" pos-profile="POS" currency="IDR" :mobile="mobile" />
		<AmbilPesananDialog v-if="screen === 'cashier'" v-model="open" pos-profile="POS" currency="IDR" />
		<PaymentDialog
			v-if="screen.startsWith('pay')"
			v-model="open"
			:grand-total="bayar.total"
			:subtotal="bayar.total"
			pos-profile="POS"
			company="PT Cipta Warna"
			currency="IDR"
			customer="CUST-1"
			:items="ktItems"
			:sale-groups="bayar.groups"
		/>
		<Dialog v-if="screen === 'error'" v-model="open" :options="{ title: galat.title, size: 'md' }">
			<template #body-content>
				<p class="text-sm text-gray-700 whitespace-pre-line">{{ galat.message }}</p>
				<p class="mt-3 border-t border-gray-200 pt-3 text-xs text-gray-500">{{ galat.technicalDetails }}</p>
			</template>
		</Dialog>
		<Toast />
	</div>
</template>
<script setup>
import { Dialog } from "frappe-ui";
import PaymentDialog from "/src/components/sale/PaymentDialog.vue";
import { parseError } from "/src/utils/errorHandler";
import Toast from "/src/components/common/Toast.vue";
import AmbilPesananDialog from "/src/components/sale/AmbilPesananDialog.vue";
import EditItemDialog from "/src/components/sale/EditItemDialog.vue";
import ItemsSelector from "/src/components/sale/ItemsSelector.vue";
import SpgSaveOrderDialog from "/src/components/sale/SpgSaveOrderDialog.vue";
import DraftSoDaftar from "/src/components/so/DraftSoDaftar.vue";
import { shiftState } from "/src/composables/useShift";
import { useItemSearchStore } from "/src/stores/itemSearch";
import { usePOSCartStore } from "/src/stores/posCart";
import { useStockStore } from "/src/stores/stock";
import { nextTick, onMounted, ref } from "vue";

const screen = location.hash.slice(1);
// Only Kepala Toko and SPG get the phone palette and layout; the cashier never does
const mobile = window.innerWidth < 700 && /^(spg|kt)/.test(screen);
document.body.classList.toggle("pos-mobile-ui", mobile);
const open = ref(false);
const spg = screen.startsWith("spg");
shiftState.value.spgMode = spg || screen.startsWith("kt");
shiftState.value.kepalaToko = screen.startsWith("kt");

const barang = (code, name, qty) => ({
	item_code: code,
	item_name: name,
	rate: 85000,
	price_list_rate: 85000,
	uom: "Kaleng",
	stock_uom: "Kaleng",
	is_stock_item: 1,
	actual_qty: qty,
	outside_qty: 0,
});
const items = [
	barang("A", "Cat Tembok Avian 5 kg Putih", 0),
	barang("B", "Cat Kayu Besi Nippon 1 kg Hitam", 4),
	barang("C", "Thinner A Special 1 Liter", 12),
];
const ktItems = [{ ...barang("A", "Cat Tembok Avian 5 kg Putih", 0), quantity: 10, amount: 850000 }];
if (spg) useItemSearchStore().filteredItems = ref(items);
const stock = useStockStore();
stock.scope = { native: "WH", company: "PT", companyByWarehouse: {} };
const capItem = { ...items[1], quantity: 9, amount: 765000, line_id: "L1" };
if (screen === "spg-cap") {
	stock.server.set("B", { qty: 4, warehouse: "WH", byCompany: {}, outside: 0 });
	const cart = usePOSCartStore();
	cart.posProfile = "POS";
}

const PT = { company: "PT Cipta Warna", abbr: "PT", is_pkp: 1 };
const CV = { company: "CV Bumi Jaya", abbr: "CV", is_pkp: 0 };
const bayar =
	screen === "pay-two"
		? { total: 150000, groups: [{ ...PT, amount: 100000 }, { ...CV, amount: 50000 }] }
		: { total: 100000, groups: [{ ...PT, amount: 100000 }] };
const galat = parseError(
	{
		exc_type: "ValidationError",
		httpStatus: 417,
		_server_messages: JSON.stringify([
			JSON.stringify({
				title: "Rekening tujuan salah",
				message:
					"Transfer diarahkan ke rekening CV Bumi Jaya, padahal nota ini milik PT Cipta Warna. Pilih rekening PT Cipta Warna, lalu simpan lagi.",
			}),
		]),
	},
	{ title: "Pembayaran belum bisa disimpan" },
);

onMounted(async () => {
	await nextTick();
	open.value = true;
});
</script>
