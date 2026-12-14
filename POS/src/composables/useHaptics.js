import { isMobileUiActive } from "@/composables/useMotion"

// Short buzz on key actions (add to cart, save order, approve/reject). Android Chrome
// only: iOS has no navigator.vibrate. Never fires outside the phone layout.
export function canVibrate() {
	return typeof navigator !== "undefined" && typeof navigator.vibrate === "function"
}

export function haptic(ms = 10) {
	if (!isMobileUiActive() || !canVibrate()) return false
	try {
		return navigator.vibrate(ms) !== false
	} catch {
		return false
	}
}

export function useHaptics() {
	return { haptic, canVibrate }
}
