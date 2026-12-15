import { onBeforeUnmount, onMounted } from "vue";

export const QUEUE_POLL_MS = 20000;

/**
 * Safety net for realtime badges: while the socket is not connected (blocked
 * proxy, bad network) call `refresh` every 20 s; skip the tick when it is
 * connected. Also refresh when the tab becomes visible again or the network
 * comes back. `enabled()` is false for SPG, offline or no open shift.
 */
export function useQueuePolling({ enabled, refresh, intervalMs = QUEUE_POLL_MS }) {
	let timer = null;

	const socketConnected = () => Boolean(window.frappe?.realtime?.socket?.connected);

	function tick() {
		if (!enabled() || socketConnected()) return;
		refresh();
	}

	function onWake() {
		if (document.visibilityState === "hidden" || !enabled()) return;
		refresh();
	}

	onMounted(() => {
		timer = setInterval(tick, intervalMs);
		document.addEventListener("visibilitychange", onWake);
		window.addEventListener("online", onWake);
	});

	onBeforeUnmount(() => {
		clearInterval(timer);
		document.removeEventListener("visibilitychange", onWake);
		window.removeEventListener("online", onWake);
	});
}
