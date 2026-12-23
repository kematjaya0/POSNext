<template>
	<Teleport to="body">
		<div class="contents">
		<!-- Phone layout: snackbar above the bottom nav and above sheets, swipe sideways to dismiss -->
		<Transition name="snack">
			<div
				v-if="showToast && toastNotification && toastNotification.mobile"
				class="snack-host pointer-events-none fixed inset-x-0 z-[9999] flex justify-center px-3"
				:style="{ bottom: snackBottom }"
				data-test="snackbar-host"
			>
				<div
					ref="snackEl"
					:class="['snack select-none pointer-events-auto flex w-full max-w-md items-start gap-3 rounded-xl p-3 shadow-xl', toastStyles.container]"
					role="status"
					style="touch-action: pan-y"
					data-test="snackbar"
					@pointerdown="onSnackDown"
				>
					<FeatherIcon :name="toastStyles.icon" :class="['mt-0.5 h-5 w-5 flex-shrink-0', toastStyles.iconColor]" />
					<div class="min-w-0 flex-1">
						<p
							:class="['snack-message text-sm', toastStyles.messageColor, toastNotification.persistent ? 'whitespace-pre-line break-words' : 'line-clamp-2']"
							data-test="snackbar-message"
						>
							{{ toastNotification.message }}
						</p>
						<p v-if="toastQueue.length" class="mt-1 text-xs text-gray-500" data-test="snackbar-more">
							{{ __("+{0} pesan lagi", [toastQueue.length]) }}
						</p>
					</div>
					<button
						type="button"
						class="-m-2 flex h-11 w-11 flex-shrink-0 items-center justify-center"
						:aria-label="__('Tutup')"
						data-test="snackbar-close"
						@click="hideToast"
					>
						<FeatherIcon name="x" :class="['h-4 w-4', toastStyles.closeColor]" />
					</button>
				</div>
			</div>
		</Transition>
		<Transition v-if="!(toastNotification && toastNotification.mobile)" :name="isRTL ? 'toast-slide-rtl' : 'toast-slide-ltr'">
			<div v-if="showToast && toastNotification" class="fixed top-4 end-4 z-[9999] max-w-md">
				<div
					:class="[
						'rounded-lg shadow-xl p-4 flex items-start gap-3',
						toastStyles.container,
					]"
				>
					<div class="flex-shrink-0">
						<FeatherIcon
							:name="toastStyles.icon"
							:class="['w-5 h-5', toastStyles.iconColor]"
						/>
					</div>
					<div class="flex-1 min-w-0">
						<p :class="['text-sm font-semibold', toastStyles.titleColor]">
							{{ toastNotification.title }}
						</p>
						<p :class="['text-sm mt-1', toastStyles.messageColor]">
							{{ toastNotification.message }}
						</p>
					</div>
					<button @click="hideToast" class="flex-shrink-0">
						<FeatherIcon name="x" :class="['w-4 h-4', toastStyles.closeColor]" />
					</button>
				</div>
			</div>
		</Transition>
		</div>
	</Teleport>
</template>

<script setup>
import { computed, nextTick, onBeforeUnmount, ref, watch } from "vue";
import { useToast } from "@/composables/useToast";
import { useLocale } from "@/composables/useLocale";
import { FeatherIcon } from "frappe-ui";

const { toastNotification, showToast, toastQueue, hideToast } = useToast();
const { isRTL } = useLocale();

// Sits just above the cart bar / bottom nav, or above the button row of an open popup,
// so it never covers a tap target there
const snackBottom = ref("calc(env(safe-area-inset-bottom) + 76px)");

function placeSnack() {
	const popup = [...document.querySelectorAll(".dialog-content")].pop();
	const anchor =
		popup?.querySelector(":scope > :last-child:not(:first-child)") ||
		document.querySelector("[data-test='mobile-cart-bar']") ||
		document.querySelector("[data-test='mobile-nav']");
	if (anchor) snackBottom.value = `${Math.round(window.innerHeight - anchor.getBoundingClientRect().top + 8)}px`;
}

// An error or warning stays until closed, so a popup can open or close underneath it.
// Placed again once the popup's opening animation is over.
let popupObserver = null;
let placeTimer = null;
function stopFollowing() {
	popupObserver?.disconnect();
	popupObserver = null;
	clearTimeout(placeTimer);
}
watch(
	() => showToast.value && toastNotification.value,
	async (toast) => {
		stopFollowing();
		if (!toast?.mobile) return;
		await nextTick();
		placeSnack();
		if (!toast.persistent || toast !== toastNotification.value) return;
		popupObserver = new MutationObserver(() => {
			clearTimeout(placeTimer);
			placeTimer = setTimeout(placeSnack, 250);
		});
		popupObserver.observe(document.body, { childList: true, subtree: true });
	}
);
onBeforeUnmount(stopFollowing);

// Swipe the snackbar sideways (80 px, or a quick flick) to dismiss it
const snackEl = ref(null);
function onSnackDown(event) {
	if (event.target.closest("button")) return;
	const startX = event.clientX;
	const startT = event.timeStamp;
	const el = snackEl.value;
	const move = (e) => {
		el.style.transition = "none";
		el.style.transform = `translateX(${e.clientX - startX}px)`;
		el.style.opacity = String(Math.max(0.2, 1 - Math.abs(e.clientX - startX) / 300));
	};
	const up = (e) => {
		window.removeEventListener("pointermove", move);
		window.removeEventListener("pointerup", up);
		window.removeEventListener("pointercancel", up);
		const dx = e.clientX - startX;
		const speed = Math.abs(dx) / Math.max(1, e.timeStamp - startT);
		if (Math.abs(dx) > 80 || (Math.abs(dx) > 30 && speed > 0.6)) {
			hideToast();
		} else {
			el.style.transition = "transform 150ms ease-out, opacity 150ms ease-out";
			el.style.transform = "";
			el.style.opacity = "";
		}
	};
	window.addEventListener("pointermove", move);
	window.addEventListener("pointerup", up);
	window.addEventListener("pointercancel", up);
}

// Toast type to style mapping
const TOAST_TYPE_STYLES = {
	success: {
		container: "bg-green-50 border-s-4 border-green-500",
		icon: "check-circle",
		iconColor: "text-green-600",
		titleColor: "text-green-900",
		messageColor: "text-green-700",
		closeColor: "text-green-600 hover:text-green-900",
	},
	error: {
		container: "bg-red-50 border-s-4 border-red-500",
		icon: "x-circle",
		iconColor: "text-red-600",
		titleColor: "text-red-900",
		messageColor: "text-red-700",
		closeColor: "text-red-600 hover:text-red-900",
	},
	warning: {
		container: "bg-orange-50 border-s-4 border-orange-500",
		icon: "alert-circle",
		iconColor: "text-orange-600",
		titleColor: "text-orange-900",
		messageColor: "text-orange-700",
		closeColor: "text-orange-600 hover:text-orange-900",
	},
	info: {
		container: "bg-blue-50 border-s-4 border-blue-500",
		icon: "info",
		iconColor: "text-blue-600",
		titleColor: "text-blue-900",
		messageColor: "text-blue-700",
		closeColor: "text-blue-600 hover:text-blue-900",
	},
};

// Default styles fallback
const DEFAULT_STYLES = TOAST_TYPE_STYLES.info;

const toastStyles = computed(() => {
	if (!toastNotification.value) return DEFAULT_STYLES;
	return TOAST_TYPE_STYLES[toastNotification.value.type] || DEFAULT_STYLES;
});
</script>

<style scoped>
/* Common transition timing */
.toast-slide-ltr-enter-active,
.toast-slide-ltr-leave-active,
.toast-slide-rtl-enter-active,
.toast-slide-rtl-leave-active {
	transition: all 0.3s ease;
}

/* LTR: slide from right (end side) */
.toast-slide-ltr-enter-from,
.toast-slide-ltr-leave-to {
	opacity: 0;
	transform: translateX(100%);
}

/* RTL: slide from left (end side in RTL) */
.toast-slide-rtl-enter-from,
.toast-slide-rtl-leave-to {
	opacity: 0;
	transform: translateX(-100%);
}
</style>
