import { onMounted, onUnmounted, ref } from "vue";

const DISMISS_KEY = "pwa-install-dismissed";
const DISMISS_WINDOW_DAYS = 7;
const DISMISS_WINDOW_MS = DISMISS_WINDOW_DAYS * 24 * 60 * 60 * 1000;

const isClient = () => typeof window !== "undefined";

const isStandaloneDisplay = () => {
	if (!isClient()) return false;
	return (
		window.matchMedia("(display-mode: standalone)").matches ||
		window.navigator.standalone === true
	);
};

// iOS Safari never fires beforeinstallprompt: the user installs through the Share sheet
export const isIosSafari = () => {
	if (!isClient()) return false;
	const ua = window.navigator.userAgent || "";
	const ios =
		/iphone|ipad|ipod/i.test(ua) ||
		(window.navigator.platform === "MacIntel" && window.navigator.maxTouchPoints > 1);
	return ios && /safari/i.test(ua) && !/crios|fxios|edgios|opios/i.test(ua);
};

const hasActiveDismissal = () => {
	if (!isClient()) return false;
	try {
		const stored = localStorage.getItem(DISMISS_KEY);
		if (!stored) return false;
		const dismissedAt = new Date(stored).getTime();
		if (Number.isNaN(dismissedAt)) {
			localStorage.removeItem(DISMISS_KEY);
			return false;
		}

		if (Date.now() - dismissedAt < DISMISS_WINDOW_MS) {
			return true;
		}

		localStorage.removeItem(DISMISS_KEY);
		return false;
	} catch (error) {
		console.warn("[PWA] Failed to read dismissal state", error);
		return false;
	}
};

// Chrome fires beforeinstallprompt once, soon after load - usually before the POS has
// finished loading and mounted anything that listens. main.js calls this at startup so
// the offer is kept until a component asks for it.
let earlyPrompt = null;
let earlyCaptureStarted = false;

export function captureInstallPromptEarly() {
	if (!isClient() || earlyCaptureStarted) return;
	earlyCaptureStarted = true;
	window.addEventListener("beforeinstallprompt", (event) => {
		event.preventDefault();
		earlyPrompt = event;
	});
	window.addEventListener("appinstalled", () => {
		earlyPrompt = null;
	});
}

export function usePWAInstall() {
	const deferredPrompt = ref(null);
	const isInstallable = ref(false);
	const isInstalled = ref(false);
	const showInstallBadge = ref(false);
	// iOS Safari: no install prompt exists, only an instruction to show
	const isIos = isIosSafari();
	const showIosHint = ref(false);

	const updateInstalledState = () => {
		const installed = isStandaloneDisplay();
		isInstalled.value = installed;
		if (installed) {
			isInstallable.value = false;
			showInstallBadge.value = false;
			showIosHint.value = false;
			if (isClient()) {
				try {
					localStorage.removeItem(DISMISS_KEY);
				} catch (error) {
					console.warn("[PWA] Failed to clear dismissal state", error);
				}
			}
		}
		return installed;
	};

	const handleBeforeInstallPrompt = (event) => {
		event.preventDefault();
		deferredPrompt.value = event;
		isInstallable.value = true;
		if (!isInstalled.value && !hasActiveDismissal()) {
			showInstallBadge.value = true;
		}
	};

	const handleAppInstalled = () => {
		deferredPrompt.value = null;
		updateInstalledState();
	};

	const handleVisibilityChange = () => {
		if (document.visibilityState === "visible") {
			updateInstalledState();
		}
	};

	onMounted(() => {
		if (updateInstalledState()) {
			return;
		}

		if (isIos && !hasActiveDismissal()) {
			showIosHint.value = true;
		}
		if (earlyPrompt) {
			handleBeforeInstallPrompt(earlyPrompt);
		}
		window.addEventListener("beforeinstallprompt", handleBeforeInstallPrompt);
		window.addEventListener("appinstalled", handleAppInstalled);
		if (typeof document !== "undefined") {
			document.addEventListener("visibilitychange", handleVisibilityChange);
		}
	});

	onUnmounted(() => {
		window.removeEventListener("beforeinstallprompt", handleBeforeInstallPrompt);
		window.removeEventListener("appinstalled", handleAppInstalled);
		if (typeof document !== "undefined") {
			document.removeEventListener("visibilitychange", handleVisibilityChange);
		}
	});

	const promptInstall = async () => {
		if (!deferredPrompt.value) {
			return false;
		}

		deferredPrompt.value.prompt();
		const { outcome } = await deferredPrompt.value.userChoice;
		deferredPrompt.value = null;
		earlyPrompt = null;
		isInstallable.value = false;
		if (outcome === "accepted") {
			showInstallBadge.value = false;
			updateInstalledState();
			return true;
		}

		showInstallBadge.value = false;
		return false;
	};

	const dismissBadge = () => {
		showInstallBadge.value = false;
		showIosHint.value = false;
	};

	const snoozeBadge = () => {
		showInstallBadge.value = false;
		showIosHint.value = false;
		if (!isClient()) return;
		try {
			localStorage.setItem(DISMISS_KEY, new Date().toISOString());
		} catch (error) {
			console.warn("[PWA] Failed to snooze install badge", error);
		}
	};

	return {
		isInstallable,
		isInstalled,
		showInstallBadge,
		isIos,
		showIosHint,
		promptInstall,
		dismissBadge,
		snoozeBadge,
	};
}
