<template>
	<Dialog v-model="show" :options="{ title: __('Ganti pembayaran'), size: '5xl' }">
		<template #body-content>
			<div
				data-pay-dialog
				data-test="ganti-pembayaran"
				class="ganti-bayar"
				:style="isMobileView ? {} : { height: dialogContentMaxHeight }"
			>
				<div class="ganti-bayar__info" data-test="ganti-info">
					<b>{{ __("Transfer {0} ditolak treasury", [money(info.nominal)]) }}</b>
					<span v-if="info.alasan">{{ __("Alasan: {0}", [info.alasan]) }}</span>
					<span>
						{{ [names.join(" + "), customerName].filter(Boolean).join(" · ") }}
					</span>
				</div>
				<PaymentBayar
					:notas="payRows.notasView.value"
					:rows="payRows.rowsView.value"
					:buttons="payRows.buttons.value"
					:other-methods="payRows.otherMethods.value"
					:panel="panel"
					:prev="null"
					:currency="currency"
					:sender-label="customerName"
					@add="tambah"
					@amount="payRows.setAmount"
					@remove="payRows.remove"
					@proof="unggah"
					@field="payRows.setField"
					@jam="payRows.setJam"
					@quick="payRows.quickCash"
					@pay="simpan"
				/>
			</div>
		</template>
	</Dialog>
</template>

<script setup>
/**
 * Replace one transfer treasury rejected (nextend.cek_bayar.ganti_baris). Same screen as the
 * payment of a sale (PaymentBayar + usePayRows), but only for the amount still owed: the
 * transfers treasury accepted or still checks do not change.
 */
import PaymentBayar from "@/components/sale/PaymentBayar.vue";
import { useCekBayar } from "@/composables/useCekBayar";
import { usePayRows } from "@/composables/usePayRows";
import { useResponsivePayment } from "@/composables/useResponsivePayment";
import { useToast } from "@/composables/useToast";
import { formatRupiah } from "@/utils/angkaId";
import { call } from "@/utils/apiWrapper";
import { cekTreasury, pindahTunai } from "@/utils/payPanel";
import { uploadTransferProof } from "@/utils/transfer";
import { entriesPayload } from "@/utils/transferRows";
import { Dialog } from "frappe-ui";
import { computed, onMounted, ref } from "vue";

const SETUP_KEY = "nextend_transfer_setup"; // cached by PaymentDialog

const props = defineProps({
	modelValue: Boolean,
	/** nextend.cek_bayar.info_ganti */
	info: { type: Object, required: true },
	draft: { type: String, required: true },
	doctype: { type: String, default: "Sales Invoice" },
	names: { type: Array, default: () => [] },
	customerName: { type: String, default: "" },
	methods: { type: Array, default: () => [] },
	posProfile: { type: String, default: "" },
	currency: { type: String, default: "IDR" },
	offline: Boolean,
});
const emit = defineEmits(["update:modelValue", "saved"]);

const show = computed({
	get: () => props.modelValue,
	set: (value) => emit("update:modelValue", value),
});

const { showWarning } = useToast();
const { busy, gantiBaris } = useCekBayar();
const { dialogContentMaxHeight, isMobileView } = useResponsivePayment();

const money = (n) => formatRupiah(Number(n) || 0).replace("Rp ", "Rp");
const isCash = (method) =>
	[method?.account_type, method?.type].some((v) => String(v || "").toLowerCase() === "cash") ||
	/cash|tunai/i.test(method?.mode_of_payment || "");

function readSetup() {
	try {
		return JSON.parse(localStorage.getItem(SETUP_KEY) || "null");
	} catch {
		return null;
	}
}
const setup = ref(readSetup());
onMounted(async () => {
	if (props.offline) return;
	try {
		setup.value = await call("nextend.treasury.transfer.get_kasir_setup", { pos_profile: props.posProfile });
	} catch {
		// keep the cached setup; without one only cash is offered
	}
});

const paymentEntries = ref([]);
const transferRows = ref([]);
const penolakan = ref("");

const payRows = usePayRows({
	groups: computed(() =>
		(props.info.per_company || [])
			.filter((r) => r.kurang > 0)
			.map((r) => ({ company: r.company, amount: r.kurang, is_pkp: r.is_pkp }))
	),
	company: () => props.info.company,
	grandTotal: () => props.info.kurang,
	bills: () => null,
	transferSetup: setup,
	transferRows,
	transferManual: ref(true),
	paymentEntries,
	paymentMethods: computed(() => props.methods),
	customerCredit: ref([]),
	creditEnabled: ref(false),
	walkIn: ref(false),
	oneModeOnly: ref(false),
	hiddenModes: ref([]),
	perluCek: computed(() => setup.value?.perlu_cek ?? setup.value?.modes ?? []),
	pkpCompanies: ref(null),
	customerLabel: computed(() => props.customerName),
	isCash,
	rowDefaults: () => ({ tanggal: setup.value?.today || "" }),
	// Transfer rows are sent as they are, so there are no mode totals to keep in step.
	applyRowsToPayments: () => {},
	upsertEntry(method, amount) {
		const ada = paymentEntries.value.find((e) => e.mode_of_payment === method.mode_of_payment);
		if (ada) ada.amount += amount;
		else paymentEntries.value.push({ mode_of_payment: method.mode_of_payment, amount });
	},
	refuse(text) {
		penolakan.value = text;
		showWarning(text);
	},
	money,
});

function tambah(key, method) {
	penolakan.value = "";
	payRows.add(key, method);
}

async function unggah(rowId, file) {
	const row = transferRows.value.find((r) => `t:${r.id}` === rowId);
	if (!row || props.offline || row.uploading) return;
	row.uploading = true;
	try {
		row.bukti = await uploadTransferProof(file);
	} catch {
		showWarning(__("Bukti transfer gagal diunggah. Coba unggah lagi."));
	} finally {
		row.uploading = false;
	}
}

const panel = computed(() => {
	const alloc = payRows.alloc.value;
	const rows = payRows.rowsView.value;
	const kurang = alloc.totalKurang;
	const cek = cekTreasury(payRows, money);
	const mengunggah = transferRows.value.some((r) => r.uploading);
	const messages = [];
	if (payRows.note.value) messages.push({ tone: "info", text: payRows.note.value });
	if (penolakan.value) messages.push({ tone: "bad", text: penolakan.value });
	if (props.offline) {
		messages.push({ tone: "bad", text: __("POS sedang offline. Tunggu internet kembali untuk mengganti pembayaran.") });
	}
	if (kurang > 0) {
		messages.push({ tone: "bad", text: __("Masih kurang {0}. Tambah cara bayar atau naikkan nominalnya.", [money(kurang)]) });
	} else if (rows.length) {
		messages.push({
			tone: "ok",
			text: cek.length
				? __("Sudah cukup. Transaksi terbit setelah treasury menerima transfer baru ini.")
				: __("Sudah cukup."),
		});
		const tanpaBukti = rows.filter((r) => r.kind === "transfer" && !r.plain && r.amount > 0 && !r.bukti).length;
		if (tanpaBukti) {
			messages.push({
				tone: "info",
				text: __("Foto bukti belum dilampirkan pada {0} transfer. Sebaiknya dilampirkan.", [tanpaBukti]),
			});
		}
	}
	return {
		total: props.info.kurang,
		totalLabel: __("Yang harus diganti"),
		paid: payRows.paid.value,
		kurang,
		kembalian: alloc.change + alloc.kembaliTransfer,
		pindah: pindahTunai(payRows),
		cek,
		fix: null,
		messages,
		payLabel: cek.length ? __("Simpan dan tunggu treasury") : __("Simpan pembayaran pengganti"),
		busy: busy.value === "ganti" || mengunggah,
		canPay: kurang <= 0 && rows.length > 0 && !props.offline && !mengunggah && busy.value !== "ganti",
		writeOff: { show: false },
	};
});

async function simpan() {
	if (!panel.value.canPay) return;
	const payments = paymentEntries.value
		.filter((e) => e.amount > 0)
		.map((e) => ({ mode_of_payment: e.mode_of_payment, amount: e.amount }));
	const transfers = entriesPayload(transferRows.value, {
		fallbackSender: props.customerName,
		today: setup.value?.today || "",
	});
	const result = await gantiBaris(props.draft, props.info.transfer, payments, transfers, props.doctype);
	if (result) emit("saved", result);
}
</script>

<style scoped>
.ganti-bayar {
	display: flex;
	flex-direction: column;
	gap: 10px;
}
.ganti-bayar :deep(.pay-bayar) {
	flex: 1 1 auto;
}
.ganti-bayar__info {
	flex: none;
	display: flex;
	flex-wrap: wrap;
	gap: 2px 14px;
	padding: 10px 14px;
	border: 1px solid #f0c4bd;
	border-radius: 10px;
	background: #fdf0ee;
	color: #7d2418;
	font-size: 15px;
	text-align: start;
}
@media (max-width: 1023px) {
	.ganti-bayar :deep(.pay-bayar) {
		grid-template-columns: minmax(0, 1fr);
		overflow: visible;
	}
}
@media (max-width: 639px) {
	.ganti-bayar :deep(.pay-line) {
		grid-template-columns: minmax(0, 1fr) 64px 44px;
		grid-template-areas:
			"kind kind x"
			"dest dest dest"
			"amt act act";
	}
}
</style>
