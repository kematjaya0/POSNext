<!--
SPG: last step before an order (nextend POS Order) is saved and its slip
printed - customer, delivered or taken along, and a confirmation with the
totals per company (PT/CV). Items short of stock do not block the save: the
cashier turns them into a Sales Order, which needs a named customer.
-->
<template>
	<BottomSheet
		v-if="mobile"
		v-model="open"
		test-prefix="save"
		labelledby="save-sheet-title"
		panel-class="save-sheet"
	>
		<h2 id="save-sheet-title" class="text-lg font-semibold text-[#36414C]">
			{{ __("Simpan Pesanan") }}
		</h2>
		<SpgSaveOrderBody
			mobile
			:state="state"
			:view="view"
			@pick-customer="pickCustomer"
			@show-offers="emit('show-offers')"
			@show-coupon="emit('show-coupon')"
			@release-discounts="emit('release-discounts')"
		/>
		<div class="mt-4 flex flex-col gap-2">
			<p
				v-if="blocker && state.step === 3"
				class="text-xs font-medium text-[#8F2C1A]"
				data-test="save-blocker"
			>
				{{ blocker }}
			</p>
			<button
				v-if="state.step < 3"
				type="button"
				class="h-[52px] w-full rounded-[14px] bg-[#B83A23] text-base font-semibold text-white disabled:opacity-60"
				:disabled="Boolean(stepBlocker)"
				data-test="save-sheet-next"
				@click="state.step += 1"
			>
				{{ __("Lanjut") }}
			</button>
			<button
				v-else
				type="button"
				class="save-sheet-primary h-[52px] w-full rounded-[14px] bg-[#B83A23] text-base font-semibold text-white disabled:opacity-60"
				:disabled="saving || Boolean(blocker)"
				data-test="save-sheet-save"
				@click="save"
			>
				<MobileSpinner v-if="saving" class="me-1" />
				{{ saving ? __("Menyimpan...") : __("Simpan Pesanan") }}
			</button>
			<p v-if="stepBlocker && state.step < 3" class="text-xs text-[#8F2C1A]" data-test="step-blocker">
				{{ stepBlocker }}
			</p>
			<button
				v-if="state.step > 1"
				type="button"
				class="min-h-[48px] w-full rounded-[14px] px-3 text-sm font-medium text-[#36414C]"
				data-test="save-sheet-back"
				@click="state.step -= 1"
			>
				{{ __("Kembali") }}
			</button>
			<button
				type="button"
				class="min-h-[48px] w-full rounded-[14px] px-3 text-sm font-medium text-[#5F6B78]"
				:disabled="saving"
				data-test="save-sheet-cancel"
				@click="open = false"
			>
				{{ __("Batal") }}
			</button>
		</div>
	</BottomSheet>
	<Dialog v-else v-model="open" :options="{ title: __('Simpan Pesanan'), size: '4xl' }">
		<template #body-content>
			<SpgSaveOrderBody
				:state="state"
				:view="view"
				@pick-customer="pickCustomer"
				@show-offers="emit('show-offers')"
				@show-coupon="emit('show-coupon')"
				@release-discounts="emit('release-discounts')"
			/>
		</template>
		<template #actions>
			<div class="flex items-center justify-end gap-2">
				<p v-if="blocker || stepBlocker" class="me-auto text-xs text-red-600" data-test="save-blocker">
					{{ state.step === 3 ? blocker : stepBlocker }}
				</p>
				<Button :disabled="saving" @click="open = false">{{ __("Batal") }}</Button>
				<Button v-if="state.step > 1" :disabled="saving" @click="state.step -= 1">
					{{ __("Kembali") }}
				</Button>
				<Button
					v-if="state.step < 3"
					variant="solid"
					:disabled="Boolean(stepBlocker)"
					@click="state.step += 1"
				>
					{{ __("Lanjut") }}
				</Button>
				<Button
					v-else
					variant="solid"
					:loading="saving"
					:disabled="Boolean(blocker)"
					@click="save"
				>
					{{ __("Simpan Pesanan") }}
				</Button>
			</div>
		</template>
	</Dialog>
</template>

<script setup>
import BottomSheet from "@/components/mobile/BottomSheet.vue";
import MobileSpinner from "@/components/mobile/MobileSpinner.vue";
import SpgSaveOrderBody from "@/components/sale/SpgSaveOrderBody.vue";
import { formatCurrency } from "@/utils/currency";
import { orderTotals } from "@/utils/spgOrderSummary";
import { Button, Dialog } from "frappe-ui";
import { computed, reactive, watch } from "vue";

const props = defineProps({
	modelValue: Boolean,
	/** Phone layout: no slip is printed, the order QR shows in "Pesanan Saya" */
	mobile: { type: Boolean, default: false },
	/** Named customer of the order; empty for a walk-in */
	customer: { type: String, default: "" },
	/** Display name of that customer */
	customerName: { type: String, default: "" },
	/** Delivery of the order being changed ({ alamat, catatan, jalur }), null for a new one */
	initial: { type: Object, default: null },
	/** Cart rows, short items (orderOnlyItems), the cart's PT/CV split and money totals */
	items: { type: Array, default: () => [] },
	shortItems: { type: Array, default: () => [] },
	split: { type: Object, default: null },
	subtotal: { type: Number, default: 0 },
	discount: { type: Number, default: 0 },
	grandTotal: { type: Number, default: 0 },
	/** Offers applied and coupon code in the cart, picked at the Konfirmasi step */
	offerCount: { type: Number, default: 0 },
	couponCode: { type: String, default: "" },
	currency: { type: String, default: "IDR" },
	/** The customer picker is open over this dialog */
	suspended: Boolean,
	saving: Boolean,
});

const emit = defineEmits(["update:modelValue", "save", "pick-customer", "show-offers", "show-coupon", "release-discounts"]);

const open = computed({
	get: () => props.modelValue && !props.suspended,
	set: (value) => emit("update:modelValue", value),
});

const state = reactive({
	step: 1,
	dikirim: false,
	jalurKirim: "Pusat",
	alamat: "",
	catatan: "",
});

const hasShort = computed(() => props.shortItems.length > 0);
const totals = computed(() => orderTotals(props.items, props.split, props.shortItems, props.grandTotal));
const view = computed(() => ({
	customer: props.customer,
	customerName: props.customerName,
	hasShort: hasShort.value,
	shortItems: props.shortItems,
	totals: totals.value,
	subtotal: props.subtotal,
	discount: props.discount,
	grandTotal: props.grandTotal,
	offerCount: props.offerCount,
	couponCode: props.couponCode,
	walkIn: !props.customer,
	discountIssue: discountIssue.value,
	discountAmount: discountAmount.value,
	currency: props.currency,
	customerMissing: customerMissing.value,
	deliveryMissing: deliveryMissing.value,
}));

// Short items become a Sales Order at the cashier: it must be someone by name
const customerMissing = computed(() => hasShort.value && !props.customer);
const deliveryMissing = computed(() => state.dikirim && !state.alamat.trim());

// A walk-in gets no discount, promo or coupon whatever its source: auto promo, row discount, free item
const discountAmount = computed(() => {
	const rows = (props.items || []).reduce((sum, row) => {
		const qty = Number(row.quantity ?? row.qty) || 0;
		const perUnit = Number(row.discount_amount) || 0;
		const percent = Number(row.discount_percentage) || 0;
		const base = Number(row.price_list_rate ?? row.rate) || 0;
		return sum + qty * (perUnit || (base * percent) / 100);
	}, 0);
	return (Number(props.discount) || 0) + rows;
});
const discountIssue = computed(
	() =>
		!props.customer &&
		(discountAmount.value > 0 ||
			props.offerCount > 0 ||
			Boolean(props.couponCode) ||
			(props.items || []).some(
				(row) => row.is_free_item || (Array.isArray(row.pricing_rules) ? row.pricing_rules.length : row.pricing_rules)
			))
);
const discountReason = computed(() => {
	if (!discountIssue.value) return "";
	return discountAmount.value > 0
		? __("Customer Umum tidak bisa memakai diskon atau promo ({0}). Pilih customer bernama, atau lepas diskon.", [
				formatCurrency(discountAmount.value, props.currency),
			])
		: __("Customer Umum tidak bisa memakai diskon atau promo. Pilih customer bernama, atau lepas diskon.");
});

const customerReason = computed(() =>
	customerMissing.value
		? __("Ada barang yang stoknya kurang, jadi pesanan ini diproses sebagai Sales Order di kasir. Pilih customer bernama dulu (bukan umum).")
		: ""
);
const deliveryReason = computed(() =>
	deliveryMissing.value ? __("Isi alamat pengiriman dulu, atau pilih Ambil sendiri.") : ""
);
const blocker = computed(() => customerReason.value || deliveryReason.value || discountReason.value);
// What stops "Lanjut" on the current step
const stepBlocker = computed(() => {
	if (state.step === 1) return customerReason.value;
	if (state.step === 2) return deliveryReason.value;
	return "";
});

watch(
	() => props.modelValue,
	(isOpen) => {
		if (!isOpen) return;
		state.dikirim = Boolean(props.initial);
		state.jalurKirim = props.initial?.jalur || "Pusat";
		state.alamat = props.initial?.alamat || "";
		state.catatan = props.initial?.catatan || "";
		// Opens on the first step that is not complete yet
		state.step = customerMissing.value ? 1 : deliveryMissing.value ? 2 : 3;
	}
);

// A customer picked while the dialog waits: carry on at the next step
watch(
	() => props.customer,
	(name, before) => {
		if (props.modelValue && name && !before && state.step === 1) state.step = 2;
	}
);

function pickCustomer() {
	emit("pick-customer");
}

/** POS Order fields of the order; delivery fields are empty when the customer takes the goods along. */
function save() {
	emit("save", {
		customer: props.customer || null,
		dikirim: state.dikirim ? 1 : 0,
		jalur_kirim: state.dikirim ? state.jalurKirim : "",
		alamat_kirim: state.dikirim ? state.alamat.trim() : "",
		catatan_kirim: state.dikirim ? state.catatan.trim() : "",
	});
}
</script>
