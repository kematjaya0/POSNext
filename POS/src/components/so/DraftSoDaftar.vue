<!--
Sales Orders of the branch that are not paid yet: list first, then one order with its
items. The cashier takes payment here (`can-pay`); "Batalkan" is the one way to get rid
of a wrong draft (there is no edit: cancel it and make a new one).
-->
<template>
	<div class="dso" :class="mobile ? 'dso-m' : 'dso-d'">
		<p v-if="offline" class="dso-note" data-test="dso-offline">
			{{ __("Sambungkan POS ke internet untuk melihat Sales Order.") }}
		</p>
		<p v-if="error" class="dso-error" role="alert" data-test="dso-error">{{ error }}</p>

		<!-- List -->
		<template v-if="!detail">
			<p v-if="loading && !orders.length" class="dso-empty">{{ __("Memuat...") }}</p>
			<p v-else-if="!orders.length && !error && !offline" class="dso-empty" data-test="dso-empty">
				{{ __("Tidak ada Sales Order yang belum dibayar.") }}
			</p>
			<button
				v-for="order in orders"
				:key="order.kode_grup"
				type="button"
				class="dso-card dso-row"
				data-test="dso-row"
				:disabled="offline || busy"
				@click="buka(order.kode_grup)"
			>
				<span class="min-w-0 flex-1 text-start">
					<span class="dso-title">{{ order.customer_name }}</span>
					<span class="dso-muted">
						{{ order.kode_grup }} · {{ __("Kirim {0}", [tanggalId(order.delivery_date)]) }}
					</span>
					<span class="dso-muted">{{ __("Dibuat {0}", [order.dibuat_oleh_nama]) }}</span>
					<span v-if="order.approval_status" class="dso-chip" :class="chipClass(order)">
						{{ chipText(order) }}
					</span>
				</span>
				<span class="dso-amount">{{ money(order.total) }}</span>
			</button>
		</template>

		<!-- Detail -->
		<template v-else>
			<button type="button" class="dso-link" data-test="dso-back" :disabled="busy" @click="tutup">
				{{ __("Kembali ke daftar") }}
			</button>
			<div class="dso-card">
				<p class="dso-title">{{ detail.customer_name }}</p>
				<p class="dso-muted">
					{{ detail.kode_grup }} · {{ __("Kirim {0}", [tanggalId(detail.delivery_date)]) }}
				</p>
				<p v-if="detail.po_no" class="dso-muted">{{ __("No. PO {0}", [detail.po_no]) }}</p>
				<p class="dso-muted">{{ __("Dibuat {0}", [detail.dibuat_oleh_nama]) }}</p>
				<span v-if="detail.approval_status" class="dso-chip" :class="chipClass(detail)">
					{{ chipText(detail) }}
				</span>
			</div>
			<div v-for="order in detail.orders" :key="order.name" class="dso-card" data-test="dso-order">
				<p class="dso-label">{{ __("Sales Order {0}", [order.abbr || order.company]) }}</p>
				<ul class="dso-items">
					<li v-for="(item, index) in order.items" :key="index">
						<span class="min-w-0 flex-1 break-words">
							{{ item.item_name }}
							<span class="dso-muted-inline">{{ qtyText(item.qty) }} {{ item.uom }} × {{ money(item.rate) }}</span>
						</span>
						<span class="dso-item-amount">{{ money(item.amount) }}</span>
					</li>
				</ul>
				<p v-if="order.discount_amount" class="dso-sum">
					<span>{{ __("Diskon") }}</span><span>- {{ money(order.discount_amount) }}</span>
				</p>
				<p v-if="order.total_taxes_and_charges" class="dso-sum">
					<span>{{ __("Pajak") }}</span><span>{{ money(order.total_taxes_and_charges) }}</span>
				</p>
				<p class="dso-sum dso-sum-bold">
					<span>{{ __("Total") }}</span><span>{{ money(order.total) }}</span>
				</p>
			</div>
			<p class="dso-total" data-test="dso-total">
				<span>{{ __("Total yang harus dibayar") }}</span><span>{{ money(detail.total) }}</span>
			</p>

			<p
				v-if="detail.alasan && !(canPay && !detail.boleh_bayar)"
				class="dso-note"
				data-test="dso-reason"
			>{{ detail.alasan }}</p>

			<div v-if="cancelling" class="dso-card" data-test="dso-cancel-form">
				<label class="dso-label" for="dso-alasan">{{ __("Alasan dibatalkan") }}</label>
				<textarea id="dso-alasan" v-model="alasan" rows="2" class="dso-input" />
				<p v-if="!alasan.trim()" class="dso-muted">{{ __("Tulis alasannya dulu.") }}</p>
				<div class="mt-2 flex gap-2">
					<button type="button" class="dso-btn" :disabled="busy" @click="cancelling = false">
						{{ __("Kembali") }}
					</button>
					<button
						type="button"
						class="dso-btn dso-btn-main"
						data-test="dso-cancel-confirm"
						:disabled="busy || !alasan.trim()"
						@click="batalkan"
					>
						{{ busy ? __("Membatalkan...") : __("Batalkan Sales Order") }}
					</button>
				</div>
			</div>
			<template v-else>
				<template v-if="canPay">
					<button
						type="button"
						class="dso-btn dso-btn-main"
						data-test="dso-pay"
						:disabled="busy || offline || !detail.boleh_bayar"
						@click="emit('bayar', detail)"
					>
						{{ __("Bayar") }}
					</button>
					<p v-if="!detail.boleh_bayar" class="dso-muted" data-test="dso-pay-reason">
						{{ detail.alasan || __("Anda tidak bisa menerima pembayaran Sales Order ini.") }}
					</p>
				</template>
				<p v-else-if="!detail.alasan" class="dso-muted">
					{{ __("Minta pelanggan membayar di kasir.") }}
				</p>
				<button
					type="button"
					class="dso-btn"
					data-test="dso-cancel"
					:disabled="busy || offline || !detail.boleh_batal"
					@click="cancelling = true"
				>
					{{ __("Batalkan") }}
				</button>
				<p v-if="!detail.boleh_batal" class="dso-muted">
					{{
						__(
							"Anda tidak bisa membatalkan Sales Order ini. Minta pembuatnya, Kepala Toko, atau kasir cabang."
						)
					}}
				</p>
			</template>
		</template>
	</div>
</template>

<script setup>
import { useToast } from "@/composables/useToast";
import { call } from "@/utils/apiWrapper";
import { formatCurrency } from "@/utils/currency";
import { DRAFT_SO, draftSoChanged, draftSoTick, serverMessage } from "@/utils/draftSo";
import { tanggalId } from "@/utils/tanggal";
import { onMounted, ref, watch } from "vue";

const props = defineProps({
	posProfile: { type: String, default: "" },
	currency: { type: String, default: "IDR" },
	/** Phone palette (orange); the desktop keeps its blue */
	mobile: Boolean,
	/** The cashier: "Bayar" on the detail */
	canPay: Boolean,
	offline: Boolean,
});
const emit = defineEmits(["bayar", "count"]);
const { showSuccess } = useToast();

const orders = ref([]);
const detail = ref(null);
const loading = ref(false);
const busy = ref(false);
const error = ref("");
const cancelling = ref(false);
const alasan = ref("");

const money = (value) => formatCurrency(Number(value) || 0, props.currency);
const qtyText = (n) => String(Math.round((Number(n) || 0) * 1000) / 1000).replace(".", ",");
const chipText = (order) =>
	order.approval_status === "Rejected" ? __("Ditolak") : __("Menunggu persetujuan");
const chipClass = (order) => (order.approval_status === "Rejected" ? "dso-chip-bad" : "dso-chip-wait");

// Only the newest answer counts: a realtime reload may overtake an older one
let turn = 0;
async function reload() {
	if (props.offline || !props.posProfile) return;
	const mine = ++turn;
	loading.value = true;
	try {
		const answer = await call(`${DRAFT_SO}.daftar_draft`, { pos_profile: props.posProfile });
		const list = Array.isArray(answer) ? answer : [];
		if (mine !== turn) return;
		orders.value = list;
		emit("count", list.length);
		error.value = "";
		const open = detail.value?.kode_grup;
		if (!open) return;
		// Paid or cancelled elsewhere meanwhile
		if (!list.some((order) => order.kode_grup === open)) tutup();
		else await muat(open);
	} catch (err) {
		if (mine === turn) error.value = serverMessage(err, __("Gagal memuat Sales Order."));
	} finally {
		if (mine === turn) loading.value = false;
	}
}

async function muat(kode) {
	detail.value = await call(`${DRAFT_SO}.get_draft`, {
		kode_grup: kode,
		pos_profile: props.posProfile,
	});
}

async function buka(kode) {
	busy.value = true;
	error.value = "";
	try {
		await muat(kode);
	} catch (err) {
		const message = serverMessage(err, __("Gagal memuat Sales Order."));
		await reload();
		error.value = message;
	} finally {
		busy.value = false;
	}
}

function tutup() {
	detail.value = null;
	cancelling.value = false;
	alasan.value = "";
}

async function batalkan() {
	if (busy.value || !alasan.value.trim()) return;
	busy.value = true;
	error.value = "";
	const kode = detail.value.kode_grup;
	try {
		await call(`${DRAFT_SO}.batalkan_draft`, { kode_grup: kode, alasan: alasan.value.trim() });
		showSuccess(__("Sales Order {0} dibatalkan.", [kode]));
		tutup();
		draftSoChanged();
	} catch (err) {
		error.value = serverMessage(err, __("Gagal membatalkan Sales Order."));
	} finally {
		busy.value = false;
	}
}

watch(draftSoTick, reload);
watch(() => [props.posProfile, props.offline], reload);
onMounted(reload);

defineExpose({ reload, tutup });
</script>

<style scoped>
.dso { display: flex; flex-direction: column; gap: 10px; color: var(--dso-text); }
.dso-m { --dso-text: #36414c; --dso-muted: #5f6b78; --dso-line: #eceef1; --dso-main: #b83a23; --dso-tint: #fbedea; --dso-accent: #dc4c31; }
.dso-d { --dso-text: #1f2937; --dso-muted: #6b7280; --dso-line: #e5e7eb; --dso-main: #2563eb; --dso-tint: #eff6ff; --dso-accent: #2563eb; }
.dso-card { border: 1px solid var(--dso-line); border-radius: 12px; background: #fff; padding: 10px 12px; }
.dso-row { display: flex; align-items: flex-start; gap: 10px; width: 100%; min-height: 56px; }
.dso-title { display: block; font-size: 14px; font-weight: 600; overflow-wrap: anywhere; }
.dso-muted { display: block; font-size: 12px; color: var(--dso-muted); overflow-wrap: anywhere; }
.dso-muted-inline { display: block; font-size: 12px; color: var(--dso-muted); }
.dso-label { display: block; font-size: 12px; font-weight: 600; color: var(--dso-muted); }
.dso-amount { font-size: 14px; font-weight: 700; white-space: nowrap; }
.dso-chip { display: inline-block; margin-top: 4px; border-radius: 999px; padding: 1px 8px; font-size: 11px; font-weight: 600; }
.dso-chip-wait { background: var(--dso-tint); color: var(--dso-main); }
.dso-chip-bad { background: #fbe4e0; color: #8f2c1a; }
.dso-items { margin: 4px 0 0; padding: 0; list-style: none; font-size: 13px; }
.dso-items li { display: flex; align-items: flex-start; gap: 8px; padding: 6px 0; border-top: 1px solid var(--dso-line); }
.dso-item-amount { font-weight: 600; white-space: nowrap; }
.dso-sum { display: flex; justify-content: space-between; font-size: 12px; padding-top: 4px; color: var(--dso-muted); }
.dso-sum-bold { font-weight: 700; color: var(--dso-text); border-top: 1px solid var(--dso-line); margin-top: 4px; }
.dso-total { display: flex; justify-content: space-between; font-size: 16px; font-weight: 700; padding: 0 2px; }
.dso-note { border-radius: 10px; padding: 8px 10px; font-size: 13px; background: #fff4db; color: #7a5200; }
.dso-error { border-radius: 10px; padding: 8px 10px; font-size: 13px; background: #fbe4e0; color: #8f2c1a; }
.dso-empty { padding: 28px 8px; text-align: center; font-size: 14px; color: var(--dso-muted); }
.dso-link { align-self: flex-start; min-height: 40px; font-size: 13px; font-weight: 600; color: var(--dso-main); }
.dso-btn { flex: 1; width: 100%; min-height: 46px; border: 1px solid var(--dso-line); border-radius: 12px; background: #fff; font-size: 14px; font-weight: 600; color: var(--dso-text); }
.dso-btn-main { border-color: var(--dso-main); background: var(--dso-main); color: #fff; }
.dso-btn:disabled { opacity: 0.5; cursor: not-allowed; }
.dso-input { display: block; width: 100%; margin-top: 4px; border: 1px solid var(--dso-line); border-radius: 10px; padding: 8px 10px; font-size: 16px; }
.dso-input:focus { border-color: var(--dso-accent); outline: none; box-shadow: 0 0 0 2px var(--dso-tint); }
</style>
