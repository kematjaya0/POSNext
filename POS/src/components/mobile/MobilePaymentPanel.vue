<template>
	<!-- Phone payment (Kepala Toko / SPG layout). PaymentDialog owns every rule and all state;
	     this only shows it and reports taps. Three roots on purpose: the dialog's grid places
	     them (total, then its method pills, then this entry area, the Bayar bar last) and the
	     Bayar bar can stay sticky across the whole grid. -->
	<div class="pay-total order-1 flex items-baseline justify-between gap-2 text-start" data-test="pay-total">
		<div class="text-sm font-medium text-[#5F6B78]">{{ labels.total }}</div>
		<div class="text-[28px] leading-tight font-bold text-[#36414C]" data-test="pay-total-value">
			{{ money(total) }}
		</div>
	</div>

	<div
		v-if="notice"
		class="order-2 rounded-xl border border-[#F5B969] bg-[#FFF8EC] px-3 py-2 text-start text-xs font-medium leading-5 text-[#7C3A06]"
		data-test="cod-no-dp-notice"
	>
		<p class="m-0">{{ notice }}</p>
		<p v-if="noticeBold" class="m-0 mt-1 font-bold" data-test="cod-no-dp-bold">{{ noticeBold }}</p>
	</div>

	<div class="pay-entry order-3 flex flex-col gap-2" data-test="pay-entry">
		<div
			v-if="showRows"
			class="flex flex-col gap-1"
			data-test="pay-rows"
		>
			<div
				v-for="(entry, i) in entries"
				:key="entry.mode_of_payment + i"
				class="flex items-center rounded-xl border bg-white"
				:class="entry.mode_of_payment === methodName ? 'border-[#DC4C31]' : 'border-gray-200'"
				data-test="pay-row"
			>
				<button
					type="button"
					class="flex min-h-[44px] flex-1 items-center justify-between gap-2 px-3 text-start"
					data-test="pay-row-select"
					@click="emit('select-entry', entry)"
				>
					<span class="truncate text-sm font-medium text-[#36414C]">{{ labelOf(entry.mode_of_payment) }}</span>
					<span class="text-sm font-semibold text-[#36414C]">{{ money(entry.amount) }}</span>
				</button>
				<button
					type="button"
					class="flex h-11 w-11 flex-none items-center justify-center text-[#5F6B78]"
					:aria-label="labels.remove"
					data-test="pay-row-remove"
					@click="emit('remove', entry)"
				>
					<MobileIcon name="x" class="h-5 w-5" />
				</button>
			</div>
		</div>

		<div class="rounded-2xl bg-white px-4 py-2 text-end shadow-[0_0_0_1px_#e5e7eb]" data-test="pay-display">
			<div class="text-start text-xs font-medium text-[#5F6B78]" data-test="pay-display-label">
				{{ methodName ? labels.received + " · " + labelOf(methodName) : labels.pickMethod }}
			</div>
			<div
				class="text-[36px] leading-tight font-bold tabular-nums"
				:class="amount > 0 ? 'text-[#36414C]' : 'text-[#9AA3AD]'"
				data-test="pay-amount"
			>
				{{ money(amount) }}
			</div>
			<div
				class="min-h-[26px] text-start text-lg font-bold"
				:class="statusTone === 'ok' ? 'text-[#2F6B4F]' : statusTone === 'due' ? 'text-[#DC4C31]' : 'text-[#5F6B78]'"
				data-test="pay-status"
				:data-tone="statusTone"
			>
				{{ statusText }}
			</div>
		</div>

		<div v-if="methodName" class="flex gap-2" data-test="pay-quick">
			<button
				type="button"
				class="min-h-[44px] flex-1 rounded-xl border-2 border-[#DC4C31] bg-white px-2 text-sm font-semibold text-[#B83A23] disabled:opacity-40"
				:disabled="due <= 0 || busy"
				data-test="pay-pas"
				@click="emit('pas')"
			>
				{{ labels.pas }}
			</button>
			<button
				v-for="note in notes"
				:key="note"
				type="button"
				class="min-h-[44px] flex-1 rounded-xl border border-gray-300 bg-white px-2 text-sm font-semibold text-[#36414C] disabled:opacity-40"
				:disabled="exactOnly || busy"
				data-test="pay-note"
				@click="emit('set-amount', note)"
			>
				{{ plain(note) }}
			</button>
		</div>
		<p v-if="exactOnly && methodName" class="text-start text-xs text-[#5F6B78]" data-test="pay-exact-note">
			{{ labels.exactOnly }}
		</p>

		<div class="grid grid-cols-3 gap-1.5 select-none" data-test="pay-keypad">
			<button
				v-for="key in KEYS"
				:key="key"
				type="button"
				class="pay-key flex h-14 min-h-[56px] touch-manipulation items-center justify-center rounded-xl border border-gray-200 bg-white text-2xl font-semibold text-[#36414C] disabled:opacity-40"
				:disabled="!methodName || exactOnly || busy"
				:data-key="key"
				:aria-label="key === 'back' ? labels.back : key"
				@click="press(key)"
			>
				<MobileIcon v-if="key === 'back'" name="delete" class="h-6 w-6" />
				<template v-else>{{ key }}</template>
			</button>
		</div>
	</div>

	<div
		class="pay-bar order-5 sticky bottom-0 z-10 -mx-1 flex flex-col gap-1.5 border-t border-gray-200 bg-white px-1 pt-2 pb-[max(0.5rem,env(safe-area-inset-bottom))]"
		data-test="pay-bar"
	>
		<button
			v-if="allowCredit"
			type="button"
			class="min-h-[44px] rounded-xl border border-gray-300 bg-white px-3 text-sm font-semibold text-[#36414C] disabled:opacity-40"
			:disabled="busy"
			data-test="pay-credit"
			@click="emit('credit')"
		>
			{{ labels.credit }}
		</button>
		<button
			v-if="hint && hintFix"
			type="button"
			class="rounded-lg border border-[#F0C4BA] bg-[#FBEDEA] px-3 py-2 text-start text-sm font-semibold text-[#B83A23] break-words"
			data-test="pay-hint"
			@click="emit('fix')"
		>
			{{ hint }}
		</button>
		<p v-else-if="hint" class="text-start text-xs font-medium text-[#DC4C31] break-words" data-test="pay-hint">
			{{ hint }}
		</p>
		<button
			type="button"
			class="pay-submit flex h-14 min-h-[56px] items-center justify-center gap-2 rounded-xl bg-[#B83A23] px-4 text-lg font-bold text-white disabled:opacity-40"
			:disabled="!canPay || busy"
			:aria-busy="busy ? 'true' : 'false'"
			data-test="pay-submit"
			@click="emit('pay')"
		>
			<MobileSpinner v-if="busy" />
			<span>{{ busy ? labels.busy : payLabel }}</span>
		</button>
	</div>
</template>

<script setup>
import MobileIcon from "@/components/mobile/MobileIcon.vue"
import MobileSpinner from "@/components/mobile/MobileSpinner.vue"
import { applyKey, rupiah, useNoteAmounts } from "@/components/mobile/paymentKeypad"
import { computed } from "vue"

const props = defineProps({
	total: { type: Number, default: 0 },
	symbol: { type: String, default: "Rp" },
	methodName: { type: String, default: "" },
	/** what the selected method has been given so far */
	amount: { type: Number, default: 0 },
	/** what the selected method has to cover: bill minus the other methods */
	due: { type: Number, default: 0 },
	remaining: { type: Number, default: 0 },
	change: { type: Number, default: 0 },
	overpayAllowed: { type: Boolean, default: true },
	isCash: { type: Boolean, default: true },
	exactOnly: { type: Boolean, default: false },
	entries: { type: Array, default: () => [] },
	canPay: { type: Boolean, default: false },
	busy: { type: Boolean, default: false },
	payLabel: { type: String, default: "Bayar" },
	hint: { type: String, default: "" },
	notice: { type: String, default: "" },
	noticeBold: { type: String, default: "" },
	hintFix: { type: Boolean, default: false },
	allowCredit: { type: Boolean, default: false },
	/** shown names of the modes of payment, as on the pills (e.g. Cash -> Tunai) */
	modeLabels: { type: Object, default: () => ({}) },
})
const emit = defineEmits(["set-amount", "pas", "remove", "select-entry", "pay", "credit", "fix"])

const KEYS = ["1", "2", "3", "4", "5", "6", "7", "8", "9", "000", "0", "back"]

const labels = {
	total: __("Total tagihan"),
	received: __("Uang diterima"),
	pickMethod: __("Pilih metode bayar di atas"),
	pas: __("Uang pas"),
	back: __("Hapus angka"),
	remove: __("Hapus pembayaran"),
	exactOnly: __("Metode ini hanya boleh tepat sesuai tagihan: pakai Uang pas."),
	credit: __("Bayar nanti (piutang)"),
	busy: __("Memproses..."),
}

const notes = useNoteAmounts(
	computed(() => props.due),
	computed(() => props.isCash)
)

// The selected method's own amount is already the big number: list the payments only when
// there is something else to see, edit or remove (a split, or another method's amount).
const showRows = computed(
	() =>
		props.entries.length > 1 ||
		(props.entries.length === 1 && props.entries[0].mode_of_payment !== props.methodName)
)

const labelOf = (mode) => props.modeLabels[mode] || mode
const money = (n) => rupiah(n, props.symbol)
const plain = (n) => Math.round(n).toLocaleString("id-ID")

// Live line under the amount: change in the success colour, a shortfall in the accent.
const statusTone = computed(() => {
	if (props.change > 0) return props.overpayAllowed ? "ok" : "due"
	if (props.remaining > 0) return "due"
	return props.amount > 0 ? "ok" : "muted"
})
const statusText = computed(() => {
	if (props.change > 0) {
		return props.overpayAllowed
			? __("Kembalian {0}", [money(props.change)])
			: __("Kelebihan {0}: hanya tunai yang boleh lebih", [money(props.change)])
	}
	if (props.remaining > 0) {
		return __("Kurang {0}", [money(props.remaining)])
	}
	return props.amount > 0 ? __("Uang pas") : ""
})

function press(key) {
	if (!props.methodName || props.exactOnly || props.busy) return
	emit("set-amount", applyKey(props.amount, key))
}
</script>
