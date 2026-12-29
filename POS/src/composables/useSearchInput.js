import { ref, watch, nextTick, onUnmounted } from "vue";
import { QueuedMutex } from "@/utils/mutex";
import { completeOrderCode, parsePosOrderCode } from "@/utils/posOrderCode";

/**
 * Composable for search input, barcode scanning, and auto-add logic.
 *
 * Owns all search-input state, timers, and event handlers with proper
 * concurrency control.  Extracted from ItemsSelector.vue.
 *
 * Concurrency model:
 *   - On Enter (or auto-add timeout), the barcode is **snapshotted** from the
 *     DOM input immediately, then the input is cleared so the next scan starts
 *     into a clean field.
 *   - The snapshot is pushed into a {@link QueuedMutex}-backed queue
 *     (`processBarcodeScan`), which processes barcode lookups sequentially.
 *   - This guarantees no barcode is ever lost, even when scanning different
 *     items faster than the API can respond (~50 ms between scans).
 *
 * @param {Object} options
 * @param {Object} options.itemStore          - Pinia item-search store
 * @param {(item: Object, autoAdd: boolean) => boolean} options.onItemFound
 *        Component's selectItem(). Returns true if item was accepted.
 * @param {Object} options.showWarning        - useToast().showWarning
 * @param {import('vue').Ref<boolean>} options.isAnyDialogOpen
 * @param {(code: {name: string, payload: Object|null}) => void} [options.onPosOrderScanned]
 *        Called instead of the item lookup when an SPG order QR/number is scanned.
 */
export function useSearchInput({
	itemStore,
	onItemFound,
	showWarning,
	isAnyDialogOpen,
	onPosOrderScanned,
}) {
	const ORDER_PAUSE_MS = 250;
	function isOrderText(value) {
		const text = value.trim();
		// Only a complete code, so one typed by hand is not loaded halfway
		return text.startsWith("{") || Boolean(completeOrderCode(text));
	}

	// --- Reactive state (exposed) ---
	const searchInputRef = ref(null);
	const scannerEnabled = ref(false);
	const autoAddEnabled = ref(false);

	// --- Internal (non-reactive) ---
	let autoSearchTimer = null;
	// Counts typing, scans and clears: a late "not found" must not overwrite them
	let activity = 0;
	const barcodeQueue = new QueuedMutex({ timeout: 10000, name: "BarcodeSearch" });

	// ---- Timer helpers ----

	function clearAutoSearchTimer() {
		if (autoSearchTimer) {
			clearTimeout(autoSearchTimer);
			autoSearchTimer = null;
		}
	}

	// ---- Focus ----

	function focusSearchInput() {
		nextTick(() => {
			if (searchInputRef.value) {
				searchInputRef.value.focus();
			}
		});
	}

	// ---- Clear ----

	/** Atomic clear: timer -> store -> DOM input.value -> refocus */
	function clearSearchAndResetInput() {
		activity++;
		clearAutoSearchTimer();
		itemStore.clearSearch();
		if (searchInputRef.value) {
			searchInputRef.value.value = "";
		}
		if (scannerEnabled.value || autoAddEnabled.value) {
			focusSearchInput();
		}
	}

	// ---- Restore ----

	const isScanning = () => scannerEnabled.value || autoAddEnabled.value;

	/** Put `text` back in the box with its name results, unless something happened since */
	function restoreSearch(text, since) {
		const input = searchInputRef.value;
		if (since !== activity || input?.value) return null;
		if (input) input.value = text;
		return Promise.resolve(itemStore.setSearchTerm(text));
	}

	// ---- Event handlers ----

	function handleKeyDown(event) {
		if (event.key === "Enter") {
			event.preventDefault();
			clearAutoSearchTimer();

			// Snapshot the barcode NOW from the DOM input, before anything overwrites it
			const barcode = searchInputRef.value?.value?.trim() || itemStore.searchTerm?.trim();
			if (barcode) {
				// Barcodes and item codes have no spaces: this is a name, show its results
				if (!isScanning() && /\s/.test(barcode) && !isOrderText(barcode)) {
					activity++;
					itemStore.setSearchTerm(barcode);
					return;
				}

				// Clear input immediately so next scan starts clean
				itemStore.clearSearch();
				if (searchInputRef.value) searchInputRef.value.value = "";

				// Queue the search with the captured barcode
				processBarcodeScan(barcode, autoAddEnabled.value);
			}
			return;
		}
		// All other keys: no special handling needed.
		// Dead scanner-speed-detection code removed.
	}

	/**
	 * Handles the `input` event on the search <input>.
	 *
	 * Two independent timers exist by design:
	 *   1. itemStore.setSearchTerm() triggers the store's own debounce for
	 *      updating the displayed item grid.
	 *   2. autoSearchTimer (500 ms) triggers auto-add behaviour — completely
	 *      separate from display.
	 */
	function handleSearchInput(event) {
		const value = event.target.value;
		activity++;

		// Guard: ignore stale empty events after search was already cleared
		if (!value && !itemStore.searchTerm) {
			return;
		}

		// An SPG order QR typed by a scanner (no Enter, any scanner mode): the order code
		// (SPG-YYMMDD-####), or the whole order as JSON on older slips. Never search items
		// with it; load the order once typing has paused.
		if (onPosOrderScanned && isOrderText(value)) {
			clearAutoSearchTimer();
			autoSearchTimer = setTimeout(() => {
				const text = searchInputRef.value?.value?.trim() || value.trim();
				// JSON is complete only at the closing brace
				if (text.startsWith("{") && !text.endsWith("}")) return;
				const code = parsePosOrderCode(text);
				// Incomplete text stays untouched until the rest arrives (or Enter is pressed)
				if (!code) return;
				itemStore.clearSearch();
				if (searchInputRef.value) searchInputRef.value.value = "";
				onPosOrderScanned(code);
			}, ORDER_PAUSE_MS);
			return;
		}

		itemStore.setSearchTerm(value);

		clearAutoSearchTimer();

		// Auto-add: after user stops typing for 500 ms, trigger barcode search
		if (autoAddEnabled.value && value.trim().length > 0) {
			autoSearchTimer = setTimeout(() => {
				const barcode =
					searchInputRef.value?.value?.trim() || itemStore.searchTerm?.trim();
				if (barcode) {
					itemStore.clearSearch();
					if (searchInputRef.value) searchInputRef.value.value = "";
					processBarcodeScan(barcode, true);
				}
			}, 500);
		}
	}

	/** Tapping the box keeps the text; in scanner mode it still clears for the next scan. */
	function handleSearchClick() {
		if (isScanning()) clearSearchAndResetInput();
	}

	/**
	 * Queue a barcode scan for sequential processing.
	 *
	 * The barcode string is already captured (snapshotted) by the caller —
	 * it is never read from shared state here. The {@link QueuedMutex}
	 * ensures scans execute one at a time so every scan is resolved before
	 * the next begins, preventing double-adds and lost barcodes.
	 *
	 * Lookup: exact barcode match via `itemStore.searchByBarcode()`.
	 * If the barcode is not found, shows a "not found" warning.
	 *
	 * @param {string}  barcode      - Pre-captured barcode value
	 * @param {boolean} forceAutoAdd - When true, item is added without user click
	 */
	function processBarcodeScan(barcode, forceAutoAdd) {
		const shouldAutoAdd = forceAutoAdd || (scannerEnabled.value && autoAddEnabled.value);

		const posOrderCode = onPosOrderScanned && parsePosOrderCode(barcode);
		if (posOrderCode) {
			onPosOrderScanned(posOrderCode);
			return;
		}

		const since = ++activity;
		const notFound = () =>
			showWarning(__("Item Not Found: No item found with barcode: {0}", [barcode]));

		barcodeQueue.withLock(async () => {
			try {
				const item = await itemStore.searchByBarcode(barcode);
				if (item?.has_variants && itemStore.showVariantsAsItems) {
					// A template is never added: list its variants
					restoreSearch(item.item_code, since);
					focusSearchInput();
					// The next scan replaces the selected code instead of appending to it
					if (isScanning()) nextTick(() => searchInputRef.value?.select?.());
					return;
				}
				if (item) {
					// Without variant rows a template opens its variant chooser
					onItemFound(item, shouldAutoAdd && !item.has_variants);
					focusSearchInput();
					return;
				}
			} catch (error) {
				console.error("Barcode API error:", error);
			}

			// Not a barcode or item code. Outside scanner mode it may be a name: put
			// the text and its results back, and only warn when there are none.
			// Not awaited, so the next scan is not held up.
			const restored = isScanning() ? null : restoreSearch(barcode, since);
			if (restored) {
				restored.then((results) => {
					if (results?.length || searchInputRef.value?.value !== barcode) return;
					notFound();
					// The next scan or typing replaces the unknown text instead of appending to it
					searchInputRef.value.select?.();
				});
			} else {
				notFound();
			}
			focusSearchInput();
		});
	}

	// ---- Toggles ----

	function toggleBarcodeScanner() {
		scannerEnabled.value = !scannerEnabled.value;

		if (scannerEnabled.value) {
			autoAddEnabled.value = true;
			focusSearchInput();
		} else {
			autoAddEnabled.value = false;
		}
	}

	function toggleAutoAdd() {
		autoAddEnabled.value = !autoAddEnabled.value;

		if (autoAddEnabled.value && !scannerEnabled.value) {
			scannerEnabled.value = true;
		}

		if (!autoAddEnabled.value) {
			clearAutoSearchTimer();
		}

		if (autoAddEnabled.value) {
			focusSearchInput();
		}
	}

	// ---- Dialog-close watcher ----
	// Refocuses the search bar when all dialogs close (scanner/auto-add modes)
	const stopDialogWatcher = watch(isAnyDialogOpen, (isOpen, wasOpen) => {
		if (wasOpen && !isOpen && (scannerEnabled.value || autoAddEnabled.value)) {
			focusSearchInput();
		}
	});

	// ---- Order scan outside any field ----
	// After a tap on a button the search box has lost focus and a scanner types into nothing.
	// Only a complete order code typed at scanner speed is taken; everything else is left alone.
	const SCAN_KEY_GAP_MS = 100;
	let looseText = "";
	let looseAt = 0;
	let looseTimer = null;

	function isEditable(element) {
		return Boolean(element?.isContentEditable || element?.matches?.("input, textarea, select"));
	}

	function handleLooseKey(event) {
		if (event.key === "Shift") return;
		const now = Date.now();
		if (now - looseAt > SCAN_KEY_GAP_MS) looseText = "";
		looseAt = now;
		clearTimeout(looseTimer);
		if (isAnyDialogOpen.value || isEditable(event.target)) {
			looseText = "";
			return;
		}
		const load = () => {
			const name = completeOrderCode(looseText);
			looseText = "";
			if (name) onPosOrderScanned({ name, payload: null });
		};
		if (event.key === "Enter") {
			if (!completeOrderCode(looseText)) return;
			// The scanner's Enter must not press the button that still has focus
			event.preventDefault();
			event.stopPropagation();
			load();
		} else if (event.key.length === 1 && !event.ctrlKey && !event.metaKey && !event.altKey) {
			looseText += event.key;
			if (completeOrderCode(looseText)) looseTimer = setTimeout(load, ORDER_PAUSE_MS);
		}
	}

	const listensLoose = Boolean(onPosOrderScanned && typeof window !== "undefined");
	if (listensLoose) window.addEventListener("keydown", handleLooseKey, true);

	// ---- Cleanup ----
	function cleanup() {
		clearTimeout(looseTimer);
		if (listensLoose) window.removeEventListener("keydown", handleLooseKey, true);
		clearAutoSearchTimer();
		stopDialogWatcher();
	}

	onUnmounted(cleanup);

	return {
		// State
		searchInputRef,
		scannerEnabled,
		autoAddEnabled,

		// Event handlers
		handleSearchInput,
		handleKeyDown,
		handleSearchClick,

		// Toggles
		toggleBarcodeScanner,
		toggleAutoAdd,

		// Utilities
		focusSearchInput,
		clearSearchAndResetInput,
		cleanup,
	};
}
