// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest"

vi.mock("frappe-ui", () => ({ createResource: (options) => ({ options, fetch: vi.fn() }) }))

import { applyShiftData, shiftState, useShift } from "@/composables/useShift"

const SHIFT = {
	pos_opening_shift: { name: "POSA-1", period_start_date: "2026-12-23 08:00:00" },
	pos_profile: { name: "UTAMA 1" },
	company: { name: "PT" },
	server_now: "2026-12-23 09:00:00",
}
const LAMA = { name: "POSA-22", pos_profile: "UTAMA 2" }

describe("useShift: Kepala Toko order mode", () => {
	beforeEach(() => {
		localStorage.clear()
		applyShiftData(null)
	})

	it("has no cashier picked yet: order mode, no open shift, old shift reported", () => {
		applyShiftData({ spg_mode: true, kepala_toko: true, shift_lama: LAMA })
		const { isSpgMode, isKepalaToko, hasOpenShift, shiftLama } = useShift()
		expect([isSpgMode.value, isKepalaToko.value, hasOpenShift.value]).toEqual([true, true, false])
		expect(shiftLama.value).toEqual(LAMA)
	})

	it("an SPG and a cashier are not Kepala Toko", () => {
		const { isSpgMode, isKepalaToko, shiftLama } = useShift()
		applyShiftData({ ...SHIFT, spg_mode: true })
		expect([isSpgMode.value, isKepalaToko.value]).toEqual([true, false])
		applyShiftData(SHIFT)
		expect([isSpgMode.value, isKepalaToko.value, shiftLama.value]).toEqual([false, false, null])
	})

	it("stays in order mode when the server is unreachable (cached shift)", () => {
		applyShiftData({ ...SHIFT, spg_mode: true, kepala_toko: true, shift_lama: null })
		const { checkOpeningShift, isSpgMode, isKepalaToko } = useShift()
		shiftState.value = { ...shiftState.value, spgMode: false, kepalaToko: false, isOpen: false }
		vi.spyOn(console, "error").mockImplementation(() => {})
		checkOpeningShift.options.onError(new Error("offline"))
		expect([isSpgMode.value, isKepalaToko.value]).toEqual([true, true])
	})
})
