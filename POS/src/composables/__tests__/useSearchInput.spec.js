import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { nextTick, ref } from "vue";

import { useSearchInput } from "@/composables/useSearchInput";

globalThis.__ = (s, args = []) => String(s).replace(/\{(\d+)\}/g, (_, i) => args[i]);

const QR =
	'{"i":[["BASE",0,2,"Nos",9000,10000]],"o":"SPO-260927-0001","g":"SPG-260927-0001",' +
	'"sh":"POSA-OS-26-0000004","sp":"SPG A","v":1,"w":["DKB - PT"]}';

function setup() {
	const itemStore = {
		searchTerm: "",
		setSearchTerm: vi.fn((v) => (itemStore.searchTerm = v)),
		clearSearch: vi.fn(() => (itemStore.searchTerm = "")),
		searchByBarcode: vi.fn().mockResolvedValue(null),
	};
	const onPosOrderScanned = vi.fn();
	const onItemFound = vi.fn();
	const search = useSearchInput({
		itemStore,
		onItemFound,
		showWarning: vi.fn(),
		isAnyDialogOpen: ref(false),
		onPosOrderScanned,
	});
	const input = { value: "" };
	search.searchInputRef.value = input;
	// Simulate a scanner: characters arrive in chunks, each fires an input event
	const type = (chunk) => {
		input.value += chunk;
		search.handleSearchInput({ target: input });
	};
	return { search, itemStore, onPosOrderScanned, onItemFound, input, type };
}

describe("useSearchInput - SPG order QR without Enter", () => {
	beforeEach(() => vi.useFakeTimers());
	afterEach(() => vi.useRealTimers());

	it("loads the order once after chunked typing, scanner mode off", () => {
		const { onPosOrderScanned, input, type, itemStore } = setup();
		for (let i = 0; i < QR.length; i += 20) {
			type(QR.slice(i, i + 20));
			vi.advanceTimersByTime(30);
		}
		expect(onPosOrderScanned).not.toHaveBeenCalled();
		vi.advanceTimersByTime(300);
		expect(onPosOrderScanned).toHaveBeenCalledTimes(1);
		expect(onPosOrderScanned.mock.calls[0][0].payload.o).toBe("SPO-260927-0001");
		expect(input.value).toBe("");
		expect(itemStore.searchTerm).toBe("");
	});

	it("does not search items with the JSON text", () => {
		const { itemStore, type } = setup();
		type(QR.slice(0, 40));
		expect(itemStore.setSearchTerm).not.toHaveBeenCalled();
	});

	it("leaves incomplete JSON untouched", () => {
		const { onPosOrderScanned, input, type } = setup();
		type(QR.slice(0, QR.length - 10));
		vi.advanceTimersByTime(1000);
		expect(onPosOrderScanned).not.toHaveBeenCalled();
		expect(input.value).not.toBe("");
	});

	it("an ordinary barcode without Enter and scanner off is not auto-added", () => {
		const { onPosOrderScanned, onItemFound, itemStore, type } = setup();
		type("8991234567890");
		vi.advanceTimersByTime(2000);
		expect(itemStore.setSearchTerm).toHaveBeenCalledWith("8991234567890");
		expect(itemStore.searchByBarcode).not.toHaveBeenCalled();
		expect(onItemFound).not.toHaveBeenCalled();
		expect(onPosOrderScanned).not.toHaveBeenCalled();
	});
	it("loads an order code typed by the scanner, scanner mode off", () => {
		const { onPosOrderScanned, input, type, itemStore } = setup();
		for (const ch of "SPG-261221-0001") type(ch);
		vi.advanceTimersByTime(300);
		expect(onPosOrderScanned).toHaveBeenCalledTimes(1);
		expect(onPosOrderScanned.mock.calls[0][0]).toEqual({ name: "SPG-261221-0001", payload: null });
		expect(input.value).toBe("");
		expect(itemStore.searchTerm).toBe("");
	});

	it("a lowercase order code is loaded in capitals", () => {
		const { onPosOrderScanned, type } = setup();
		type("spo-261221-0007");
		vi.advanceTimersByTime(300);
		expect(onPosOrderScanned.mock.calls[0][0].name).toBe("SPO-261221-0007");
	});

	it("a code typed by hand is not loaded halfway", () => {
		const { onPosOrderScanned, input, type } = setup();
		type("SPG-261221-00");
		vi.advanceTimersByTime(1000);
		expect(onPosOrderScanned).not.toHaveBeenCalled();
		expect(input.value).toBe("SPG-261221-00");
	});
});

describe("useSearchInput - Enter, tap and scans", () => {
	const enter = (search) => search.handleKeyDown({ key: "Enter", preventDefault: vi.fn() });
	const flush = async () => {
		for (let i = 0; i < 10; i++) await Promise.resolve();
		await nextTick();
	};

	function setupBox({ found = () => null, results = [{ item_code: "A" }], variants = true } = {}) {
		const ctx = setup();
		ctx.showWarning = vi.fn();
		ctx.itemStore.showVariantsAsItems = variants;
		ctx.itemStore.setSearchTerm = vi.fn((v) => {
			ctx.itemStore.searchTerm = v;
			return Promise.resolve(results);
		});
		ctx.itemStore.searchByBarcode = vi.fn(async (code) => found(code));
		const search = useSearchInput({
			itemStore: ctx.itemStore,
			onItemFound: ctx.onItemFound,
			showWarning: ctx.showWarning,
			isAnyDialogOpen: ref(false),
			onPosOrderScanned: ctx.onPosOrderScanned,
		});
		const input = { value: "", focus: vi.fn(), select: vi.fn() };
		search.searchInputRef.value = input;
		const type = (text) => {
			input.value += text;
			search.handleSearchInput({ target: input });
		};
		return { ...ctx, search, input, type };
	}

	it("Enter on a found code hands the item over and empties the box", async () => {
		const item = { item_code: "A" };
		const t = setupBox({ found: () => item });
		t.type("A");
		enter(t.search);
		await flush();
		expect(t.onItemFound).toHaveBeenCalledWith(item, false);
		expect(t.input.value).toBe("");
	});

	it("Enter on a name that is no code restores the text, without adding or warning", async () => {
		const t = setupBox();
		t.type("vinilex");
		enter(t.search);
		await flush();
		expect(t.input.value).toBe("vinilex");
		expect(t.itemStore.searchTerm).toBe("vinilex");
		// Also with a single match nothing goes to the cart
		expect(t.onItemFound).not.toHaveBeenCalled();
		expect(t.showWarning).not.toHaveBeenCalled();
	});

	it("warns when neither a code nor a name matches, and keeps the text", async () => {
		const t = setupBox({ results: [] });
		t.type("zzz");
		enter(t.search);
		await flush();
		expect(t.input.value).toBe("zzz");
		expect(t.showWarning).toHaveBeenCalledTimes(1);
		// Selected, so the next scan replaces it instead of appending to it
		expect(t.input.select).toHaveBeenCalledTimes(1);
	});

	it("does not overwrite text typed while the code was looked up", async () => {
		const t = setupBox();
		t.type("lama");
		enter(t.search);
		t.type("baru");
		await flush();
		expect(t.input.value).toBe("baru");
		expect(t.itemStore.searchTerm).toBe("baru");
	});

	it("text with spaces skips the code lookup and stays", async () => {
		const t = setupBox();
		t.type("cat putih");
		enter(t.search);
		await flush();
		expect(t.itemStore.searchByBarcode).not.toHaveBeenCalled();
		expect(t.input.value).toBe("cat putih");
	});

	it("tapping keeps the text, the X button clears it", () => {
		const t = setupBox();
		t.type("cat");
		t.search.handleSearchClick();
		expect(t.input.value).toBe("cat");
		t.search.clearSearchAndResetInput();
		expect(t.input.value).toBe("");
		expect(t.itemStore.searchTerm).toBe("");
	});

	it("tapping still clears in scanner mode", () => {
		const t = setupBox();
		t.search.toggleBarcodeScanner();
		t.input.value = "sisa";
		t.search.handleSearchClick();
		expect(t.input.value).toBe("");
	});

	it("fast consecutive scans are each looked up once, in order", async () => {
		const t = setupBox({ found: (code) => ({ item_code: code }) });
		t.search.toggleAutoAdd();
		for (const code of ["111", "222", "111"]) {
			t.type(code);
			enter(t.search);
		}
		for (let i = 0; i < 5; i++) await flush();
		expect(t.onItemFound.mock.calls.map(([item, auto]) => [item.item_code, auto])).toEqual([
			["111", true],
			["222", true],
			["111", true],
		]);
	});

	it("a scanned code that is not found does not stay in the scanner's box", async () => {
		const t = setupBox();
		t.search.toggleBarcodeScanner();
		t.type("999");
		enter(t.search);
		await flush();
		expect(t.input.value).toBe("");
		expect(t.showWarning).toHaveBeenCalledTimes(1);
	});

	it("a scanned template is never added: its variants are listed", async () => {
		const t = setupBox({ found: () => ({ item_code: "TPL", has_variants: 1 }) });
		t.search.toggleAutoAdd();
		t.type("8990001");
		enter(t.search);
		await flush();
		expect(t.onItemFound).not.toHaveBeenCalled();
		expect(t.input.value).toBe("TPL");
		expect(t.itemStore.searchTerm).toBe("TPL");
		expect(t.input.select).toHaveBeenCalled();
	});

	it("without variant rows a scanned template opens the chooser instead of being added", async () => {
		const template = { item_code: "TPL", has_variants: 1 };
		const t = setupBox({ found: () => template, variants: false });
		t.search.toggleAutoAdd();
		t.type("8990001");
		enter(t.search);
		await flush();
		expect(t.onItemFound).toHaveBeenCalledWith(template, false);
	});

	it("a variant barcode hands over that variant with the barcode's unit", async () => {
		const variant = { item_code: "TPL-5", has_variants: 0, uom: "Box" };
		const t = setupBox({ found: () => variant });
		t.type("8990005");
		enter(t.search);
		await flush();
		expect(t.onItemFound).toHaveBeenCalledWith(variant, false);
	});

	it("an SPG order code entered with Enter still loads the order", async () => {
		const t = setupBox();
		t.input.value = "SPG-261221-0001";
		enter(t.search);
		await flush();
		expect(t.onPosOrderScanned.mock.calls[0][0].name).toBe("SPG-261221-0001");
		expect(t.itemStore.searchByBarcode).not.toHaveBeenCalled();
	});
});

describe("useSearchInput - order scan while no field has the focus", () => {
	let listeners;
	beforeEach(() => {
		vi.useFakeTimers();
		listeners = {};
		vi.stubGlobal("window", {
			addEventListener: (type, fn) => (listeners[type] = fn),
			removeEventListener: (type) => delete listeners[type],
		});
	});
	afterEach(() => {
		vi.unstubAllGlobals();
		vi.useRealTimers();
	});

	const press = (text, { target = {}, gap = 5 } = {}) => {
		const events = [...text].map((key) => ({
			key: key === "\n" ? "Enter" : key,
			target,
			preventDefault: vi.fn(),
			stopPropagation: vi.fn(),
		}));
		for (const event of events) {
			vi.advanceTimersByTime(gap);
			listeners.keydown(event);
		}
		return events.at(-1);
	};

	it("loads the order, with or without the scanner's Enter", () => {
		const { onPosOrderScanned } = setup();
		press("SPG-261229-0001");
		vi.advanceTimersByTime(300);
		const enter = press("SPG-261229-0002\n");
		expect(onPosOrderScanned.mock.calls.map(([code]) => code.name)).toEqual([
			"SPG-261229-0001",
			"SPG-261229-0002",
		]);
		// The button that still has the focus must not be pressed
		expect(enter.preventDefault).toHaveBeenCalled();
	});

	it("leaves fields, slow typing and other keys alone", () => {
		const { onPosOrderScanned } = setup();
		press("SPG-261229-0001", { target: { matches: () => true } });
		press("SPG-261229-0001", { gap: 200 });
		const enter = press("8991234567890\n");
		vi.advanceTimersByTime(1000);
		expect(onPosOrderScanned).not.toHaveBeenCalled();
		expect(enter.preventDefault).not.toHaveBeenCalled();
	});

	it("stops listening after cleanup", () => {
		const { search } = setup();
		search.cleanup();
		expect(listeners.keydown).toBeUndefined();
	});
});
