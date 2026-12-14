import { isMobileUiActive } from "@/composables/useMotion"
import { reactive } from "vue"

// One place for "Are you sure?". On the phone layout it opens the in-app ConfirmSheet
// (a decision needs a sheet, not a toast); everywhere else it is the browser confirm
// exactly as before. Resolves to true/false.
export const confirmState = reactive({
	open: false,
	title: "",
	message: "",
	confirmLabel: "",
	cancelLabel: "",
	danger: false,
})

const t = (s) => (typeof __ === "function" ? __(s) : s)
let resolver = null

export function confirmAction(options, nativeText) {
	if (!isMobileUiActive()) {
		return Promise.resolve(window.confirm(nativeText ?? options.message ?? options.title))
	}
	if (resolver) resolver(false)
	Object.assign(confirmState, {
		title: options.title || "",
		message: options.message || "",
		confirmLabel: options.confirmLabel || t("Ya"),
		cancelLabel: options.cancelLabel || t("Tidak"),
		danger: Boolean(options.danger),
		open: true,
	})
	return new Promise((resolve) => {
		resolver = resolve
	})
}

export function answerConfirm(value) {
	confirmState.open = false
	const done = resolver
	resolver = null
	done?.(Boolean(value))
}
