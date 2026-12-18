<template>
	<section data-test="transfer-form" class="space-y-2 border-t border-gray-200 bg-gray-50 p-2">
		<h3 class="text-sm font-semibold text-gray-900">{{ __("Transfer") }}</h3>
		<p v-if="cashFirst" class="text-xs text-gray-700">
			{{ __("Tunai dialokasikan ke CV lebih dulu. Transfer membayar bagian tagihan yang masih tersisa.") }}
		</p>
		<p v-if="rows.length > 1" class="text-xs text-gray-700" data-test="transfer-hint">
			{{ __("Customer transfer semuanya ke satu rekening? Ubah jumlah di rekening itu, lalu kosongkan jumlah rekening lainnya.") }}
		</p>
		<div class="grid gap-2">
			<div
				v-for="row in rows"
				:key="row.id"
				class="space-y-2 rounded-lg border border-gray-200 bg-white p-2"
				data-test="transfer-row"
			>
				<TransferDestination
					:company="row.company"
					:account="accountOf(row)"
					:amount="row.amount"
					:currency="currency"
				/>
				<div class="grid grid-cols-1 gap-2 sm:grid-cols-[11rem_1fr] sm:items-end">
					<label class="flex flex-col gap-0.5 text-xs text-gray-700">
						{{ __("Jumlah transfer") }}
						<input
							:value="row.amount"
							type="number"
							min="0"
							inputmode="numeric"
							class="h-11 rounded border border-gray-300 px-2 text-base tabular-nums"
							data-test="transfer-row-amount"
							@change="$emit('amount', row.id, Number($event.target.value))"
						/>
					</label>
					<div class="flex flex-wrap items-center gap-2 sm:justify-end">
						<button
							v-if="accountOf(row)?.nomor"
							type="button"
							class="h-11 rounded border border-gray-300 bg-white px-3 text-sm font-medium"
							data-test="transfer-copy"
							@click="copy(accountOf(row).nomor)"
						>
							{{ copied === row.id ? __("Tersalin") : __("Salin no. rekening") }}
						</button>
						<button
							type="button"
							class="h-11 rounded border border-red-300 bg-white px-3 text-sm font-medium text-red-700"
							data-test="transfer-remove"
							@click="$emit('remove', row.id)"
						>
							{{ __("Hapus") }}
						</button>
					</div>
				</div>
				<div class="grid grid-cols-1 gap-2 sm:grid-cols-2">
					<label class="flex flex-col gap-0.5 text-xs text-gray-700">
						{{ __("Nama pengirim") }}
						<input
							:value="row.pengirim"
							type="text"
							class="h-10 rounded border border-gray-300 px-2 text-sm"
							:placeholder="senderLabel"
							@input="$emit('field', row.id, 'pengirim', $event.target.value)"
						/>
					</label>
					<TransferProofInput
						:file-url="row.bukti"
						:uploading="row.uploading"
						:disabled="isOffline"
						@pick="$emit('proof', row.id, $event)"
					/>
				</div>
				<label
					v-if="excess > 0"
					class="flex min-h-11 items-start gap-2 rounded-md border border-amber-300 bg-amber-50 p-2 text-sm text-amber-950"
					data-test="transfer-kembalian"
				>
					<input
						type="checkbox"
						class="mt-1 h-5 w-5"
						:checked="row.kembalian"
						@change="$emit('field', row.id, 'kembalian', $event.target.checked)"
					/>
					<span>
						{{ __("Saya memberi kembalian tunai {0} ke customer", [formatCurrency(excess, currency)]) }}
						<small class="block text-xs text-amber-900">
							{{
								walkIn
									? __("Wajib dicentang untuk pelanggan umum: kelebihan transfer tidak bisa disimpan sebagai saldo.")
									: __("Bila tidak dicentang, kelebihan transfer menjadi saldo kredit customer.")
							}}
						</small>
					</span>
				</label>
			</div>
		</div>
		<div class="flex flex-wrap items-center gap-2">
			<button
				v-for="company in addable"
				:key="company"
				type="button"
				class="h-11 rounded border border-dashed border-gray-400 bg-white px-3 text-sm font-medium text-gray-800"
				data-test="transfer-add"
				@click="$emit('add', company)"
			>
				{{ __("+ Tambah transfer ke {0}", [company]) }}
			</button>
		</div>
		<p v-if="problem" class="rounded-md border border-red-300 bg-red-50 p-2 text-sm font-medium text-red-800" data-test="transfer-problem">
			{{ problem }}
		</p>
	</section>
</template>

<script setup>
import { ref } from "vue";
import TransferDestination from "@/components/sale/TransferDestination.vue";
import TransferProofInput from "@/components/sale/TransferProofInput.vue";
import { formatCurrency } from "@/utils/currency";

const props = defineProps({
	rows: { type: Array, required: true },
	/** Receiving accounts: {mode: {company: {bank, nomor, atas_nama}}} */
	accounts: { type: Object, default: () => ({}) },
	addable: { type: Array, default: () => [] },
	currency: String,
	excess: { type: Number, default: 0 },
	walkIn: Boolean,
	isOffline: Boolean,
	cashFirst: Boolean,
	senderLabel: { type: String, default: "" },
	problem: { type: String, default: "" },
});
defineEmits(["amount", "remove", "add", "proof", "field"]);

const copied = ref(null);

function accountOf(row) {
	return props.accounts?.[row.mode]?.[row.company] || null;
}

async function copy(text) {
	try {
		await navigator.clipboard.writeText(String(text));
		const row = props.rows.find((r) => accountOf(r)?.nomor === text);
		copied.value = row?.id ?? null;
		setTimeout(() => (copied.value = null), 1500);
	} catch {
		copied.value = null;
	}
}
</script>
