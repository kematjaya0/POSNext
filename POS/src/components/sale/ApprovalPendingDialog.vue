<template>
	<Dialog v-model="show" :options="{ size: 'lg' }">
		<template #body>
			<div class="p-6">
				<div class="flex items-start gap-4">
					<div
						:class="[
							'flex h-12 w-12 shrink-0 items-center justify-center rounded-full',
								rejected ? 'bg-red-100' : approved ? 'bg-green-100' : 'bg-amber-100',
						]"
					>
						<FeatherIcon
							:name="rejected ? 'x-circle' : approved ? 'check-circle' : 'clock'"
							:class="['h-6 w-6', rejected ? 'text-red-600' : approved ? 'text-green-700' : 'text-amber-600']"
						/>
					</div>

					<div class="min-w-0 flex-1">
						<h3 class="text-lg font-semibold text-gray-900">
							{{ rejected ? __("Approval Ditolak") : approved ? __("Approval Selesai") : __("Menunggu Approval") }}
						</h3>

						<p class="mt-1 text-base text-gray-600">
							{{ headline }}
						</p>

						<div
							v-if="peringatanSerupa"
							class="mt-4 rounded-lg border border-amber-300 bg-amber-50 p-3 text-base text-amber-900"
							role="alert"
							data-test="nota-serupa"
						>
							{{ peringatanSerupa }}
						</div>

						<div class="mt-4 space-y-2 rounded-lg bg-gray-50 p-3 text-base">
							<div class="flex justify-between gap-4">
								<span class="text-gray-500">{{ __("Nomor Draft") }}</span>
								<span class="font-medium text-gray-900">{{ info.name }}</span>
							</div>
							<div
								v-for="line in info.lines || []"
								:key="line.item_code"
								class="flex justify-between gap-4"
							>
								<span class="text-gray-500 truncate">{{
									line.item_name || line.item_code
								}}</span>
								<span class="font-medium text-gray-900 text-end">
									{{ approvalReasonLabel(line.reason) }}
									<span
										v-if="otherBranchNote(line)"
										class="block text-sm font-normal text-gray-600"
										>{{ otherBranchNote(line) }}</span
									>
								</span>
							</div>
							<div v-if="!rejected && info.pending_role" class="flex justify-between gap-4">
								<span class="text-gray-500">{{ __("Menunggu") }}</span>
								<span class="font-medium text-gray-900">{{ info.pending_role }}</span>
							</div>
							<div v-if="!rejected && !approved && info.required_role" class="flex justify-between gap-4">
								<span class="text-gray-500">{{ __("Sampai Dengan") }}</span>
								<span class="font-medium text-gray-900">{{ info.required_role }}</span>
							</div>
							<div v-if="rejected && info.rejection_reason" class="flex justify-between gap-4">
								<span class="text-gray-500">{{ __("Alasan") }}</span>
								<span class="font-medium text-red-600">{{ info.rejection_reason }}</span>
							</div>
						</div>

						<p v-if="!approved" class="mt-4 text-sm text-gray-500">
							{{
								rejected
									? __(
											"Buat ulang transaksi dengan harga atau gudang yang sesuai, atau hubungi atasan yang menolak."
									  )
									: __(
										"Nota tersimpan di Transaksi belum selesai, tanpa batas waktu. Struk bisa dicetak setelah disetujui."
									  )
							}}
						</p>
					</div>
				</div>

				<div class="mt-6 flex flex-wrap justify-end gap-2">
					<Button
						v-if="!approved"
						theme="red"
						variant="subtle"
						:class="TOMBOL"
						:loading="cancelling"
						@click="cancelTransaction"
					>
						{{ __("Batalkan Transaksi") }}
					</Button>
					<Button v-if="bisaDaftar" variant="subtle" :class="TOMBOL" @click="emit('open-list')">
						{{ __("Lihat daftar") }}
					</Button>
					<Button
						v-if="!rejected"
						:class="TOMBOL"
						:loading="checking"
						variant="subtle"
						@click="checkStatus"
					>
						{{ __("Cek Status") }}
					</Button>
					<Button variant="solid" :class="TOMBOL" @click="close">
						{{ __("Mengerti") }}
					</Button>
				</div>
			</div>
		</template>
	</Dialog>
</template>

<script setup>
/**
 * Ditampilkan ketika penjualan di bawah HPP (atau HPP-nya belum diketahui,
 * atau margin barang dengan add on di bawah minimum)
 * ditahan oleh approval berjenjang (lihat nextend/sales_approval).
 *
 * Kasir TIDAK boleh melihat dialog sukses atau mencetak struk di sini:
 * invoice masih draft, stok belum keluar, dan pembayaran belum tercatat
 * sebagai transaksi selesai.
 */
import { confirmAction } from "@/composables/useConfirm";
import { computed, ref } from "vue";
import { Dialog, Button, FeatherIcon, createResource } from "frappe-ui";
import { formatCurrency } from "@/utils/currency";
import { approvalReasonLabel, otherBranchNote } from "@/utils/salesApproval";

const props = defineProps({
	modelValue: { type: Boolean, default: false },
	info: { type: Object, default: () => ({}) },
	/** The cashier has a list of unfinished sales to open (not an SPG or Kepala Toko). */
	bisaDaftar: { type: Boolean, default: false },
});

const emit = defineEmits(["update:modelValue", "status-checked", "cancelled", "open-list"]);
const TOMBOL = "min-h-[44px] sm:min-h-0";

const checking = ref(false);
const cancelling = ref(false);

const show = computed({
	get: () => props.modelValue,
	set: (value) => emit("update:modelValue", value),
});

const rejected = computed(() => Boolean(props.info?.approval_rejected));
const approved = computed(() => props.info?.approval_status === "Approved");

// Nota lain yang persis sama hari ini (nextend.sales_approval.nota_serupa): hanya
// peringatan, selagi kasir masih bisa membatalkan.
const peringatanSerupa = computed(() => {
	const rows = props.info?.nota_serupa || [];
	if (!rows.length || approved.value || rejected.value) return "";
	const daftar = rows
		.map((row) =>
			__("{0} pukul {1}, {2}, {3}", [
				row.name,
				row.jam,
				formatCurrency(Number(row.grand_total) || 0, "IDR"),
				row.status,
			])
		)
		.join("; ");
	return __(
		"Pelanggan ini sudah punya nota yang sama hari ini: {0}. Bila ini transaksi yang sama, tekan Batalkan Transaksi. Bila memang belanja lagi, lanjutkan.",
		[daftar]
	);
});

const headline = computed(() => {
	if (rejected.value) {
		return __("Penjualan ini ditolak dan tidak bisa diselesaikan apa adanya.");
	}
	if (props.info.release_message) return props.info.release_message;
	if (approved.value) return __("Dokumen masih tersimpan sebagai draft.");
	const reasons = new Set((props.info?.lines || []).map((line) => line.reason));
	if (reasons.size === 1 && reasons.has("hpp_unknown")) {
		return __(
			"HPP sebagian barang belum diketahui (stok tanpa lot pembelian), jadi transaksi perlu persetujuan atasan."
		);
	}
	if (reasons.size === 1 && reasons.has("below_hpp")) {
		return __("Harga jual di bawah HPP, jadi transaksi perlu persetujuan atasan.");
	}
	if (reasons.size === 1 && reasons.has("low_margin")) {
		return __("Margin barang di bawah batas minimum, jadi transaksi perlu persetujuan atasan.");
	}
	if (reasons.size === 1 && reasons.has("other_branch")) {
		return __(
			"Barang diambil dari cabang lain padahal stok cabang sendiri masih cukup, jadi transaksi perlu persetujuan Kepala Toko."
		);
	}
	return __(
		"Ada barang yang dijual di bawah HPP, bermargin di bawah minimum, atau HPP-nya belum diketahui, jadi transaksi perlu persetujuan atasan."
	);
});

const statusResource = createResource({
	url: "nextend.sales_approval.pos_next_bridge.get_pos_approval_status",
	auto: false,
});

const cancelResource = createResource({
	url: "nextend.sales_approval.pos_next_bridge.cancel_held_transaction",
	auto: false,
});

/**
 * Walking away from this dialog would otherwise strand the draft in the
 * approval queue forever — the customer has left, but an approver still sees
 * a decision to make on a sale that is never going to happen.
 */
async function cancelTransaction() {
	if (!props.info?.name) return;

	const confirmed = await confirmAction({
		title: __("Batalkan transaksi {0}? Draft dan permintaan approval-nya akan dihapus.", [
			props.info.name,
		]),
		danger: true,
	});
	if (!confirmed) return;

	cancelling.value = true;
	try {
		const result = await cancelResource.submit({
			invoice_name: props.info.name,
			doctype: props.info.doctype || "Sales Invoice",
		});
		// A message means money is already recorded (transfer, paid Sales Order).
		emit("cancelled", props.info.name, (result?.message || result)?.message);
		close();
	} finally {
		cancelling.value = false;
	}
}

async function checkStatus() {
	if (!props.info?.name) return;

	checking.value = true;
	try {
		const info = props.info;
		const status = await statusResource.submit({
			invoice_name: info.name,
			doctype: info.doctype || "Sales Invoice",
		});
		if (props.info.name === info.name) emit("status-checked", status?.message || status);
	} finally {
		checking.value = false;
	}
}

function close() {
	show.value = false;
}
</script>
