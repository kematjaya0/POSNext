import { createPinia, setActivePinia } from "pinia";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { usePOSUIStore } from "@/stores/posUI";

// Fake `(pointer: coarse)` media query that tests can flip
function stubPointer(coarse) {
	const listeners = [];
	const mql = {
		matches: coarse,
		addEventListener: (_type, fn) => listeners.push(fn),
	};
	vi.stubGlobal("window", { innerWidth: 1024, matchMedia: vi.fn(() => mql) });
	return (value) => {
		mql.matches = value;
		listeners.forEach((fn) => fn({ matches: value }));
	};
}

describe("posUI.isMobileUi", () => {
	const make = () => {
		setActivePinia(createPinia());
		return usePOSUIStore();
	};
	afterEach(() => {
		vi.unstubAllGlobals();
	});

	describe("fine pointer (mouse)", () => {
		let store;
		beforeEach(() => {
			stubPointer(false);
			store = make();
		});

		it.each([
			[360, true],
			[390, true],
			[767, true],
			[768, false],
			[820, false],
			[1366, false],
		])("width %i -> %s", (width, expected) => {
			store.setWindowWidth(width);
			expect(store.isMobileUi).toBe(expected);
		});

		it("follows a resize", () => {
			store.setWindowWidth(1366);
			expect(store.isMobileUi).toBe(false);
			store.setWindowWidth(390);
			expect(store.isMobileUi).toBe(true);
		});
	});

	describe("coarse pointer (touch)", () => {
		it.each([390, 820, 800, 1280, 1366])("width %i -> true", (width) => {
			stubPointer(true);
			const store = make();
			store.setWindowWidth(width);
			expect(store.isMobileUi).toBe(true);
		});
	});

	it("flips when the primary pointer changes", () => {
		const setCoarse = stubPointer(false);
		const store = make();
		store.setWindowWidth(1280);
		expect(store.isMobileUi).toBe(false);
		setCoarse(true);
		expect(store.isMobileUi).toBe(true);
		setCoarse(false);
		expect(store.isMobileUi).toBe(false);
	});

	it("without matchMedia it uses the width only", () => {
		vi.stubGlobal("window", { innerWidth: 1024 });
		const store = make();
		store.setWindowWidth(1280);
		expect(store.isMobileUi).toBe(false);
		store.setWindowWidth(500);
		expect(store.isMobileUi).toBe(true);
	});
});
