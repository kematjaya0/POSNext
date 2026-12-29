<template>
	<div :class="['ptf', phone ? 'ptf--phone' : '']" data-test="transaksi-fields">
		<div v-if="isSalesOrder" class="ptf__field" :class="{ 'ptf__field--bad': dateError }">
			<label class="ptf__label" for="ptf-delivery-date">{{ __("Tanggal pengiriman") }}</label>
			<input
				id="ptf-delivery-date"
				type="date"
				class="ptf__input"
				data-test="delivery-date"
				:value="deliveryDate"
				:min="readonly ? undefined : min"
				:readonly="readonly"
				:aria-invalid="Boolean(dateError)"
				aria-describedby="ptf-delivery-date-help"
				@input="$emit('update:deliveryDate', $event.target.value)"
			/>
			<p
				id="ptf-delivery-date-help"
				:class="['ptf__help', dateError ? 'ptf__help--bad' : '']"
				data-test="delivery-date-help"
			>
				{{ readonly ? __("Diisi saat Sales Order dibuat.") : dateError || dateHelp }}
			</p>
		</div>
		<div class="ptf__field" :class="{ 'ptf__field--bad': poError }">
			<label class="ptf__label" for="ptf-po-no">
				{{ __("No. PO customer") }}
				<span class="ptf__opt">{{ __("opsional") }}</span>
			</label>
			<input
				id="ptf-po-no"
				type="text"
				class="ptf__input"
				data-test="po-no"
				autocomplete="off"
				:value="poNo"
				:readonly="readonly"
				:placeholder="
					readonly ? __('Tidak ada No. PO') : __('Kosongkan bila customer tidak memberi PO')
				"
				:aria-invalid="Boolean(poError)"
				aria-describedby="ptf-po-no-help"
				@input="$emit('update:poNo', $event.target.value)"
			/>
			<p
				id="ptf-po-no-help"
				:class="['ptf__help', poError ? 'ptf__help--bad' : '']"
				data-test="po-no-help"
			>
				{{
					readonly
						? __("Diisi saat Sales Order dibuat.")
						: poError || __("Nomor PO dari customer, tercetak di pesanan dan nota.")
				}}
			</p>
		</div>
	</div>
</template>

<script setup>
import { computed } from "vue";
import { tanggalPanjang } from "@/utils/tanggal";

const props = defineProps({
	isSalesOrder: { type: Boolean, default: false },
	/** A saved Sales Order: date and PO number cannot be changed at payment */
	readonly: Boolean,
	deliveryDate: { type: String, default: "" },
	poNo: { type: String, default: "" },
	min: { type: String, default: "" },
	dateError: { type: String, default: "" },
	poError: { type: String, default: "" },
	phone: { type: Boolean, default: false },
});
defineEmits(["update:deliveryDate", "update:poNo"]);

const dateHelp = computed(() => {
	const long = tanggalPanjang(props.deliveryDate);
	return long || __("Pilih tanggal barang dikirim ke customer.");
});
</script>

<style scoped>
.ptf {
	--ink: #1f272e;
	--muted: #6b7785;
	--line: #c8d0d8;
	--accent: #2383e2;
	--ring: rgba(35, 131, 226, 0.25);
	--bad: #d32f2f;
	display: flex;
	flex-direction: column;
	gap: 14px;
	padding: 12px;
	border: 1px solid #e3e7eb;
	border-radius: 10px;
	background: #fff;
}
.ptf--phone {
	--ink: #36414c;
	--muted: #5f6b78;
	--line: #d6dae0;
	--accent: #dc4c31;
	--ring: rgba(220, 76, 49, 0.22);
	border-color: #eceef1;
}
.ptf__field {
	display: flex;
	flex-direction: column;
	gap: 4px;
}
.ptf__label {
	font-size: 13px;
	font-weight: 600;
	color: var(--ink);
}
.ptf__opt {
	margin-left: 4px;
	font-size: 12px;
	font-weight: 400;
	color: var(--muted);
}
.ptf__input[readonly] {
	background: #f3f4f6;
}
.ptf__input {
	box-sizing: border-box;
	width: 100%;
	min-height: 44px;
	padding: 0 12px;
	border: 1.5px solid var(--line);
	border-radius: 8px;
	background: #fff;
	font-size: 16px;
	color: var(--ink);
	transition: border-color 0.15s, box-shadow 0.15s;
}
.ptf__input::placeholder {
	color: #9aa4af;
}
.ptf__input:hover {
	border-color: #9aa4af;
}
.ptf__input:focus {
	outline: none;
	border-color: var(--accent);
	box-shadow: 0 0 0 3px var(--ring);
}
.ptf__field--bad .ptf__input {
	border-color: var(--bad);
	background: #fff8f7;
}
.ptf__field--bad .ptf__input:focus {
	box-shadow: 0 0 0 3px rgba(211, 47, 47, 0.2);
}
.ptf__help {
	margin: 0;
	min-height: 16px;
	font-size: 12.5px;
	line-height: 1.35;
	color: var(--muted);
}
.ptf__help--bad {
	font-weight: 600;
	color: var(--bad);
}
</style>
