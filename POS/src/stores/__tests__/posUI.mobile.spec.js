import { createPinia, setActivePinia } from "pinia";
import { beforeEach, describe, expect, it } from "vitest";

import { usePOSUIStore } from "@/stores/posUI";

describe("posUI.isMobileUi", () => {
	let store;
	beforeEach(() => {
		setActivePinia(createPinia());
		store = usePOSUIStore();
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
