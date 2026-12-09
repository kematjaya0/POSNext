<template>
	<Dialog v-model="show" :options="{ title: __('Tambah DP Sales Order'), size: 'lg' }">
		<template #body-content>
			<div class="flex flex-col gap-3 text-start text-sm">
				<p class="text-xs text-gray-600">
					{{
						__(
							"DP hanya untuk barang pesanan yang belum dikirim. Sisa nota yang sudah dikirim dibayar lewat pengiriman."
						)
					}}
				</p>
				<div class="grid grid-cols-2 gap-x-3 gap-y-1 text-xs">
					<template v-for="order in orders" :key="order.name">
						<span class="text-gray-600">{{ __("Bisa diberi DP SO {0}", [label(order)]) }}</span>
						<b class="text-end">{{ formatCurrency(order.ruang_dp) }}</b>
					</template>
				</div>

				<label class="flex flex-col gap-1">
					<span class="text-xs font-semibold text-gray-700">{{ __("Metode bayar") }}</span>
					<select
						v-model="mode"
						data-test="dp-mode"
						class="h-10 rounded border border-gray-300 px-2"
						:disabled="saving"
					>
						<option v-for="m in methods" :key="m.mode_of_payment" :value="m.mode_of_payment">
							{{ m.mode_of_payment }}
						</option>
					</select>
				</label>
				<label class="flex flex-col gap-1">
					<span class="text-xs font-semibold text-gray-700">{{ __("Nominal DP") }}</span>
					<input
						v-model.number="nominal"
						data-test="dp-nominal"
						type="number"
						min="0"
						step="1000"
						inputmode="numeric"
						class="h-10 rounded border border-gray-300 px-2 text-end"
						:disabled="saving"
					/>
				</label>

				<template v-if="isTransfer">
					<label class="flex flex-col gap-1">
						<span class="text-xs font-semibold text-gray-700">{{ __("Nama pengirim") }}</span>
						<input
							v-model="pengirim"
							data-test="dp-pengirim"
							type="text"
							class="h-10 rounded border border-gray-300 px-2"
						/>
					</label>
					<label class="flex flex-col gap-1">
						<span class="text-xs font-semibold text-gray-700">{{
							__("No. referensi (opsional)")
						}}</span>
						<input v-model="referensi" type="text" class="h-10 rounded border border-gray-300 px-2" />
					</label>
					<ReferensiDobelPeringatan v-if="dobel" :peringatan="dobel" @lanjut="lanjutDobel" @ganti="dobel = null" />
				</template>

				<DpSplitInput
					v-if="orders.length > 1 && total > 0"
					v-model="split"
					:groups="groups"
					:total="total"
					:format="formatCurrency"
					:disabled="saving"
				/>
				<p
					v-else-if="orders.length === 1 && total > 0"
					class="rounded-lg border border-gray-200 bg-gray-50 px-2.5 py-1.5 text-xs text-gray-700"
				>
					{{ __("DP seluruhnya masuk ke Sales Order {0}.", [label(orders[0])]) }}
				</p>

				<p v-if="blockReason" data-test="dp-blok" class="text-xs font-medium text-red-600">
					{{ blockReason }}
				</p>
				<p v-if="error" class="text-xs text-red-700 bg-red-50 border border-red-200 rounded px-2 py-1.5">
					{{ error }}
				</p>
				<div class="flex justify-end">
					<Button
						variant="solid"
						size="lg"
						:loading="saving"
						:disabled="Boolean(blockReason)"
						@click="simpan"
					>
						{{ __("Simpan DP") }}
					</Button>
				</div>
			</div>
		</template>
	</Dialog>
</template>

<script setup>
import { call } from "@/utils/apiWrapper";
import { formatCurrency as formatCurrencyUtil } from "@/utils/currency";
import { useToast } from "@/composables/useToast";
import { dpSplitProblems } from "@/utils/dpSplit";
import { Button, Dialog } from "frappe-ui";
import { computed, ref, watch } from "vue";
import DpSplitInput from "@/components/sale/DpSplitInput.vue";
import ReferensiDobelPeringatan from "@/components/sale/ReferensiDobelPeringatan.vue";
import { normalisasiReferensi, payloadDobel, periksaReferensi } from "@/utils/referensiDobel";

/**
 * Tambah DP: more down payment on the orders of one Sales Order group (nextend
 * POS Terpadu PT/CV, plan 2026-11-29 D12). One mode of payment; split over the
 * PT and CV orders as at checkout. The server checks it all again.
 */
const props = defineProps({
	modelValue: Boolean,
	/** get_pesanan_grup: orders carry ruang_dp, abbr and is_pkp */
	grup: { type: Object, default: null },
	posProfile: { type: String, default: "" },
	currency: { type: String, default: "IDR" },
});
// "menunggu": DP paid by a mode treasury must check stays a draft (nextend.cek_bayar).
const emit = defineEmits(["update:modelValue", "saved", "menunggu"]);
const show = computed({
	get: () => props.modelValue,
	set: (v) => emit("update:modelValue", v),
});
const { showError, showSuccess } = useToast();

const methods = ref([]);
const transferModes = ref([]);
const mode = ref("");
const nominal = ref(null);
const pengirim = ref("");
const referensi = ref("");
const dobel = ref(null);
const dobelOk = ref(null);
watch(referensi, () => (dobel.value = null));
const split = ref({});
const saving = ref(false);
const error = ref("");

const formatCurrency = (value) => formatCurrencyUtil(Number(value || 0), props.currency);
const label = (order) => order.abbr || order.company;
const orders = computed(() => (props.grup?.orders || []).filter((o) => Number(o.ruang_dp) > 0));
const groups = computed(() =>
	orders.value.map((o) => ({
		company: o.company,
		abbr: o.abbr,
		is_pkp: o.is_pkp,
		sisa: Number(o.ruang_dp),
	}))
);
const ruang = computed(() => orders.value.reduce((sum, o) => sum + Number(o.ruang_dp || 0), 0));
const total = computed(() => Number(nominal.value) || 0);
const isTransfer = computed(() => transferModes.value.includes(mode.value));

// Why the down payment cannot be saved yet, worded for the customer (plan 2026-11-29 D17)
const blockReason = computed(() => {
	if (!orders.value.length) return __("Tidak ada sisa pesanan yang belum dikirim untuk diberi DP.");
	if (!mode.value) return __("Pilih metode bayar.");
	if (total.value <= 0) return __("Isi nominal DP.");
	if (total.value > ruang.value + 0.005)
		return __("DP {0} melebihi sisa pesanan yang belum dikirim {1}.", [
			formatCurrency(total.value),
			formatCurrency(ruang.value),
		]);
	if (isTransfer.value && !pengirim.value.trim()) return __("Isi nama pengirim transfer.");
	if (orders.value.length > 1) {
		const problems = dpSplitProblems(total.value, split.value, groups.value, formatCurrency);
		return problems.total || Object.values(problems.rows)[0] || "";
	}
	return "";
});

watch(show, async (open) => {
	if (!open) return;
	nominal.value = null;
	pengirim.value = "";
	referensi.value = "";
	dobel.value = null;
	dobelOk.value = null;
	split.value = {};
	error.value = "";
	try {
		const [list, setup] = await Promise.all([
			call("pos_next.api.pos_profile.get_payment_methods", { pos_profile: props.posProfile }),
			call("nextend.treasury.transfer.get_kasir_setup", { pos_profile: props.posProfile }),
		]);
		methods.value = list || [];
		transferModes.value = setup?.modes || [];
		mode.value = (methods.value.find((m) => m.default) || methods.value[0])?.mode_of_payment || "";
	} catch (err) {
		error.value = err.message || __("Metode bayar tidak dapat dimuat.");
	}
});

function lanjutDobel(catatan) {
	dobelOk.value = { ref: normalisasiReferensi(referensi.value), catatan };
	dobel.value = null;
	simpan();
}

async function simpan() {
	if (blockReason.value || saving.value) return;
	saving.value = true;
	error.value = "";
	try {
		if (isTransfer.value) {
			dobel.value = await periksaReferensi(call, {
				mode: mode.value,
				referensi: referensi.value,
				terkonfirmasi: dobelOk.value,
			});
			if (dobel.value) return;
		}
		const result = await call("nextend.penjualan_grup.api.tambah_dp", {
			kode_grup: props.grup.kode_grup,
			payments: [{ mode_of_payment: mode.value, amount: total.value }],
			pos_profile: props.posProfile,
			dp_split: orders.value.length > 1 ? JSON.stringify(split.value) : null,
			change_amount: 0,
			transfer: isTransfer.value
				? JSON.stringify({
						nextend_transfer_pengirim: pengirim.value.trim(),
						nextend_transfer_referensi: referensi.value.trim(),
						...payloadDobel(dobelOk.value, referensi.value),
					})
				: null,
		});
		if (result?.menunggu_cek) {
			showSuccess(__("DP {0} tersimpan. Menunggu treasury mengecek transfernya.", [formatCurrency(total.value)]));
			emit("saved");
			emit("menunggu", result);
			show.value = false;
			return;
		}
		showSuccess(__("DP {0} tersimpan.", [formatCurrency(total.value)]));
		emit("saved");
		show.value = false;
	} catch (err) {
		error.value = err.message || __("DP gagal disimpan.");
		showError(error.value);
	} finally {
		saving.value = false;
	}
}
</script>
