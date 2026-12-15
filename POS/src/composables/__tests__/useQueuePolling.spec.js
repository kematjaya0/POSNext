// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createApp, defineComponent, h } from "vue";
import { QUEUE_POLL_MS, useQueuePolling } from "../useQueuePolling";

function mountWith(options) {
	const Comp = defineComponent({
		setup() {
			useQueuePolling(options);
			return () => h("div");
		},
	});
	const app = createApp(Comp);
	app.mount(document.createElement("div"));
	return app;
}

describe("useQueuePolling", () => {
	beforeEach(() => {
		vi.useFakeTimers();
		window.frappe = { realtime: { socket: { connected: false } } };
	});
	afterEach(() => {
		vi.useRealTimers();
		delete window.frappe;
	});

	it("polls every 20 s while the socket is not connected", () => {
		const refresh = vi.fn();
		mountWith({ enabled: () => true, refresh });
		vi.advanceTimersByTime(QUEUE_POLL_MS * 2);
		expect(refresh).toHaveBeenCalledTimes(2);
	});

	it("does not poll when the socket is connected, resumes when it drops", () => {
		const refresh = vi.fn();
		mountWith({ enabled: () => true, refresh });
		window.frappe.realtime.socket.connected = true;
		vi.advanceTimersByTime(QUEUE_POLL_MS * 3);
		expect(refresh).not.toHaveBeenCalled();
		window.frappe.realtime.socket.connected = false;
		vi.advanceTimersByTime(QUEUE_POLL_MS);
		expect(refresh).toHaveBeenCalledTimes(1);
	});

	it("does not poll when disabled (offline, SPG, no shift)", () => {
		const refresh = vi.fn();
		mountWith({ enabled: () => false, refresh });
		vi.advanceTimersByTime(QUEUE_POLL_MS * 2);
		window.dispatchEvent(new Event("online"));
		expect(refresh).not.toHaveBeenCalled();
	});

	it("refreshes on online and when the tab becomes visible", () => {
		const refresh = vi.fn();
		mountWith({ enabled: () => true, refresh });
		window.dispatchEvent(new Event("online"));
		document.dispatchEvent(new Event("visibilitychange"));
		expect(refresh).toHaveBeenCalledTimes(2);
	});

	it("stops everything on unmount", () => {
		const refresh = vi.fn();
		const app = mountWith({ enabled: () => true, refresh });
		app.unmount();
		vi.advanceTimersByTime(QUEUE_POLL_MS * 2);
		window.dispatchEvent(new Event("online"));
		expect(refresh).not.toHaveBeenCalled();
	});
});
