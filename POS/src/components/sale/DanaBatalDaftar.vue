<template>
	<div class="overflow-hidden rounded-lg border border-gray-200" data-test="daftar-dana-batal">
		<div v-if="loading && !items.length" class="px-4 py-8 text-center text-sm text-gray-500">{{ __("Memuat...") }}</div>
		<div v-else-if="!items.length" class="px-4 py-8 text-center text-sm text-gray-500" data-test="kosong">
			{{ __("Tidak ada uang transaksi batal yang menunggu keputusan Anda.") }}
		</div>
		<ul v-else class="divide-y divide-gray-100">
			<li v-for="doc in items" :key="doc.name" class="flex flex-col gap-2 px-3 py-3" :data-test="`dana-${doc.name}`">
				<div class="flex flex-wrap items-start gap-x-4 gap-y-1">
					<div class="min-w-[10rem] flex-1">
						<div class="font-semibold text-gray-900">
							{{ doc.customer_name }}
							<span class="ms-1 rounded bg-gray-100 px-1.5 py-0.5 text-xs font-normal text-gray-600">{{ doc.cabang }}</span>
						</div>
						<div class="text-xs text-gray-500">{{ doc.kasir }} · {{ waktu(doc.creation) }} · {{ doc.asal }}</div>
					</div>
					<div class="text-end font-semibold text-gray-900">{{ uang(doc.total) }}</div>
				</div>
				<p class="text-sm text-gray-700">
					{{
						__(
							"Kasir membatalkan transaksi ini setelah treasury menerima transfernya. Uangnya sudah tercatat sebagai uang muka pelanggan; pilih apakah dikembalikan atau dititip."
						)
					}}
				</p>
				<p v-if="doc.keterangan" class="text-xs text-gray-500" data-test="keterangan">{{ doc.keterangan }}</p>
				<ul class="rounded-md bg-gray-50 px-3 py-2 text-xs text-gray-700">
					<li v-for="row in doc.uang" :key="row.payment_entry" class="flex gap-2">
						<span class="rounded bg-gray-100 px-1.5 leading-5 text-gray-600">{{ row.company }}</span>
						<span class="flex-1 truncate">{{ row.mode_of_payment }}</span>
						<span class="font-medium">{{ uang(row.amount) }}</span>
					</li>
				</ul>
				<PilihanDana v-model="pilihan[doc.name]" :nominal="uang(doc.total)" :name="`dana-${doc.name}`" />
				<div class="flex flex-wrap items-center justify-end gap-3">
					<span v-if="!pilihan[doc.name]" class="text-xs text-amber-700" data-test="alasan-nonaktif">
						{{ __("Pilih dulu uang pelanggan dikembalikan atau dititip.") }}
					</span>
					<Button
						variant="solid"
						theme="blue"
						:loading="acting === doc.name"
						:disabled="!pilihan[doc.name]"
						data-test="simpan"
						@click="putuskan(doc)"
					>
						{{ __("Simpan Keputusan") }}
					</Button>
				</div>
			</li>
		</ul>
	</div>
</template>

<script setup>
/**
 * Kotak Persetujuan: money of sales the cashier cancelled after treasury accepted the
 * transfer (nextend.dana_batal). The store head chooses refund or the customer's balance.
 */
import { call } from "@/utils/apiWrapper";
import { formatRupiah } from "@/utils/angkaId";
import { Button } from "frappe-ui";
import { reactive, ref } from "vue";
import PilihanDana from "./PilihanDana.vue";

defineProps({ items: { type: Array, default: () => [] }, loading: Boolean });
const emit = defineEmits(["done", "error"]);

const acting = ref("");
const pilihan = reactive({});

const uang = formatRupiah;
const waktu = (value) =>
	value ? new Date(value).toLocaleString("id-ID", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }) : "";
const pesanDari = (err) => err?.messages?.join("\n") || err?.message || String(err);

async function putuskan(doc) {
	acting.value = doc.name;
	try {
		await call("nextend.dana_batal.putuskan", { asal: doc.asal, perlakuan: pilihan[doc.name] });
		emit("done", {
			message:
				pilihan[doc.name] === "Dititip"
					? __("Uang {0} dititip sebagai saldo pelanggan.", [uang(doc.total)])
					: __("Uang {0} akan dikembalikan bagian keuangan ke pelanggan.", [uang(doc.total)]),
		});
	} catch (err) {
		emit("error", pesanDari(err));
	} finally {
		acting.value = "";
	}
}
</script>
