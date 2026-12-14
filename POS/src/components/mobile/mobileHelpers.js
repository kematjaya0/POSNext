import { formatCurrency } from "@/utils/currency"

// Amount in the SPG cart bar, same format as the cart totals (symbol + thousands).
export function cartBarAmount(total, currency) {
	return formatCurrency(Number.parseFloat(total || 0), currency)
}

// Tapping the "Jual" tab while already on Jual with the cart open returns to the catalog.
export function nextMobileTab(key, currentTab, cartView) {
	return { backToItems: key === "jual" && currentTab === "jual" && cartView === "cart" }
}
