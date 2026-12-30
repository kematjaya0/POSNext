import { describe, expect, it } from "vitest"
import { cartBarAmount, mobileStockLine, nextMobileTab } from "@/components/mobile/mobileHelpers"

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

describe("mobileStockLine", () => {
	it("plenty of stock is safe", () => {
		expect(mobileStockLine(24)).toEqual({ level: "safe", text: "Stok 24" })
	})
	it("up to 10 is low and says so", () => {
		expect(mobileStockLine(3)).toEqual({ level: "low", text: "Stok 3 · hampir habis" })
		expect(mobileStockLine(10).level).toBe("low")
		expect(mobileStockLine(11).level).toBe("safe")
	})
	it("zero, negative or missing is out", () => {
		expect(mobileStockLine(0).text).toBe("Stok habis")
		expect(mobileStockLine(-2).level).toBe("out")
		expect(mobileStockLine(undefined).level).toBe("out")
	})
	it("an empty branch names the stock of other warehouses", () => {
		expect(mobileStockLine(0, 8)).toEqual({ level: "low", text: "Stok di gudang lain: 8" })
		expect(mobileStockLine(0, 0.4).text).toBe("Stok habis")
		expect(mobileStockLine(3, 8).text).toBe("Stok 3 · hampir habis")
	})
	it("rounds fractions down like the stock badge", () => {
		expect(mobileStockLine(24.9).text).toBe("Stok 24")
	})
})
