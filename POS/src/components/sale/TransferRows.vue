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
				>
					<template #actions>
						<span class="flex shrink-0 items-center gap-1.5">
							<button
								v-if="accountOf(row)?.nomor"
								type="button"
								class="inline-flex h-10 items-center gap-1.5 rounded-md border border-gray-300 bg-white px-3 text-sm font-medium text-gray-800"
								data-test="transfer-copy"
								@click="copy(accountOf(row).nomor)"
							>
								<svg class="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
									<rect x="9" y="9" width="13" height="13" rx="2" />
									<path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
								</svg>
								{{ copied === row.id ? __("Tersalin") : __("Salin") }}
							</button>
							<button
								type="button"
								class="inline-flex h-10 items-center gap-1.5 rounded-md border border-red-300 bg-white px-3 text-sm font-medium text-red-700"
								data-test="transfer-remove"
								@click="$emit('remove', row.id)"
							>
								<svg class="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
									<path d="M3 6h18M8 6V4a1 1 0 0 1 1-1h6a1 1 0 0 1 1 1v2m3 0-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6" />
								</svg>
								{{ __("Hapus") }}
							</button>
						</span>
					</template>
				</TransferDestination>
				<p v-if="viewOf(row)?.notaText" class="m-0 text-sm font-medium text-gray-800" data-test="transfer-nota">
					{{ viewOf(row).notaText }}
				</p>
				<p
					v-for="(tag, i) in viewOf(row)?.tags || []"
					:key="i"
					class="m-0 rounded-md border border-amber-300 bg-amber-50 p-2 text-sm text-amber-950"
					data-test="transfer-arah"
				>
					{{ tag.text }}
				</p>
				<div class="grid grid-cols-1 gap-2 sm:grid-cols-[minmax(10rem,13rem)_1fr]">
					<label class="flex flex-col gap-0.5 text-xs text-gray-700">
						{{ __("Jumlah transfer") }}
						<span class="relative block">
							<span class="pointer-events-none absolute inset-y-0 start-2 flex items-center text-sm text-gray-500">Rp</span>
							<input
								:value="row.amount"
								type="number"
								min="0"
								inputmode="numeric"
								class="h-11 w-full rounded border border-gray-300 ps-8 pe-2 text-end text-base tabular-nums [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none"
								data-test="transfer-row-amount"
								@change="$emit('amount', row.id, Number($event.target.value))"
							/>
						</span>
					</label>
					<label class="flex flex-col gap-0.5 text-xs text-gray-700">
						{{ __("Nama pemilik rekening") }}
						<input
							:value="row.pengirim"
							type="text"
							class="h-11 rounded border border-gray-300 px-2 text-sm"
							:placeholder="senderLabel"
							@input="$emit('field', row.id, 'pengirim', $event.target.value)"
						/>
					</label>
				</div>
				<div class="grid grid-cols-2 gap-2">
					<label class="flex flex-col gap-0.5 text-xs text-gray-700">
						{{ __("Tanggal transfer") }}
						<input
							:value="row.tanggal"
							type="date"
							class="h-11 rounded border border-gray-300 px-2 text-sm"
							@input="$emit('field', row.id, 'tanggal', $event.target.value)"
						/>
					</label>
					<label class="flex flex-col gap-0.5 text-xs text-gray-700">
						{{ __("Jam transfer") }}
						<input
							:value="row.jam"
							type="time"
							class="h-11 rounded border border-gray-300 px-2 text-sm"
							@input="$emit('field', row.id, 'jam', $event.target.value)"
						/>
					</label>
				</div>
				<TransferProofInput
					:file-url="row.bukti"
					:uploading="row.uploading"
					:disabled="isOffline"
					@pick="$emit('proof', row.id, $event)"
				/>
				<p
					v-if="excess > 0 && !views.some((view) => view.tags.length)"
					class="m-0 rounded-md border border-amber-300 bg-amber-50 p-2 text-sm text-amber-950"
					data-test="transfer-kembalian"
				>
					{{ __("Kelebihan {0} dikembalikan ke pelanggan sebagai kembalian tunai dari laci.", [formatCurrencyId(excess, currency)]) }}
				</p>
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
	</section>
</template>

<script setup>
import { ref } from "vue";
import TransferDestination from "@/components/sale/TransferDestination.vue";
import TransferProofInput from "@/components/sale/TransferProofInput.vue";
import { formatCurrencyId } from "@/utils/currency";

const props = defineProps({
	rows: { type: Array, required: true },
	/** Per row (id "t:<row>"): which nota it pays and where the money goes */
	views: { type: Array, default: () => [] },
	/** Receiving accounts: {mode: {company: {bank, nomor, atas_nama}}} */
	accounts: { type: Object, default: () => ({}) },
	addable: { type: Array, default: () => [] },
	currency: String,
	excess: { type: Number, default: 0 },
	isOffline: Boolean,
	cashFirst: Boolean,
	senderLabel: { type: String, default: "" },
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

const viewOf = (row) => props.views.find((view) => view.id === `t:${row.id}`);
</script>
