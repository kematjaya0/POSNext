import { isMobileUiActive, prefersReducedMotion } from "@/composables/useMotion"
import { nextTick } from "vue"

// Runs `update` (the state change that swaps the visible tab) inside a view transition
// on the phone layout: tabs cross-fade, Jual -> Keranjang slides ('forward'/'back').
// The header and bottom nav get their own transition names (mobile-motion.css), so
// the nav never moves. Without the View Transitions API the new content animates
// in with the Web Animations API instead. Desktop/cashier: just calls `update()`.
export function runTabTransition(update, direction = "fade") {
	if (!isMobileUiActive()) {
		update()
		return null
	}
	const dir = prefersReducedMotion() ? "fade" : direction
	const root = document.documentElement
	if (typeof document.startViewTransition === "function") {
		root.dataset.tabFx = dir
		const vt = document.startViewTransition(async () => {
			update()
			await nextTick()
		})
		const clear = () => {
			if (root.dataset.tabFx === dir) delete root.dataset.tabFx
		}
		vt.finished?.then(clear, clear)
		return vt
	}
	update()
	nextTick(() => {
		const body = document.querySelector("[data-test='mobile-body']")
		if (!body || typeof body.animate !== "function") return
		const from =
			dir === "forward" ? "translateX(24px)" : dir === "back" ? "translateX(-24px)" : "none"
		body.animate(
			[
				{ opacity: 0, transform: from },
				{ opacity: 1, transform: "none" },
			],
			{ duration: dir === "fade" ? 150 : 250, easing: "ease-out" },
		)
	})
	return null
}
