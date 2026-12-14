<!--
SPG: last step before an order (nextend POS Order) is saved and its slip
printed - whether the goods are delivered, and where to. The cashier who takes
the payment still decides (and may change it); Bayar di Tempat is theirs alone.
-->
<template>
	<div
		v-if="mobile && show"
		class="save-sheet-overlay fixed inset-0 z-[400] flex items-end bg-black/40"
		data-test="save-sheet-overlay"
		@click.self="show = false"
	>
		<div
			class="save-sheet max-h-[90dvh] w-full overflow-y-auto rounded-t-[22px] bg-white px-4 pt-2"
			style="padding-bottom: calc(1rem + env(safe-area-inset-bottom))"
			role="dialog"
			aria-labelledby="save-sheet-title"
			data-test="save-sheet"
		>
			<div class="mx-auto mb-3 h-1 w-10 rounded-full bg-gray-300" data-test="save-handle"></div>
			<h2 id="save-sheet-title" class="text-lg font-semibold text-[#36414C]">
				{{ __("Simpan Pesanan") }}
			</h2>
			<div class="mt-2 flex flex-col gap-3">
				<p class="text-sm text-[#5F6B78]">
					{{ __("Pesanan disimpan, lalu kode QR-nya tampil di Pesanan Saya untuk ditunjukkan ke kasir.") }}
				</p>
				<label
					class="flex min-h-[44px] cursor-pointer items-center gap-3 text-sm font-semibold text-[#36414C]"
				>
					<input
						v-model="dikirim"
						type="checkbox"
						class="h-5 w-5 rounded border-gray-400 text-[#B83A23] focus:ring-[#B83A23]"
					/>
					{{ __("Dikirim ke alamat customer") }}
				</label>
				<template v-if="dikirim">
					<DeliveryAddressFields
						v-model:alamat="alamat"
						v-model:catatan="catatan"
						:customer="customer"
					/>
					<p class="text-xs text-[#5F6B78]">
						{{
							__(
								"Kasir masih bisa mengubahnya saat pembayaran. Bayar di tempat (COD) diatur di kasir."
							)
						}}
					</p>
				</template>
			</div>
			<div class="mt-4 flex flex-col gap-2">
				<button
					type="button"
					class="save-sheet-primary h-[52px] w-full rounded-[14px] bg-[#B83A23] text-base font-semibold text-white disabled:opacity-60"
					:disabled="saving || (dikirim && !alamat.trim())"
					data-test="save-sheet-save"
					@click="save"
				>
					{{ saving ? __("Menyimpan...") : __("Simpan Pesanan") }}
				</button>
				<button
					type="button"
					class="min-h-[48px] w-full rounded-[14px] px-3 text-sm font-medium text-[#36414C]"
					:disabled="saving"
					data-test="save-sheet-cancel"
					@click="show = false"
				>
					{{ __("Batal") }}
				</button>
			</div>
		</div>
	</div>
	<Dialog v-else v-model="show" :options="{ title: __('Simpan Pesanan'), size: 'md' }">
		<template #body-content>
			<div class="flex flex-col gap-3">
				<p class="text-sm text-gray-600">
					{{
						mobile
							? __("Pesanan disimpan, lalu kode QR-nya tampil di Pesanan Saya untuk ditunjukkan ke kasir.")
							: __("Pesanan disimpan dan struknya dicetak untuk dibawa ke kasir.")
					}}
				</p>
				<label
					class="flex items-center gap-2 text-sm font-semibold text-gray-900 cursor-pointer"
				>
					<input
						v-model="dikirim"
						type="checkbox"
						class="rounded border-gray-400 text-blue-600 focus:ring-blue-500"
					/>
					{{ __("Dikirim ke alamat customer") }}
				</label>
				<template v-if="dikirim">
					<DeliveryAddressFields
						v-model:alamat="alamat"
						v-model:catatan="catatan"
						:customer="customer"
					/>
					<p class="text-xs text-gray-500">
						{{
							__(
								"Kasir masih bisa mengubahnya saat pembayaran. Bayar di tempat (COD) diatur di kasir."
							)
						}}
					</p>
				</template>
			</div>
		</template>
		<template #actions>
			<div class="flex justify-end gap-2">
				<Button :disabled="saving" @click="show = false">{{ __("Batal") }}</Button>
				<Button
					variant="solid"
					:loading="saving"
					:disabled="dikirim && !alamat.trim()"
					@click="save"
				>
					{{ __("Simpan Pesanan") }}
				</Button>
			</div>
		</template>
	</Dialog>
</template>

<script setup>
import DeliveryAddressFields from "@/components/sale/DeliveryAddressFields.vue";
import { Button, Dialog } from "frappe-ui";
import { computed, ref, watch } from "vue";

const props = defineProps({
	modelValue: Boolean,
	/** Phone layout: no slip is printed, the order QR shows in "Pesanan Saya" */
	mobile: { type: Boolean, default: false },
	/** Customer of the order; empty for a walk-in */
	customer: { type: String, default: "" },
	/** Delivery of the order being changed ({ alamat, catatan }), null for a new one */
	initial: { type: Object, default: null },
	saving: Boolean,
});

const emit = defineEmits(["update:modelValue", "save"]);

const show = computed({
	get: () => props.modelValue,
	set: (value) => emit("update:modelValue", value),
});

const dikirim = ref(false);
const alamat = ref("");
const catatan = ref("");

watch(show, (open) => {
	if (!open) return;
	dikirim.value = Boolean(props.initial);
	alamat.value = props.initial?.alamat || "";
	catatan.value = props.initial?.catatan || "";
});

/** POS Order fields of the delivery; all empty when the customer takes the goods along. */
function save() {
	emit("save", {
		dikirim: dikirim.value ? 1 : 0,
		alamat_kirim: dikirim.value ? alamat.value.trim() : "",
		catatan_kirim: dikirim.value ? catatan.value.trim() : "",
	});
}
</script>
