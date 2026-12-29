<template>
	<div class="overflow-x-auto rounded-lg border border-gray-200" data-test="daftar-approval">
		<div v-if="loading && !items.length" class="px-4 py-8 text-center text-sm text-gray-500">
			{{ __("Memuat...") }}
		</div>
		<div v-else-if="!items.length" class="px-4 py-8 text-center text-sm text-gray-500" data-test="kosong">
			{{ __("Tidak ada penjualan yang menunggu persetujuan Anda.") }}
		</div>
		<table v-else class="w-full text-sm">
			<thead class="bg-gray-50 text-xs text-gray-500">
				<tr>
					<th class="px-3 py-2 text-start font-medium">{{ __("Nota") }}</th>
					<th class="px-3 py-2 text-start font-medium">{{ __("Customer & barang") }}</th>
					<th class="px-3 py-2 text-end font-medium">{{ __("Diskon / Total") }}</th>
					<th class="px-3 py-2" />
				</tr>
			</thead>
			<tbody>
				<template v-for="doc in items" :key="doc.name">
					<tr class="border-t border-gray-100 align-top" :data-test="`approval-${doc.name}`">
						<td class="px-3 py-2.5 whitespace-nowrap">
							<div class="font-medium text-gray-900">
								{{ doc.sales_docname }}
								<span class="ms-1 rounded bg-gray-100 px-1.5 py-0.5 text-xs font-normal text-gray-600">
									{{ doc.cabang }}
								</span>
							</div>
							<div class="text-xs text-gray-500">
								{{ waktu(doc.creation) }} · {{ doc.requested_by_name }} ({{ doc.requested_by_role }})
							</div>
							<div v-if="sisaWaktu(doc)" class="text-xs text-orange-600" data-test="sisa-waktu">
								{{ sisaWaktu(doc) }}
							</div>
						</td>
						<td class="min-w-[12rem] px-3 py-2.5">
							<div class="text-gray-900">{{ doc.customer }}</div>
							<div
								v-if="doc.nota_serupa?.length"
								class="my-1 text-xs font-medium text-orange-700"
								data-test="nota-serupa"
							>
								{{ peringatanNotaGanda(doc.nota_serupa) }}
							</div>
							<div v-for="row in doc.item_preview" :key="row.item_code" class="text-xs text-gray-600">
								{{ row.item_name || row.item_code }} · {{ row.qty }} {{ row.uom }}
							</div>
							<div v-if="doc.item_count > doc.item_preview.length" class="text-xs text-gray-400">
								{{ __("+{0} barang lain", [doc.item_count - doc.item_preview.length]) }}
							</div>
						</td>
						<td class="px-3 py-2.5 text-end whitespace-nowrap">
							<div class="font-medium text-red-600">{{ persen(doc.max_discount_percent) }}</div>
							<div class="text-xs text-gray-600">{{ uang(doc.grand_total) }}</div>
						</td>
						<td class="px-3 py-2.5">
							<div v-if="tolak.name !== doc.name" class="flex justify-end gap-2 whitespace-nowrap">
								<Button variant="ghost" :loading="memuatRincian === doc.name" data-test="rincian" @click="bukaRincian(doc)">
									{{ rincian[doc.name] ? __("Tutup") : __("Rincian") }}
								</Button>
								<Button variant="solid" theme="blue" :loading="acting === doc.name" data-test="setujui" @click="setujui(doc)">
									{{ __("Setujui") }}
								</Button>
								<Button variant="subtle" data-test="tolak" @click="Object.assign(tolak, { name: doc.name, alasan: '' })">
									{{ __("Tolak") }}
								</Button>
							</div>
						</td>
					</tr>
					<tr v-if="rincian[doc.name]" class="bg-gray-50/60" data-test="rincian-barang">
						<td colspan="4" class="px-3 py-2.5">
							<table class="w-full text-xs">
								<thead class="text-gray-500">
									<tr>
										<th class="py-1 text-start font-medium">{{ __("Barang") }}</th>
										<th class="py-1 text-end font-medium">{{ __("Qty") }}</th>
										<th class="py-1 text-end font-medium">{{ __("Harga normal") }}</th>
										<th class="py-1 text-end font-medium">{{ __("Harga jual") }}</th>
										<th class="py-1 text-end font-medium">{{ __("Diskon") }}</th>
										<th class="py-1 ps-3 text-start font-medium">{{ __("Keterangan") }}</th>
									</tr>
								</thead>
								<tbody>
									<tr v-for="row in rincian[doc.name]" :key="row.name" class="border-t border-gray-200">
										<td class="py-1 text-gray-900">{{ row.item_name || row.item_code }}</td>
										<td class="py-1 text-end">{{ row.qty }} {{ row.uom }}</td>
										<td class="py-1 text-end">{{ uang(row.sell_price) }}</td>
										<td class="py-1 text-end font-medium">{{ uang(row.rate) }}</td>
										<td class="py-1 text-end" :class="row.discount_percent > 0 ? 'text-red-600' : 'text-gray-500'">
											{{ persen(row.discount_percent) }}
										</td>
										<td class="py-1 ps-3 text-gray-600">{{ row.reason || row.price_list || "" }}</td>
									</tr>
								</tbody>
							</table>
						</td>
					</tr>
					<tr v-if="tolak.name === doc.name" class="bg-red-50/50" data-test="form-tolak">
						<td colspan="4" class="px-3 py-2.5">
							<div class="flex flex-wrap items-center gap-2">
								<input
									v-model="tolak.alasan"
									class="h-9 min-w-[16rem] flex-1 rounded-md border border-gray-300 px-2 text-sm"
									:placeholder="__('Alasan penolakan (wajib, diteruskan ke kasir)')"
									:aria-label="__('Alasan')"
									data-test="alasan"
								/>
								<Button variant="subtle" @click="tolak.name = ''">{{ __("Tidak jadi") }}</Button>
								<Button
									variant="solid"
									theme="red"
									:loading="acting === doc.name"
									:disabled="!tolak.alasan.trim()"
									data-test="konfirmasi-tolak"
									@click="konfirmasiTolak(doc)"
								>
									{{ __("Tolak penjualan") }}
								</Button>
							</div>
						</td>
					</tr>
				</template>
			</tbody>
		</table>
	</div>
</template>

<script setup>
import {
	approvalRincian,
	approvalSetujui,
	approvalSetujuiPesan,
	approvalTolak,
	approvalTolakPesan,
	pesanDari,
} from "@/composables/approvalActions";
import { confirmAction } from "@/composables/useConfirm";
import { formatCurrency } from "@/utils/currency";
import { peringatanNotaGanda } from "@/utils/notaSerupa";
import { Button } from "frappe-ui";
import { reactive, ref } from "vue";

defineProps({
	items: { type: Array, default: () => [] },
	loading: Boolean,
});
// done: { message } setelah keputusan berhasil; error: pesan dari server.
const emit = defineEmits(["done", "error"]);

const acting = ref("");
const memuatRincian = ref("");
const tolak = reactive({ name: "", alasan: "" });
const rincian = reactive({});

function waktu(value) {
	if (!value) return "";
	return new Date(value).toLocaleString("id-ID", {
		day: "numeric",
		month: "short",
		hour: "2-digit",
		minute: "2-digit",
	});
}

// Nota POS hanya ditahan selama masa reservasi; setelahnya tidak bisa disetujui.
function sisaWaktu(doc) {
	if (doc.seconds_left == null) return "";
	const menit = Math.ceil(doc.seconds_left / 60);
	return menit > 0 ? __("Sisa {0} menit", [menit]) : __("Waktu habis");
}

function uang(value) {
	return formatCurrency(Number(value) || 0, "IDR");
}

function persen(value) {
	return `${Math.round((Number(value) || 0) * 100) / 100}%`;
}

async function bukaRincian(doc) {
	if (rincian[doc.name]) {
		delete rincian[doc.name];
		return;
	}
	memuatRincian.value = doc.name;
	try {
		const data = await approvalRincian(doc.name);
		rincian[doc.name] = data?.items || [];
	} catch (err) {
		emit("error", pesanDari(err));
	} finally {
		memuatRincian.value = "";
	}
}

async function aksi(doc, action, message) {
	acting.value = doc.name;
	try {
		const result = await action();
		tolak.name = "";
		delete rincian[doc.name];
		emit("done", { message: message(result) });
	} catch (err) {
		emit("error", pesanDari(err));
	} finally {
		acting.value = "";
	}
}

async function setujui(doc) {
	if (doc.nota_serupa?.length) {
		const message = peringatanNotaGanda(doc.nota_serupa);
		const lanjut = await confirmAction(
			{
				title: __("Tetap setujui?"),
				message,
				confirmLabel: __("Tetap setujui"),
				cancelLabel: __("Kembali"),
				danger: true,
			},
			// Konfirmasi bawaan browser (komputer) hanya punya OK dan Batal.
			`${message}\n\n${__("OK = tetap setujui, Batal = kembali.")}`
		);
		if (!lanjut) return;
	}
	return aksi(doc, () => approvalSetujui(doc.name), (result) => approvalSetujuiPesan(doc, result));
}

function konfirmasiTolak(doc) {
	return aksi(doc, () => approvalTolak(doc.name, tolak.alasan.trim()), () => approvalTolakPesan(doc));
}
</script>
