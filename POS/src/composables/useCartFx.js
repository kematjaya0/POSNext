import { isMobileUiActive, prefersReducedMotion } from "@/composables/useMotion"

const FLY_MS = 350
const BUMP_MS = 200

function canAnimate(el) {
	return Boolean(el) && typeof el.animate === "function"
}

// 1 -> 1.15 -> 1 on the cart bar count/total. Skipped on desktop and for reduced motion.
export function bumpElement(el) {
	if (!isMobileUiActive() || prefersReducedMotion() || !canAnimate(el)) return false
	el.animate(
		[{ transform: "scale(1)" }, { transform: "scale(1.15)" }, { transform: "scale(1)" }],
		{ duration: BUMP_MS, easing: "ease-out" },
	)
	return true
}

// A small clone of the item thumbnail flies from the card to the cart bar.
// fromRect: DOMRect of the thumbnail; toEl: the cart bar; src: image url or ""
export function flyToCart({ fromRect, toEl, src = "" }) {
	if (!isMobileUiActive() || prefersReducedMotion() || !fromRect || !canAnimate(toEl)) return false
	const to = toEl.getBoundingClientRect()
	const size = 28
	const dot = document.createElement("div")
	dot.setAttribute("data-test", "fly-dot")
	dot.setAttribute("aria-hidden", "true")
	dot.style.cssText = [
		"position:fixed",
		`left:${fromRect.left + fromRect.width / 2 - size / 2}px`,
		`top:${fromRect.top + fromRect.height / 2 - size / 2}px`,
		`width:${size}px`,
		`height:${size}px`,
		"border-radius:9999px",
		"z-index:9990",
		"pointer-events:none",
		"background:#DC4C31",
		"will-change:transform,opacity",
	].join(";")
	if (src) {
		dot.style.backgroundImage = `url("${String(src).replace(/"/g, "%22")}")`
		dot.style.backgroundSize = "cover"
		dot.style.backgroundPosition = "center"
	}
	document.body.appendChild(dot)
	const dx = to.left + Math.min(to.width, 120) / 2 - (fromRect.left + fromRect.width / 2)
	const dy = to.top + to.height / 2 - (fromRect.top + fromRect.height / 2)
	const anim = dot.animate(
		[
			{ transform: "translate(0,0) scale(1)", opacity: 1 },
			{ transform: `translate(${dx}px,${dy}px) scale(.35)`, opacity: 0.4 },
		],
		{ duration: FLY_MS, easing: "cubic-bezier(.4,0,.2,1)", fill: "forwards" },
	)
	const cleanup = () => dot.remove()
	if (anim?.finished?.then) anim.finished.then(cleanup, cleanup)
	else setTimeout(cleanup, FLY_MS)
	return true
}
