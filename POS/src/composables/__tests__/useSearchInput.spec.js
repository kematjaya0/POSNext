import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ref } from "vue";

import { useSearchInput } from "@/composables/useSearchInput";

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
