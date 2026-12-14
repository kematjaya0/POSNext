// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

globalThis.__ = (s, args = []) => String(s).replace(/\{(\d+)\}/g, (_, i) => args[i])

import { bumpElement, flyToCart } from "@/composables/useCartFx"
import { answerConfirm, confirmAction, confirmState } from "@/composables/useConfirm"
import { canVibrate, haptic } from "@/composables/useHaptics"
import { useBusy } from "@/composables/useBusy"
import { shouldDismiss, useSheetDrag } from "@/composables/useSheetDrag"
import { runTabTransition } from "@/composables/useTabTransition"
import { SHOW_AFTER, useTopProgress } from "@/composables/useTopProgress"

const setPhone = (on) => document.body.classList.toggle("pos-mobile-ui", on)
const reduced = (on) => {
	window.matchMedia = vi.fn(() => ({ matches: on }))
}

beforeEach(() => {
	setPhone(false)
	reduced(false)
	document.body.innerHTML = ""
	delete document.documentElement.dataset.tabFx
})
afterEach(() => {
	vi.useRealTimers()
	vi.restoreAllMocks()
	delete document.startViewTransition
	delete navigator.vibrate
})

describe("haptic guard (T6.1)", () => {
	it("does nothing on desktop even when vibrate exists", () => {
		navigator.vibrate = vi.fn(() => true)
		expect(haptic(10)).toBe(false)
		expect(navigator.vibrate).not.toHaveBeenCalled()
	})
	it("does nothing on the phone layout without navigator.vibrate (iOS)", () => {
		setPhone(true)
		expect(canVibrate()).toBe(false)
		expect(haptic(10)).toBe(false)
	})
	it("buzzes on the phone layout when supported", () => {
		setPhone(true)
		navigator.vibrate = vi.fn(() => true)
		expect(haptic(12)).toBe(true)
		expect(navigator.vibrate).toHaveBeenCalledWith(12)
	})
	it("never throws when vibrate throws", () => {
		setPhone(true)
		navigator.vibrate = vi.fn(() => {
			throw new Error("blocked")
		})
		expect(haptic()).toBe(false)
	})
})

describe("sheet drag (T6.3)", () => {
	it("closes past 30% of the height or on a fast flick, not otherwise", () => {
		expect(shouldDismiss({ dy: 100, height: 300 })).toBe(true)
		expect(shouldDismiss({ dy: 60, height: 300 })).toBe(false)
		expect(shouldDismiss({ dy: 20, height: 300, velocity: 1 })).toBe(true)
		expect(shouldDismiss({ dy: -50, height: 300, velocity: 2 })).toBe(false)
		expect(shouldDismiss({ dy: 0, height: 0 })).toBe(false)
	})
	const ptr = (type, clientY, t) => {
		const e = Object.assign(new Event(type), { pointerId: 1, clientY })
		Object.defineProperty(e, "timeStamp", { value: t })
		return e
	}
	function drag(dy, ms = 400) {
		vi.useFakeTimers()
		const sheet = { value: document.createElement("div") }
		sheet.value.getBoundingClientRect = () => ({ height: 300 })
		const onClose = vi.fn()
		const { onPointerDown } = useSheetDrag({ sheet, onClose })
		onPointerDown({ pointerId: 1, clientY: 0, timeStamp: 0, currentTarget: document.body })
		window.dispatchEvent(ptr("pointermove", dy, ms))
		window.dispatchEvent(ptr("pointerup", dy, ms))
		vi.advanceTimersByTime(300)
		return { sheet: sheet.value, onClose }
	}
	it("dragging the handle down far enough closes the sheet", () => {
		const { onClose } = drag(150)
		expect(onClose).toHaveBeenCalledTimes(1)
	})
	it("a short slow drag springs back and does not close", () => {
		const { sheet, onClose } = drag(40)
		expect(onClose).not.toHaveBeenCalled()
		expect(sheet.style.transform).toBe("")
	})
})

describe("busy state blocks a second tap (T6.6)", () => {
	it("runs the action once while the first is in flight", async () => {
		const { busy, run } = useBusy()
		let release
		let calls = 0
		const action = vi.fn(() =>
			++calls === 1 ? new Promise((r) => (release = r)) : Promise.resolve("again"),
		)
		const first = run(action)
		expect(busy.value).toBe(true)
		const second = await run(action)
		expect(second).toBeUndefined()
		expect(action).toHaveBeenCalledTimes(1)
		release("ok")
		expect(await first).toBe("ok")
		expect(busy.value).toBe(false)
		await run(action)
		expect(action).toHaveBeenCalledTimes(2)
	})
	it("releases the lock when the action fails", async () => {
		const { busy, run } = useBusy()
		await expect(run(() => Promise.reject(new Error("x")))).rejects.toThrow("x")
		expect(busy.value).toBe(false)
	})
})

describe("top progress bar (T6.6)", () => {
	it("stays hidden for loads faster than 300 ms, shows for slower ones", async () => {
		vi.useFakeTimers()
		const { visible, track } = useTopProgress()
		const quick = track(() => new Promise((r) => setTimeout(r, SHOW_AFTER - 100)))
		vi.advanceTimersByTime(SHOW_AFTER - 100)
		await quick
		expect(visible.value).toBe(false)
		vi.advanceTimersByTime(1000)
		expect(visible.value).toBe(false)

		const slow = track(() => new Promise((r) => setTimeout(r, 800)))
		vi.advanceTimersByTime(SHOW_AFTER + 10)
		expect(visible.value).toBe(true)
		vi.advanceTimersByTime(600)
		await slow
		expect(visible.value).toBe(false)
	})
})

describe("confirm -> sheet on the phone (T6.7)", () => {
	it("desktop uses the browser confirm with the native text", async () => {
		window.confirm = vi.fn(() => true)
		await expect(confirmAction({ title: "Judul", message: "Pesan" }, "Teks asli")).resolves.toBe(true)
		expect(window.confirm).toHaveBeenCalledWith("Teks asli")
		expect(confirmState.open).toBe(false)
	})
	it("phone opens the sheet and resolves with the answer, no native dialog", async () => {
		setPhone(true)
		window.confirm = vi.fn(() => true)
		const yes = confirmAction({ title: "Hapus?", danger: true })
		expect(confirmState.open).toBe(true)
		expect(confirmState.title).toBe("Hapus?")
		expect(confirmState.danger).toBe(true)
		answerConfirm(true)
		await expect(yes).resolves.toBe(true)
		expect(confirmState.open).toBe(false)
		const no = confirmAction({ title: "Lagi?" })
		answerConfirm(false)
		await expect(no).resolves.toBe(false)
		expect(window.confirm).not.toHaveBeenCalled()
	})
	it("a new question cancels the previous one", async () => {
		setPhone(true)
		const first = confirmAction({ title: "A" })
		const second = confirmAction({ title: "B" })
		await expect(first).resolves.toBe(false)
		answerConfirm(true)
		await expect(second).resolves.toBe(true)
	})
})

describe("add-to-cart effects (T6.2)", () => {
	const rect = { left: 10, top: 10, width: 40, height: 40 }
	const bar = () => {
		const el = document.createElement("div")
		el.getBoundingClientRect = () => ({ left: 0, top: 700, width: 390, height: 52 })
		el.animate = vi.fn(() => ({ finished: Promise.resolve() }))
		document.body.appendChild(el)
		return el
	}
	it("flies a dot and bumps on the phone", async () => {
		setPhone(true)
		const target = bar()
		HTMLElement.prototype.animate = vi.fn(() => ({ finished: Promise.resolve() }))
		expect(flyToCart({ fromRect: rect, toEl: target, src: "/a.png" })).toBe(true)
		expect(document.querySelector("[data-test='fly-dot']")).not.toBeNull()
		expect(bumpElement(target)).toBe(true)
		await Promise.resolve()
		await Promise.resolve()
		expect(document.querySelector("[data-test='fly-dot']")).toBeNull()
		delete HTMLElement.prototype.animate
	})
	it("skips both on desktop and with reduced motion", () => {
		const target = bar()
		expect(flyToCart({ fromRect: rect, toEl: target })).toBe(false)
		expect(bumpElement(target)).toBe(false)
		setPhone(true)
		reduced(true)
		expect(flyToCart({ fromRect: rect, toEl: target })).toBe(false)
		expect(bumpElement(target)).toBe(false)
		expect(document.querySelector("[data-test='fly-dot']")).toBeNull()
	})
})

describe("tab transition (T6.5)", () => {
	it("desktop: just runs the update synchronously", () => {
		const update = vi.fn()
		document.startViewTransition = vi.fn()
		runTabTransition(update, "forward")
		expect(update).toHaveBeenCalledTimes(1)
		expect(document.startViewTransition).not.toHaveBeenCalled()
	})
	it("phone: runs the update inside a view transition with the direction", async () => {
		setPhone(true)
		const update = vi.fn()
		let seenDir
		document.startViewTransition = vi.fn((cb) => {
			seenDir = document.documentElement.dataset.tabFx
			cb()
			return { finished: Promise.resolve() }
		})
		runTabTransition(update, "forward")
		expect(seenDir).toBe("forward")
		expect(update).toHaveBeenCalledTimes(1)
		await Promise.resolve()
		await Promise.resolve()
		expect(document.documentElement.dataset.tabFx).toBeUndefined()
	})
	it("reduced motion turns a slide into a fade", () => {
		setPhone(true)
		reduced(true)
		let seenDir
		document.startViewTransition = vi.fn((cb) => {
			seenDir = document.documentElement.dataset.tabFx
			cb()
			return { finished: Promise.resolve() }
		})
		runTabTransition(() => {}, "back")
		expect(seenDir).toBe("fade")
	})
	it("without the API the update still runs", () => {
		setPhone(true)
		const update = vi.fn()
		runTabTransition(update, "fade")
		expect(update).toHaveBeenCalledTimes(1)
	})
})

