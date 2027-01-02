<template>
	<div class="pay-bayar lg:col-span-5" data-test="pay-bayar">
		<div class="pay-bayar__main" data-test="pay-main">
			<!-- One card per nota -->
			<div class="pay-bayar__bill" data-test="pay-notas">
				<div
					v-for="nota in notas"
					:key="nota.id"
					:class="['pay-nota', nota.kurang > 0 ? '' : 'pay-nota--done']"
					data-test="pay-nota"
				>
					<div class="pay-nota__name">
						{{ nota.name }}
						<span v-if="nota.tag" class="pay-nota__tag">{{ nota.tag }}</span>
					</div>
					<div class="pay-nota__amount">{{ money(nota.total) }}</div>
					<div :class="['pay-nota__status', nota.kurang > 0 ? 'text-bad' : 'text-ok']">
						{{ nota.kurang > 0 ? __("Kurang {0}", [money(nota.kurang)]) : __("Lunas") }}
						<template v-if="nota.via > 0">
							· {{ __("{0} tunai dari kembalian rekening {1}", [money(nota.via), nota.viaName]) }}
						</template>
					</div>
				</div>
			</div>

			<div class="pay-bayar__label">{{ __("Bayar dengan") }}</div>
			<div class="pay-bayar__methods" data-test="pay-methods">
				<button
					v-for="button in buttons"
					:key="button.key"
					type="button"
					class="pay-chip"
					:data-add="button.key"
					@click="$emit('add', button.key)"
				>
					+ {{ __(button.label) }}
				</button>
				<button
					v-if="showCredit"
					type="button"
					class="pay-chip"
					data-add="saldo"
					@click="$emit('add', 'saldo')"
				>
					+ {{ __("Saldo pelanggan ({0})", [money(creditLeft)]) }}
				</button>
				<div v-if="otherMethods.length || canTempo" class="relative">
					<button
						type="button"
						class="pay-link"
						data-test="pay-lainnya"
						:aria-expanded="moreOpen"
						@click="moreOpen = !moreOpen"
					>
						{{ __("Lainnya…") }}
					</button>
					<div v-if="moreOpen" class="pay-more" data-test="pay-more">
						<button
							v-for="method in otherMethods"
							:key="method.mode_of_payment"
							type="button"
							class="pay-more__item"
							@click="pick(method)"
						>
							+ {{ method.mode_of_payment }}
						</button>
						<button
							v-if="canTempo"
							type="button"
							class="pay-more__item"
							data-test="pay-tempo"
							@click="tempo"
						>
							{{ __("Bayar tempo (sisa jadi hutang)") }}
						</button>
					</div>
				</div>
			</div>

			<div
				v-if="paymentNotice"
				class="mb-3 rounded-xl border border-[#F5B969] bg-[#FFF8EC] px-3 py-2.5 text-start text-xs font-medium leading-5 text-[#7C3A06]"
				data-test="cod-payment-notice"
			>
				<p class="m-0">{{ paymentNotice }}</p>
				<p v-if="paymentNoticeBold" class="m-0 mt-1 font-bold" data-test="cod-payment-bold">
					{{ paymentNoticeBold }}
				</p>
			</div>

			<!-- One row per payment -->
			<div data-test="pay-rows">
				<p v-if="!rows.length" class="pay-bayar__empty">
					{{ __("Belum ada cara bayar. Pilih salah satu di atas.") }}
				</p>
				<div v-for="row in rows" :key="row.id" class="pay-line" data-test="pay-row" :data-kind="row.kind">
					<div class="pay-line__kind">{{ __(row.label) }}</div>
					<div class="pay-line__dest">
						<template v-if="row.kind === 'transfer' && row.plain">
							<b class="pay-line__who">{{ row.toName }}</b>
							<div v-if="row.notaText" class="pay-line__sub">{{ row.notaText }}</div>
							<div class="pay-line__sub" data-test="pay-plain-text">
								{{ __("Masuk ke rekening {0}", [row.toName]) }}
							</div>
							<div v-if="row.account?.nomor" class="pay-line__sub">
								{{ row.account.bank }} {{ row.account.nomor }} ·
								{{ __("a.n. {0}", [row.account.atas_nama]) }}
							</div>
						</template>
						<template v-else-if="row.kind === 'transfer'">
							<b class="pay-line__who">{{ row.toName }}</b>
							<div v-if="row.notaText" class="pay-line__sub">{{ row.notaText }}</div>
							<div v-if="row.account" class="pay-line__no">
								{{ row.account.bank }} {{ row.account.nomor }}
							</div>
							<div v-else class="pay-line__sub">{{ __("Rekening belum diatur") }}</div>
							<div class="pay-line__sub">
								<span v-if="row.account?.atas_nama">{{ __("a.n. {0}", [row.account.atas_nama]) }} ·</span>
								<button
									v-if="row.account?.nomor"
									type="button"
									class="pay-link pay-link--mini"
									data-test="pay-copy"
									@click="copy(row)"
								>
									{{ copied === row.id ? __("Tersalin") : __("Salin") }}
								</button>
							</div>
						</template>
						<template v-else-if="row.kind === 'saldo'">
							<b class="pay-line__who">{{ row.toName }}</b>
							<div v-for="line in row.sources" :key="line" class="pay-line__sub">{{ line }}</div>
							<div class="pay-line__sub">{{ __(row.subtext) }}</div>
						</template>
						<template v-else>
							<div class="pay-line__sub" data-test="pay-cash-text">{{ row.text || "—" }}</div>
						</template>
					</div>
					<div class="pay-line__amt">
						<span class="pay-line__rp" aria-hidden="true">Rp</span>
						<input
							:value="typed(row.amount)"
							type="text"
							inputmode="numeric"
							autocomplete="off"
							:aria-label="__('Nominal {0}', [__(row.label)])"
							data-test="pay-amount"
							@input="onAmount($event, row)"
						/>
					</div>
					<div class="pay-line__act">
						<label
							v-if="row.kind === 'transfer' && !row.plain"
							:class="['pay-proof', row.bukti ? 'pay-proof--done' : '']"
							data-test="pay-proof"
						>
							{{ row.uploading ? __("Mengunggah…") : row.bukti ? __("Bukti ada") : __("Foto bukti") }}
							<input
								type="file"
								accept="image/*"
								:disabled="row.uploading"
								@change="onProof($event, row)"
							/>
						</label>
					</div>
					<button
						type="button"
						class="pay-line__x"
						:aria-label="__('Hapus baris {0}', [__(row.label)])"
						data-test="pay-remove"
						@click="$emit('remove', row.id)"
					>
						<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" aria-hidden="true">
							<path d="M6 6l12 12M18 6 6 18" />
						</svg>
					</button>
					<div
						v-if="row.kind === 'transfer' && !row.plain"
						class="pay-line__full pay-line__transfer"
						data-test="pay-transfer-details"
					>
						<div class="pay-transfer-fields">
							<label>
								<span>{{ __("Nama pemilik rekening") }}</span>
								<input
									:value="row.pengirim"
									type="text"
									:placeholder="senderLabel"
									:aria-label="__('Nama pemilik rekening')"
									data-test="pay-sender"
									@input="$emit('field', row.id, 'pengirim', $event.target.value)"
								/>
							</label>
							<label>
								<span>{{ __("Tanggal transfer") }}</span>
								<input
									:value="row.tanggal"
									type="date"
									:aria-label="__('Tanggal transfer')"
									data-test="pay-date"
									@input="$emit('field', row.id, 'tanggal', $event.target.value)"
								/>
							</label>
							<label>
								<span>{{ __("Jam transfer") }}</span>
								<input
									:value="row.jam"
									type="time"
									:aria-label="__('Jam transfer')"
									data-test="pay-jam"
									@input="$emit('jam', row.id, $event.target.value)"
								/>
							</label>
						</div>
					</div>
					<div v-if="row.quick" class="pay-line__quick pay-line__full">
						<button
							v-for="value in quickValues"
							:key="value"
							type="button"
							class="pay-mini"
							data-test="pay-quick"
							@click="$emit('quick', row.id, value)"
						>
							{{ value === "pas" ? __("Uang pas") : `${value / 1000}rb` }}
						</button>
					</div>
					<div v-if="row.tags.length" class="pay-line__full">
						<div v-for="(tag, i) in row.tags" :key="i" :class="['pay-tag', `pay-tag--${tag.tone}`]">
							<span>{{ tag.text }}</span>
						</div>
					</div>
				</div>
			</div>

			<PaymentStepNav class="pay-bayar__nav" :prev="prev" :next="null" @go="$emit('go', $event)" />
		</div>

		<aside class="pay-bayar__aside" data-test="pay-aside">
			<div class="pay-aside__scroll">
			<div class="pay-tot">
				<div class="pay-tot__row">
					<span>{{ panel.totalLabel || __("Total {0} nota", [notas.length]) }}</span>
					<b data-test="pay-total">{{ money(panel.total) }}</b>
				</div>
				<div class="pay-tot__row">
					<span>{{ __("Sudah dibayar") }}</span>
					<b data-test="pay-paid">{{ money(panel.paid) }}</b>
				</div>
				<template v-if="panel.kurang > 0">
					<div class="pay-tot__label">{{ __(panel.cod ? "Sisa dibayar di tempat" : "Kurang") }}</div>
					<div class="pay-tot__big text-bad" data-test="pay-kurang">{{ money(panel.kurang) }}</div>
				</template>
				<template v-else>
					<div class="pay-tot__label">{{ __("Kembalian tunai dari laci") }}</div>
					<div class="pay-tot__big text-ok" data-test="pay-kembalian">{{ money(panel.kembalian) }}</div>
				</template>
				<div v-for="(item, i) in panel.pindah" :key="`pindah-${i}`" class="pay-tot__row" data-test="pay-pindah">
					<span>{{ __("Kembalian {0} → tunai nota {1}", [item.dari, item.ke]) }}</span>
					<b>{{ money(item.amount) }}</b>
				</div>
			</div>

			<div v-if="panel.cek.length" class="pay-cek" data-test="pay-cek">
				<div class="pay-tot__label">{{ __("Dicek treasury ({0} baris)", [panel.cek.length]) }}</div>
				<div v-for="item in panel.cek" :key="item.n" class="pay-trs">
					<b>{{ item.n }}. {{ item.title }}</b>
					<span>{{ item.text }}</span>
					<span class="pay-trs__sub">{{ __("Menunggu treasury") }}</span>
				</div>
				<div v-if="panel.cek.length > 1" class="pay-trs__sub">
					{{ __("Nota dicetak setelah {0} transfer ini semuanya diterima.", [panel.cek.length]) }}
				</div>
			</div>

			<div class="pay-msgs" data-test="pay-messages">
				<div
					v-for="(msg, i) in panel.messages"
					:key="i"
					:class="['pay-msg', `pay-msg--${msg.tone}`]"
					:data-step="msg.step"
				>
					<span>{{ msg.text }}</span>
					<button v-if="msg.step" type="button" class="pay-mini" @click="$emit('go', msg.step)">
						{{ __("Buka {0}", [msg.stepLabel]) }}
					</button>
				</div>
			</div>

			<p class="pay-hint">{{ __("Kelebihan transfer atau QRIS menjadi kembalian tunai dari laci. Bila ada nota PT dan CV, uang lebih di satu rekening dipakai membayar tunai nota yang lain, sisanya dikembalikan ke pelanggan.") }}</p>
			</div>
			<div class="pay-aside__foot">
			<ToggleSwitch
				v-if="panel.writeOff.show"
				:checked="Boolean(panel.writeOff.on)"
				data-test="pay-writeoff"
				@change="$emit('writeoff', $event)"
			>
				{{ __("Bebaskan selisih {0}", [money(panel.writeOff.amount)]) }}
			</ToggleSwitch>

			<button
				v-if="panel.fix && !panel.canPay"
				type="button"
				class="pay-fix"
				data-test="step-fix"
				@click="$emit('go', panel.fix.stepId)"
			>
				{{ panel.fix.text }}
			</button>
			<button
				type="button"
				class="pay-primary"
				:disabled="!panel.canPay"
				data-test="pay-complete"
				@click="$emit('pay')"
			>
				{{ panel.busy ? __("Memproses…") : panel.payLabel }}
			</button>
			</div>
		</aside>
	</div>
</template>

<script setup>
import { ref } from "vue";
import PaymentStepNav from "@/components/sale/PaymentStepNav.vue";
import ToggleSwitch from "@/components/sale/ToggleSwitch.vue";
import { formatCurrencyId, formatTypedAmountId } from "@/utils/currency";

const props = defineProps({
	notas: { type: Array, required: true },
	rows: { type: Array, required: true },
	buttons: { type: Array, default: () => [] },
	otherMethods: { type: Array, default: () => [] },
	showCredit: Boolean,
	creditLeft: { type: Number, default: 0 },
	canTempo: Boolean,
	paymentNotice: { type: String, default: "" },
	paymentNoticeBold: { type: String, default: "" },
	panel: { type: Object, required: true },
	prev: { type: Object, default: null },
	currency: { type: String, default: "IDR" },
	senderLabel: { type: String, default: "" },
});
const emit = defineEmits([
	"add",
	"amount",
	"remove",
	"proof",
	"field",
	"jam",
	"quick",
	"pay",
	"go",
	"tempo",
	"writeoff",
]);

const quickValues = ["pas", 50000, 100000, 200000];
const moreOpen = ref(false);
const copied = ref(null);

const money = (value) => formatCurrencyId(Number(value) || 0, props.currency).replace("Rp ", "Rp");
const typed = (value) => (value ? formatTypedAmountId(String(Math.round(Number(value)))) : "");

function onAmount(event, row) {
	const digits = event.target.value.replace(/\D/g, "");
	event.target.value = digits ? formatTypedAmountId(digits) : "";
	emit("amount", row.id, Number(digits || 0));
}

function onProof(event, row) {
	const file = event.target.files?.[0];
	if (file) emit("proof", row.id, file);
	event.target.value = "";
}

function pick(method) {
	moreOpen.value = false;
	emit("add", "other", method);
}

function tempo() {
	moreOpen.value = false;
	emit("tempo");
}

async function copy(row) {
	try {
		await navigator.clipboard.writeText(String(row.account.nomor).replace(/\s/g, ""));
		copied.value = row.id;
		setTimeout(() => (copied.value = null), 1500);
	} catch {
		copied.value = null;
	}
}
</script>

<style scoped>
.pay-bayar {
	--accent: #dc4c31;
	--ink: #36414c;
	--soft: #6b7785;
	--line: #e3e7eb;
	--line-strong: #c9d0d7;
	--ok: #2f8a4e;
	--bad: #c0392b;
	display: grid;
	grid-template-columns: minmax(0, 1fr) 300px;
	min-height: 0;
	overflow: hidden;
	border: 1px solid var(--line-strong);
	border-radius: 12px;
	background: #fff;
	color: var(--ink);
	font-size: 15px;
}
.text-ok {
	color: var(--ok);
}
.text-bad {
	color: var(--bad);
}
.pay-bayar__main {
	container-type: inline-size;
	min-height: 0;
	overflow-y: auto;
	padding: 16px 18px;
}
.pay-bayar__bill {
	display: grid;
	grid-template-columns: repeat(auto-fit, minmax(220px, 1fr));
	gap: 10px;
	margin-bottom: 14px;
}
.pay-nota {
	border: 1px solid var(--line-strong);
	border-radius: 10px;
	padding: 8px 12px;
}
.pay-nota--done {
	border-color: var(--ok);
	background: #eaf6ee;
}
.pay-nota__name {
	font-weight: 700;
}
.pay-nota__tag {
	margin-left: 4px;
	font-size: 14px;
	font-weight: 400;
	color: var(--soft);
}
.pay-nota__amount {
	font-size: 24px;
	font-weight: 800;
	line-height: 1.25;
}
.pay-nota__status {
	font-size: 14px;
	font-weight: 600;
}
.pay-bayar__label {
	font-size: 14px;
	color: var(--soft);
}
.pay-bayar__methods {
	display: flex;
	flex-wrap: wrap;
	align-items: center;
	gap: 8px;
	margin: 6px 0 12px;
}
.pay-chip {
	min-height: 44px;
	padding: 0 16px;
	border: 2px solid var(--line-strong);
	border-radius: 10px;
	background: #fff;
	font-size: 15px;
	font-weight: 600;
	color: var(--ink);
}
.pay-chip:hover {
	border-color: var(--accent);
}
.pay-link {
	min-height: 44px;
	padding: 0 8px;
	border: 0;
	background: none;
	font-size: 15px;
	font-weight: 700;
	color: var(--accent);
}
.pay-link--mini {
	min-height: 32px;
	padding: 0 4px;
	font-size: 14px;
}
.pay-more {
	position: absolute;
	z-index: 20;
	top: 100%;
	left: 0;
	display: grid;
	min-width: 240px;
	padding: 6px;
	border: 1px solid var(--line-strong);
	border-radius: 10px;
	background: #fff;
	box-shadow: 0 8px 24px rgb(0 0 0 / 0.12);
}
.pay-more__item {
	min-height: 44px;
	padding: 0 12px;
	border: 0;
	border-radius: 8px;
	background: none;
	text-align: left;
	font-size: 15px;
	font-weight: 600;
	color: var(--ink);
}
.pay-more__item:hover {
	background: #fdf1ee;
}
.pay-bayar__empty {
	padding: 14px 0;
	font-size: 14px;
	color: var(--soft);
}
.pay-line {
	display: grid;
	grid-template-columns: 100px minmax(0, 1fr) 170px 120px 44px;
	align-items: center;
	gap: 10px;
	padding: 10px 0;
	border-bottom: 1px solid var(--line);
}
.pay-line:first-child {
	border-top: 1px solid var(--line);
}
.pay-line__kind {
	font-weight: 700;
}
@container (max-width: 650px) {
	.pay-line {
		grid-template-columns: 84px minmax(150px, 1fr) 124px 44px;
		grid-template-areas:
			"kind dest dest x"
			"kind amt act .";
		align-items: start;
	}
	.pay-line__kind {
		grid-area: kind;
	}
	.pay-line__dest {
		grid-area: dest;
	}
	.pay-line__amt {
		grid-area: amt;
	}
	.pay-line__act {
		grid-area: act;
	}
	.pay-line__x {
		grid-area: x;
	}
}
.pay-line__who {
	display: block;
}
.pay-line__no {
	font-size: 18px;
	font-weight: 800;
	letter-spacing: 0.02em;
}
.pay-line__sub {
	font-size: 14px;
	color: var(--soft);
}
.pay-line__full.pay-line__quick {
	display: flex;
	flex-wrap: wrap;
	gap: 8px;
}
.pay-mini {
	min-height: 44px;
	padding: 0 12px;
	border: 2px solid var(--line-strong);
	border-radius: 10px;
	background: #fff;
	font-size: 14px;
	font-weight: 600;
	color: var(--ink);
}
.pay-line__amt {
	position: relative;
}
.pay-line__rp {
	position: absolute;
	inset: 0 auto 0 12px;
	display: flex;
	align-items: center;
	font-size: 14px;
	font-weight: 600;
	color: var(--soft);
	pointer-events: none;
}
.pay-line__amt input {
	width: 100%;
	min-height: 44px;
	padding: 0 12px 0 36px;
	border: 2px solid var(--line-strong);
	border-radius: 10px;
	text-align: right;
	font-size: 16px;
	font-weight: 700;
	color: var(--ink);
}
.pay-line__amt input:focus {
	border-color: var(--accent);
	outline: 0;
}
.pay-proof {
	position: relative;
	display: flex;
	align-items: center;
	justify-content: center;
	width: 100%;
	min-height: 44px;
	border: 2px solid var(--line-strong);
	border-radius: 10px;
	background: #fff;
	font-size: 14px;
	font-weight: 600;
	cursor: pointer;
}
.pay-proof--done {
	border-color: var(--ok);
	background: #eaf6ee;
	color: var(--ok);
}
.pay-proof input {
	position: absolute;
	inset: 0;
	opacity: 0;
	cursor: pointer;
}
.pay-line__x {
	display: flex;
	align-items: center;
	justify-content: center;
	width: 44px;
	height: 44px;
	border: 0;
	background: none;
	color: var(--bad);
}
.pay-line__x svg {
	width: 22px;
	height: 22px;
}
.pay-line__full {
	display: grid;
	grid-column: 1 / -1;
	gap: 8px;
}
.pay-transfer-fields {
	display: grid;
	grid-template-columns: repeat(auto-fit, minmax(160px, 1fr));
	gap: 8px 12px;
}
.pay-line__transfer label {
	display: flex;
	flex-direction: column;
	gap: 4px;
	font-size: 14px;
	font-weight: 600;
	color: var(--ink);
}
.pay-line__transfer input {
	width: 100%;
	min-height: 44px;
	padding: 0 12px;
	border: 2px solid var(--line-strong);
	border-radius: 10px;
	background: #fff;
	font-size: 16px;
	font-weight: 700;
	color: var(--ink);
}
.pay-line__transfer input:focus {
	border-color: var(--accent);
	outline: 0;
}
.pay-tag {
	display: flex;
	flex-wrap: wrap;
	align-items: center;
	gap: 6px 12px;
	padding: 8px 10px;
	border-radius: 8px;
	font-size: 14px;
}
.pay-tag--info {
	background: #eaf1fe;
	color: #16306b;
}
.pay-tag--warn {
	background: #fdf5e6;
}
.pay-tag--ok {
	background: #eaf6ee;
}
.pay-tag__sub {
	font-size: 13px;
	color: var(--soft);
}
.pay-bayar__nav {
	margin-top: 14px;
	padding-top: 12px;
	border-top: 1px solid var(--line);
}
.pay-bayar__aside {
	display: flex;
	min-height: 0;
	flex-direction: column;
	border-left: 1px solid var(--line);
	background: #f3f5f7;
}
.pay-aside__scroll {
	display: flex;
	flex: 1 1 auto;
	min-height: 0;
	flex-direction: column;
	gap: 12px;
	overflow-y: auto;
	padding: 16px 18px 8px;
}
.pay-aside__foot {
	display: grid;
	gap: 6px;
	padding: 10px 18px 16px;
	border-top: 1px solid var(--line);
	background: #f3f5f7;
}
.pay-tot {
	display: grid;
	gap: 6px;
}
.pay-tot__row {
	display: flex;
	justify-content: space-between;
	gap: 8px;
}
.pay-tot__label {
	font-size: 14px;
	color: var(--soft);
}
.pay-tot__big {
	font-size: 30px;
	font-weight: 800;
	line-height: 1.1;
}
.pay-cek {
	display: grid;
	gap: 8px;
}
.pay-trs {
	display: grid;
	gap: 2px;
	padding: 8px 10px;
	border: 1px solid var(--line-strong);
	border-radius: 8px;
	background: #fff;
	font-size: 14px;
}
.pay-trs__sub {
	font-size: 13px;
	color: var(--soft);
}
.pay-msgs {
	display: grid;
	gap: 8px;
}
.pay-msg {
	display: grid;
	gap: 8px;
	padding: 8px 10px;
	border-radius: 8px;
	font-size: 14px;
}
.pay-msg--bad {
	background: #fdecea;
	color: var(--bad);
}
.pay-msg--info {
	background: #fdf5e6;
}
.pay-msg--ok {
	background: #eaf6ee;
}
.pay-primary {
	min-height: 52px;
	border: 0;
	border-radius: 10px;
	background: var(--accent);
	font-size: 16px;
	font-weight: 700;
	color: #fff;
}
.pay-primary:disabled {
	background: #c3cad2;
	color: #fff;
	cursor: not-allowed;
}
.pay-hint {
	font-size: 14px;
	color: var(--soft);
}
.pay-fix {
	width: 100%;
	margin-bottom: 8px;
	padding: 10px 12px;
	border: 1px solid #fca5a5;
	border-radius: 8px;
	background: #fef2f2;
	color: #b91c1c;
	font-size: 14px;
	font-weight: 600;
	text-align: left;
}
</style>
