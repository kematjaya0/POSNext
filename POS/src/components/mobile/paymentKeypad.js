import { useQuickAmounts } from "@/composables/useQuickAmounts"
import { computed } from "vue"

const MAX_AMOUNT = 999999999999

// Next "Uang diterima" after one key on the in-app keypad: a digit, "000" or "back".
// The amount is whole currency units; the keypad never produces decimals.
export function applyKey(current, key) {
	const now = Math.floor(Number(current) || 0)
	if (key === "back") return Math.floor(now / 10)
	if (key === "000") return Math.min(now * 1000, MAX_AMOUNT)
	if (!/^[0-9]$/.test(String(key))) return now
	return Math.min(now * 10 + Number(key), MAX_AMOUNT)
}

const NOTES = [5000, 10000, 50000, 100000]

// The notes a customer is likely to hand over for `due`: the next round figures above the
// bill, never the bill itself ("Uang pas" covers that). Small amounts (other currencies)
// fall back to the shared quick amounts.
export function noteAmounts(due, fallback = []) {
	const bill = Number(due) || 0
	if (bill <= 0) return []
	if (bill < 1000) return fallback.filter((a) => a > bill).slice(0, 3)
	const out = []
	for (const note of NOTES) {
		let up = Math.ceil(bill / note) * note
		if (up === bill) up += note // a round bill: the next note up, not the bill again
		if (!out.includes(up)) out.push(up)
	}
	return out.sort((a, b) => a - b).slice(0, 3)
}

export function useNoteAmounts(due, isCash) {
	const { quickAmounts } = useQuickAmounts(due, isCash)
	return computed(() => (isCash.value ? noteAmounts(due.value, quickAmounts.value) : []))
}

// "Rp 87.000": whole units with thousands dots, the way the cashier says it.
export function rupiah(amount, symbol = "Rp") {
	const n = Math.round(Number(amount) || 0)
	return `${symbol} ${n.toLocaleString("id-ID")}`
}
