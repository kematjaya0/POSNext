// Shared guards for the phone-only motion effects (Phase 6). Everything animated
// checks isMobileUiActive() first, so desktop and the cashier never see an effect,
// and prefersReducedMotion() so every effect has a calm fallback.

export function isMobileUiActive() {
	return typeof document !== "undefined" && Boolean(document.body?.classList.contains("pos-mobile-ui"))
}

export function prefersReducedMotion() {
	return (
		typeof window !== "undefined" &&
		typeof window.matchMedia === "function" &&
		window.matchMedia("(prefers-reduced-motion: reduce)").matches
	)
}
