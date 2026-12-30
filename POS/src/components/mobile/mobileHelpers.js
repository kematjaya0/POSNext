import { formatCurrency } from "@/utils/currency"

// Amount in the SPG cart bar, same format as the cart totals (symbol + thousands).
export function cartBarAmount(total, currency) {
	return formatCurrency(Number.parseFloat(total || 0), currency)
}

// Tapping the "Jual" tab while already on Jual with the cart open returns to the catalog.
export function nextMobileTab(key, currentTab, cartView) {
	return { backToItems: key === "jual" && currentTab === "jual" && cartView === "cart" }
}

// Stock line on a phone catalog card. Same thresholds as composables/useStock:
// 0 or less = out, up to 10 = low, above = safe. An empty branch names the stock
// of the territory's other warehouses, which the cart can still pick.
export function mobileStockLine(qty, outside = 0) {
	const n = Math.floor(Number(qty) || 0)
	const other = Math.floor(Number(outside) || 0)
	if (n <= 0 && other > 0) return { level: "low", text: `Stok di gudang lain: ${other}` }
	if (n <= 0) return { level: "out", text: "Stok habis" }
	if (n <= 10) return { level: "low", text: `Stok ${n} · hampir habis` }
	return { level: "safe", text: `Stok ${n}` }
}
