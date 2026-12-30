<!--
SPG: last step before an order (nextend POS Order) is saved and its slip
printed - customer, delivered or taken along, and a confirmation with the
totals per company (PT/CV). Items short of stock block the save.

Kepala Toko / Wakil: ready goods are saved the same way. When the whole territory
lacks the goods (`kt`) the steps make a Sales Order instead - a named customer, the
delivery date and PO number, then the confirmation; delivery and tax invoice are
decided later at the cashier. A cart with both (`route` campuran) cannot be saved.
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
			{{ saveLabel }}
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
				{{ saving ? __("Menyimpan...") : saveLabel }}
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
	<Dialog v-else v-model="open" :options="{ title: saveLabel, size: '4xl' }">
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
					{{ saveLabel }}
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
import { shortageLine, shortageReason } from "@/utils/stockValidator";
import { localIso, tanggalId } from "@/utils/tanggal";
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
	/** Kepala Toko / Wakil: the cart becomes a Sales Order */
	kt: Boolean,
	/** Kepala Toko / Wakil: "pesanan", "so" or "campuran" from the stock; "" for the SPG */
	route: { type: String, default: "" },
	/** Why that route, in sentences */
	notes: { type: Array, default: () => [] },
	offline: Boolean,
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
	tanggal: "",
	poNo: "",
	changed: false,
});

const saveLabel = computed(() => (props.kt ? __("Buat Sales Order") : __("Simpan Pesanan")));

const shortItems = computed(() => (props.kt ? [] : props.shortItems));
const totals = computed(() => orderTotals(props.items, props.split, shortItems.value, props.grandTotal));
const view = computed(() => ({
	customer: props.customer,
	customerName: props.customerName,
	kt: props.kt,
	shortLines: shortItems.value.map(shortageLine),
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
	notes: props.notes,
	changed: state.changed,
	mixed: props.route === "campuran",
	customerMissing: customerMissing.value,
	deliveryMissing: deliveryMissing.value,
	dateProblem: dateProblem.value,
	today: localIso(),
}));

const customerMissing = computed(() => props.kt && !props.customer);
const deliveryMissing = computed(() => !props.kt && state.dikirim && !state.alamat.trim());
const dateProblem = computed(() => {
	if (!props.kt) return "";
	if (!state.tanggal) return __("Isi tanggal kirim dulu.");
	return state.tanggal < localIso()
		? __("Tanggal kirim {0} sudah lewat. Pilih hari ini atau sesudahnya.", [
				tanggalId(state.tanggal),
			])
		: "";
});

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
		? __("Sales Order harus atas nama customer. Pilih customer bernama dulu (bukan umum).")
		: ""
);
const deliveryReason = computed(() =>
	deliveryMissing.value
		? __("Isi alamat pengiriman dulu, atau pilih Ambil sendiri.")
		: dateProblem.value
);
const offlineReason = computed(() => {
	if (!props.offline) return "";
	return props.kt
		? __("Sambungkan POS ke internet untuk membuat Sales Order.")
		: __("Pesanan hanya bisa disimpan saat online");
});
const mixedReason = computed(() => (props.route === "campuran" ? props.notes.join(" ") : ""));
const blocker = computed(
	() =>
		offlineReason.value ||
		mixedReason.value ||
		shortageReason(shortItems.value) ||
		customerReason.value ||
		deliveryReason.value ||
		discountReason.value
);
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
		state.tanggal = localIso();
		state.poNo = "";
		state.changed = false;
		// Opens on the first step that is not complete yet
		state.step = customerMissing.value ? 1 : deliveryMissing.value ? 2 : 3;
	}
);

// The stock moved the cart to another route: say so and ask the steps of that route again
watch(
	() => props.route,
	(route, before) => {
		if (!props.modelValue || !before) return;
		state.changed = true;
		state.step = route === "campuran" ? 3 : customerMissing.value ? 1 : 2;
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

/**
 * POS Order fields of the order; delivery fields are empty when the customer takes the goods
 * along. A Sales Order of the Kepala Toko carries its delivery date and PO number instead.
 */
function save() {
	if (blocker.value) return;
	if (props.kt) {
		emit("save", {
			customer: props.customer,
			delivery_date: state.tanggal,
			po_no: state.poNo.trim(),
		});
		return;
	}
	emit("save", {
		customer: props.customer || null,
		dikirim: state.dikirim ? 1 : 0,
		jalur_kirim: state.dikirim ? state.jalurKirim : "",
		alamat_kirim: state.dikirim ? state.alamat.trim() : "",
		catatan_kirim: state.dikirim ? state.catatan.trim() : "",
	});
}
</script>
