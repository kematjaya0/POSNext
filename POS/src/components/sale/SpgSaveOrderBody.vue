<!--
Steps of SpgSaveOrderDialog: Customer -> Kirim / Ambil (Kepala Toko: date and PO) -> Konfirmasi.
The state lives in the dialog.
-->
<template>
	<div class="mt-2" :class="mobile ? 'spg-m' : 'spg-d'">
		<ol class="spg-steps" data-test="save-steps">
			<li v-for="(s, index) in steps" :key="s.n" class="spg-step-li">
				<button
					type="button"
					class="spg-step"
					:class="{ 'spg-step-on': state.step === s.n, 'spg-step-bad': s.bad }"
					:aria-current="state.step === s.n ? 'step' : undefined"
					:data-test="`step-${s.n}`"
					@click="goTo(s.n)"
				>
					<span class="spg-step-title">{{ index + 1 }}. {{ s.title }}</span>
					<span class="spg-step-sum">{{ s.summary }}</span>
				</button>
			</li>
		</ol>

		<div v-if="view.changed || view.notes?.length" class="spg-warn mt-3" data-test="route-note">
			<p v-if="view.changed" class="font-semibold">
				{{
					view.kt
						? __("Stok berubah, belanjaan ini sekarang menjadi Sales Order. Periksa lagi langkahnya.")
						: view.notes.length
							? __("Stok berubah. Periksa lagi belanjaan ini.")
							: __("Stok berubah, belanjaan ini sekarang menjadi pesanan. Periksa lagi langkahnya.")
				}}
			</p>
			<p v-for="line in view.notes" :key="line">{{ line }}</p>
		</div>

		<div v-if="view.shortLines.length" class="spg-warn mt-3" data-test="short-list">
			<p class="font-semibold">{{ __("Pesanan belum bisa disimpan, stok tidak cukup:") }}</p>
			<p v-for="line in view.shortLines" :key="line">{{ line }}</p>
		</div>

		<!-- 1. Customer -->
		<section v-if="state.step === 1" class="mt-3 flex flex-col gap-3" data-test="step-customer">
			<div class="spg-card">
				<p class="spg-label">{{ __("Customer") }}</p>
				<p class="spg-value" data-test="customer-name">
					{{ view.customer ? view.customerName || view.customer : __("Umum (tanpa nama)") }}
				</p>
				<button type="button" class="spg-link" data-test="pick-customer" @click="$emit('pick-customer')">
					<svg class="spg-ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
						<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" />
						<circle cx="9" cy="7" r="4" />
						<path d="M19 8v6M22 11h-6" />
					</svg>
					{{ view.customer ? __("Ganti / tambah customer") : __("Pilih / tambah customer") }}
				</button>
			</div>
			<p v-if="view.customerMissing" class="spg-warn" data-test="customer-required">
				{{ __("Sales Order harus atas nama customer. Pilih customer bernama dulu (bukan umum).") }}
			</p>
		</section>

		<!-- 2. Kepala Toko: delivery date and PO number -->
		<section v-else-if="state.step === 2 && view.kt" class="mt-3 flex flex-col gap-3" data-test="step-tanggal">
			<label class="spg-card block">
				<span class="spg-label block">{{ __("Tanggal kirim") }}</span>
				<input v-model="state.tanggal" type="date" :min="view.today" class="spg-input" data-test="so-date" />
			</label>
			<p v-if="view.dateProblem" class="spg-warn">{{ view.dateProblem }}</p>
			<label class="spg-card block">
				<span class="spg-label block">{{ __("No. PO (boleh kosong)") }}</span>
				<input v-model="state.poNo" type="text" class="spg-input" data-test="so-po-no" />
			</label>
			<p class="spg-hint">
				{{ __("Dikirim atau diambil, dan faktur pajak, diatur kasir saat membuat nota.") }}
			</p>
		</section>

		<!-- 2. Kirim / ambil -->
		<section v-else-if="state.step === 2" class="mt-3 flex flex-col gap-3" data-test="step-kirim">
			<div class="grid grid-cols-2 gap-2">
				<button
					type="button"
					class="spg-choice"
					:class="{ 'spg-choice-on': !state.dikirim }"
					data-test="choice-ambil"
					@click="state.dikirim = false"
				>
					{{ __("Ambil sendiri") }}
				</button>
				<button
					type="button"
					class="spg-choice"
					:class="{ 'spg-choice-on': state.dikirim }"
					data-test="choice-kirim"
					@click="state.dikirim = true"
				>
					{{ __("Dikirim") }}
				</button>
			</div>
			<template v-if="state.dikirim">
				<DeliveryRouteSelect v-model="state.jalurKirim" />
				<DeliveryAddressFields
					v-model:alamat="state.alamat"
					v-model:catatan="state.catatan"
					:customer="view.customer"
				/>
				<p class="spg-hint">
					{{ __("Kasir masih bisa mengubahnya saat pembayaran. Bayar di tempat (COD) diatur di kasir.") }}
				</p>
			</template>
		</section>

		<!-- 3. Konfirmasi -->
		<section v-else class="mt-3" data-test="step-konfirmasi">
			<div :class="mobile ? 'flex flex-col gap-3' : 'grid grid-cols-[1.5fr_1fr] gap-4'">
				<div class="flex flex-col gap-3">
					<div v-for="group in view.totals.groups" :key="group.key" class="spg-card" data-test="company-rows">
						<p class="spg-label">
							{{ group.tag ? __(view.kt ? "Sales Order {0}" : "Nota {0}", [group.tag]) : __("Barang") }}
						</p>
						<ul class="spg-rows">
							<li v-for="row in group.rows" :key="row.key" class="spg-row">
								<span class="min-w-0 flex-1 break-words">
									{{ row.item_name }}
									<span class="spg-muted">× {{ fmtQty(row.qty) }} {{ row.uom }}</span>
								</span>
								<template v-if="!view.kt && !view.mixed">
									<span v-if="row.short" class="spg-chip spg-chip-short" data-test="chip-short">
										{{ __("Kurang") }}
									</span>
									<span v-else class="spg-chip spg-chip-ok" data-test="chip-ok">{{ __("Cukup") }}</span>
								</template>
								<span class="spg-amount">{{ money(row.amount) }}</span>
							</li>
						</ul>
					</div>
				</div>
				<div class="flex flex-col gap-3">
					<div class="spg-card">
						<p class="spg-label">{{ __("Customer") }}</p>
						<p class="spg-value">{{ view.customer ? view.customerName || view.customer : __("Umum (tanpa nama)") }}</p>
						<p class="spg-label mt-2">{{ view.kt ? __("Tanggal kirim") : __("Pengiriman") }}</p>
						<p class="spg-value">{{ deliverySummary }}</p>
					</div>
					<div class="spg-card" data-test="promo">
						<p class="spg-label">{{ __("Penawaran & kupon") }}</p>
						<div class="mt-1 grid grid-cols-2 gap-2">
							<button
								type="button"
								class="spg-choice"
								:disabled="view.walkIn"
								data-test="promo-offers"
								@click="$emit('show-offers')"
							>
								{{ __("Penawaran") }}<template v-if="view.offerCount"> ({{ view.offerCount }})</template>
							</button>
							<button
								type="button"
								class="spg-choice"
								:disabled="view.walkIn"
								data-test="promo-coupon"
								@click="$emit('show-coupon')"
							>
								{{ __("Kupon") }}<template v-if="view.couponCode"> ({{ view.couponCode }})</template>
							</button>
						</div>
						<p v-if="view.walkIn" class="spg-hint mt-1.5" data-test="promo-reason">
							{{ __("Customer Umum tidak bisa memakai penawaran atau kupon. Pilih customer bernama dulu.") }}
						</p>
						<button
							v-if="view.discountIssue"
							type="button"
							class="spg-choice mt-2 w-full"
							data-test="release-discounts"
							@click="$emit('release-discounts')"
						>
							{{ __("Lepas diskon") }}
						</button>
					</div>
					<SpgCompanyTotals
						:groups="companyGroups"
						:total="view.grandTotal"
						:currency="view.currency"
						:mobile="mobile"
					/>
					<div class="spg-card" data-test="totals">
						<dl class="spg-totals">
							<div><dt>{{ __("Sub total") }}</dt><dd>{{ money(view.subtotal) }}</dd></div>
							<div v-if="view.discount"><dt>{{ __("Diskon") }}</dt><dd>- {{ money(view.discount) }}</dd></div>
							<div class="spg-grand"><dt>{{ __("Total") }}</dt><dd>{{ money(view.grandTotal) }}</dd></div>
						</dl>
					</div>
				</div>
			</div>
		</section>
	</div>
</template>

<script setup>
import DeliveryAddressFields from "@/components/sale/DeliveryAddressFields.vue";
import DeliveryRouteSelect from "@/components/sale/DeliveryRouteSelect.vue";
import SpgCompanyTotals from "@/components/sale/SpgCompanyTotals.vue";
import { formatCurrency } from "@/utils/currency";
import { tanggalId } from "@/utils/tanggal";
import { computed } from "vue";

const props = defineProps({
	mobile: Boolean,
	state: { type: Object, required: true },
	view: { type: Object, required: true },
});
defineEmits(["pick-customer", "show-offers", "show-coupon", "release-discounts"]);

const money = (value) => formatCurrency(Number(value) || 0, props.view.currency);
const fmtQty = (n) => String(Math.round((Number(n) || 0) * 1000) / 1000).replace(".", ",");
// Totals per company only when the order has more than one
const companyGroups = computed(() =>
	props.view.totals.groups.map((group) => ({
		key: group.key,
		tag: group.tag,
		payable: group.payable,
	}))
);

const deliverySummary = computed(() => {
	if (props.view.kt) {
		const po = props.state.poNo.trim();
		return `${tanggalId(props.state.tanggal)}${po ? ` · PO ${po}` : ""}`;
	}
	return props.state.dikirim
		? `${__("Dikirim")}${props.state.alamat.trim() ? ` · ${props.state.alamat.trim()}` : ""}`
		: __("Ambil sendiri");
});
const steps = computed(() => [
	{
		n: 1,
		title: __("Customer"),
		bad: props.view.customerMissing || props.view.discountIssue,
		summary: props.view.customerMissing
			? __("Belum: customer bernama")
			: props.view.discountIssue
				? __("Belum: lepas diskon")
			: props.view.customer
				? props.view.customerName || props.view.customer
				: __("Umum"),
	},
	{
		n: 2,
		title: props.view.kt ? __("Tanggal") : __("Kirim / Ambil"),
		bad: props.view.deliveryMissing || Boolean(props.view.dateProblem),
		summary: props.view.kt
			? props.view.dateProblem
				? __("Belum: tanggal kirim")
				: tanggalId(props.state.tanggal)
			: props.view.deliveryMissing
			? __("Belum: alamat kirim")
			: props.state.dikirim
				? __("Dikirim")
				: __("Ambil sendiri"),
	},
	{ n: 3, title: __("Konfirmasi"), bad: false, summary: money(props.view.grandTotal) },
]);

// Back is always free; forward only past steps that are complete
function goTo(n) {
	if (n <= props.state.step) props.state.step = n;
	else if (n === 2 && !props.view.customerMissing) props.state.step = 2;
	else if (
		n === 3 &&
		!props.view.customerMissing &&
		!props.view.deliveryMissing &&
		!props.view.dateProblem
	)
		props.state.step = 3;
}
</script>

<style scoped>
.spg-steps { display: flex; gap: 0; margin: 0; padding: 0; list-style: none; }
.spg-step-li { flex: 1; min-width: 0; }
.spg-step {
	display: flex; flex-direction: column; width: 100%; min-height: 52px; padding: 6px 18px 6px 16px;
	text-align: start; border: 0; background: var(--spg-idle); color: var(--spg-text);
	clip-path: polygon(0 0, calc(100% - 12px) 0, 100% 50%, calc(100% - 12px) 100%, 0 100%, 12px 50%);
}
.spg-step-li:first-child .spg-step { clip-path: polygon(0 0, calc(100% - 12px) 0, 100% 50%, calc(100% - 12px) 100%, 0 100%); padding-inline-start: 12px; }
.spg-step-on { background: var(--spg-accent); color: #fff; }
.spg-step-title { font-size: 12px; font-weight: 600; white-space: nowrap; }
.spg-step-sum { font-size: 11px; opacity: 0.85; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.spg-step-bad:not(.spg-step-on) .spg-step-sum { color: #8f2c1a; font-weight: 600; opacity: 1; }
.spg-m { --spg-idle: #f5f6f8; --spg-text: #36414c; --spg-accent: #dc4c31; --spg-strong: #b83a23; --spg-tint: #fbedea; --spg-muted: #5f6b78; --spg-line: #eceef1; }
.spg-d { --spg-idle: #f3f4f6; --spg-text: #1f2937; --spg-accent: #2563eb; --spg-strong: #1d4ed8; --spg-tint: #eff6ff; --spg-muted: #6b7280; --spg-line: #e5e7eb; }
.spg-card { border: 1px solid var(--spg-line); border-radius: 12px; padding: 10px 12px; color: var(--spg-text); }
.spg-label { font-size: 11px; font-weight: 600; color: var(--spg-muted); text-transform: uppercase; letter-spacing: 0.03em; }
.spg-value { font-size: 14px; font-weight: 600; word-break: break-word; }
.spg-input { display: block; width: 100%; min-height: 44px; margin-top: 4px; border: 1px solid var(--spg-line); border-radius: 10px; padding: 0 10px; font-size: 16px; color: var(--spg-text); background: #fff; }
.spg-input:focus { border-color: var(--spg-accent); outline: none; box-shadow: 0 0 0 2px var(--spg-tint); }
.spg-link { display: inline-flex; align-items: center; gap: 6px; min-height: 44px; margin-top: 4px; font-size: 14px; font-weight: 600; color: var(--spg-strong); background: none; border: 0; padding: 0; }
.spg-ico { width: 18px; height: 18px; }
.spg-warn { border-radius: 10px; padding: 8px 10px; font-size: 12px; background: #fff4db; color: #7a5200; }
.spg-hint { font-size: 12px; color: var(--spg-muted); }
.spg-choice { min-height: 48px; border: 1px solid var(--spg-line); border-radius: 12px; background: #fff; font-size: 14px; font-weight: 600; color: var(--spg-text); }
.spg-choice:disabled { opacity: 0.5; background: var(--spg-idle); }
.spg-choice-on { background: var(--spg-tint); border-color: var(--spg-accent); color: var(--spg-strong); }
.spg-rows { margin: 4px 0 0; padding: 0; list-style: none; }
.spg-row { display: flex; align-items: flex-start; gap: 8px; padding: 6px 0; font-size: 13px; color: var(--spg-text); border-top: 1px solid var(--spg-line); }
.spg-row:first-child { border-top: 0; }
.spg-muted { color: var(--spg-muted); }
.spg-amount { min-width: 84px; text-align: end; font-weight: 600; }
.spg-chip { flex-shrink: 0; border-radius: 999px; padding: 1px 8px; font-size: 11px; font-weight: 600; }
.spg-chip-ok { background: #e3f4e8; color: #1f6b3a; }
.spg-chip-short { background: #fbe4e0; color: #8f2c1a; }
.spg-totals { margin: 0; font-size: 13px; color: var(--spg-text); }
.spg-totals > div { display: flex; justify-content: space-between; padding: 3px 0; }
.spg-totals dd { margin: 0; font-weight: 600; }
.spg-grand { border-top: 1px solid var(--spg-line); margin-top: 4px; padding-top: 6px !important; font-size: 15px; font-weight: 700; }
</style>
