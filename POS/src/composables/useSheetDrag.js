import { prefersReducedMotion } from "@/composables/useMotion"
import { ref } from "vue"

const CLOSE_FRACTION = 0.3 // drag past 30% of the sheet height closes it
const FLICK_SPEED = 0.6 // px per ms: a quick flick closes it too

// dy: how far the sheet was dragged down (px); velocity: px/ms at release.
export function shouldDismiss({ dy, height, velocity = 0 }) {
	if (!(dy > 0) || !(height > 0)) return false
	return dy > height * CLOSE_FRACTION || velocity > FLICK_SPEED
}

// Drag-to-close for a bottom sheet. Bind `onPointerDown` to the grab handle zone
// (give it touch-action: none). `sheet` / `overlay` are refs to the elements.
export function useSheetDrag({ sheet, overlay, onClose }) {
	const dragging = ref(false)
	let startY = 0
	let lastY = 0
	let lastT = 0
	let velocity = 0
	let pointerId = null
	let handleEl = null

	function setOffset(dy) {
		const el = sheet.value
		if (!el) return
		el.style.transition = "none"
		el.style.transform = `translateY(${Math.max(0, dy)}px)`
		if (overlay?.value) {
			const h = el.getBoundingClientRect().height || 1
			overlay.value.style.opacity = String(Math.max(0, 1 - dy / h))
			overlay.value.style.transition = "none"
		}
	}

	function settle(toPx, ms, done) {
		const el = sheet.value
		if (!el) return done?.()
		const time = prefersReducedMotion() ? 0 : ms
		el.style.transition = time ? `transform ${time}ms ease-out` : "none"
		el.style.transform = `translateY(${toPx}px)`
		if (overlay?.value) {
			overlay.value.style.transition = time ? `opacity ${time}ms ease-out` : "none"
			overlay.value.style.opacity = toPx > 0 ? "0" : "1"
		}
		if (time) setTimeout(() => done?.(), time)
		else done?.()
	}

	function onMove(event) {
		if (event.pointerId !== pointerId) return
		const now = event.timeStamp || Date.now()
		const dt = now - lastT
		if (dt > 0) velocity = (event.clientY - lastY) / dt
		lastY = event.clientY
		lastT = now
		setOffset(event.clientY - startY)
	}

	function onUp(event) {
		if (event.pointerId !== pointerId) return
		cleanup()
		dragging.value = false
		const el = sheet.value
		const height = el?.getBoundingClientRect().height || 0
		const dy = event.clientY - startY
		if (shouldDismiss({ dy, height, velocity })) {
			settle(height || 600, 180, () => onClose?.())
		} else {
			settle(0, 200, () => {
				if (el) {
					el.style.transition = ""
					el.style.transform = ""
				}
				if (overlay?.value) {
					overlay.value.style.transition = ""
					overlay.value.style.opacity = ""
				}
			})
		}
	}

	function cleanup() {
		window.removeEventListener("pointermove", onMove)
		window.removeEventListener("pointerup", onUp)
		window.removeEventListener("pointercancel", onUp)
		pointerId = null
		handleEl = null
	}

	function onPointerDown(event) {
		if (pointerId !== null) return
		pointerId = event.pointerId
		handleEl = event.currentTarget
		startY = lastY = event.clientY
		lastT = event.timeStamp || Date.now()
		velocity = 0
		dragging.value = true
		window.addEventListener("pointermove", onMove)
		window.addEventListener("pointerup", onUp)
		window.addEventListener("pointercancel", onUp)
	}

	return { dragging, onPointerDown }
}
