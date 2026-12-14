import { describe, expect, it } from "vitest"
import { cartBarAmount, nextMobileTab } from "@/components/mobile/mobileHelpers"

describe("cartBarAmount", () => {
	it("uses the POS currency format (symbol, thousands, decimals)", () => {
		expect(cartBarAmount(100000, "IDR")).toBe("Rp 100,000.00")
		expect(cartBarAmount("1540000", "IDR")).toBe("Rp 1,540,000.00")
	})
	it("treats empty as zero", () => {
		expect(cartBarAmount(null, "IDR")).toBe("Rp 0.00")
	})
})

describe("nextMobileTab", () => {
	it("Jual tapped from the cart view returns to the catalog", () => {
		expect(nextMobileTab("jual", "jual", "cart").backToItems).toBe(true)
	})
	it("Jual tapped on the catalog or from another tab changes nothing", () => {
		expect(nextMobileTab("jual", "jual", "items").backToItems).toBe(false)
		expect(nextMobileTab("jual", "pesanan", "cart").backToItems).toBe(false)
	})
	it("other tabs never go back to the catalog", () => {
		expect(nextMobileTab("pesanan", "jual", "cart").backToItems).toBe(false)
	})
})
