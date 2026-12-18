// Pure helpers for the phone "Stok gudang" page (physical stock, per warehouse, per UOM)

export const TANPA_BRAND = "__tanpa_brand__"

// Up to 2 decimals, Indonesian grouping: 1234.5 -> "1.234,5"
export function formatQty(value) {
	const n = Math.round((Number(value) || 0) * 100) / 100
	return n.toLocaleString("id-ID", { maximumFractionDigits: 2 })
}

// "2 Dus · 0,5 Karton" (stock UOM is shown separately)
export function uomsText(uoms) {
	return (uoms || []).map((u) => `${formatQty(u.qty)} ${u.uom}`).join(" · ")
}

// "Toko Sidoarjo 12 · Gudang Sidoarjo 24"
export function sebaranText(sebaran) {
	return (sebaran || []).map((s) => `${s.label} ${formatQty(s.qty)}`).join(" · ")
}

export function brandLabel(brand, tanpaText = "Tanpa brand", semuaText = "Semua") {
	if (brand === null || brand === undefined || brand === "") return semuaText
	return brand === TANPA_BRAND ? tanpaText : brand
}

export function ringkasGudang(selected, total) {
	return `${selected} dari ${total}`
}
