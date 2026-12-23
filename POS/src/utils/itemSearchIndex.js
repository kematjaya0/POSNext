import { buildEntry, normalizeText, parseQuery, rankEntries } from "./itemSearchRules";

/**
 * In-memory search index over every cached item.
 *
 * @param {(visit: (item: Object) => void) => Promise<any>} loadItems - reads all cached items
 */
export function createItemSearchIndex(loadItems) {
	let index = null; // Promise<Map<item_code, entry>>

	function build() {
		const map = new Map();
		const loading = Promise.resolve(
			loadItems((item) => map.set(item.item_code, buildEntry(item)))
		).then(() => map);
		loading.catch(() => {
			if (index === loading) index = null;
		});
		return loading;
	}

	return {
		/** Cached items changed in an unknown way: read them again on the next search */
		drop() {
			index = null;
		},

		/** Items just written to the cache (whole records): refresh only their entries */
		upsert(items) {
			if (!index) return;
			index = index.then((map) => {
				for (const item of items) map.set(item.item_code, buildEntry(item));
				return map;
			});
		},

		/**
		 * Item codes matching `term`, best first.
		 *
		 * `lookup` (not the search box): the item whose code is exactly `term`
		 * is returned even when the current variant mode hides it.
		 */
		async search(term, { variantsMode = true, limit = 50, offset = 0, lookup = false } = {}) {
			if (!index) index = build();
			const map = await index;
			const query = parseQuery(term);
			const visible = [];
			for (const entry of map.values()) {
				if (entry.disabled) continue;
				if (variantsMode ? entry.hasVariants : entry.variantOf) continue;
				visible.push(entry);
			}
			let found = rankEntries(visible, query);
			if (lookup) {
				const code = normalizeText(term);
				const exact = [...map.values()].find((e) => !e.disabled && e.codeKey === code);
				if (exact) found = [exact, ...found.filter((e) => e !== exact)];
			}
			return found.slice(offset, offset + limit).map((e) => e.code);
		},

		/**
		 * The item a scanned text belongs to, as the server's search_by_barcode finds it.
		 * `template` is set instead of `code` when only its variants are cached.
		 */
		async findByBarcode(text) {
			if (!index) index = build();
			const entries = [...(await index).values()].filter((e) => !e.disabled);
			const scanned = String(text || "")
				.trim()
				.toLowerCase();
			if (!scanned) return null;
			const item =
				entries.find((e) => e.barcodes.includes(scanned)) ||
				entries.find((e) => e.codeKey === normalizeText(text));
			if (item) return { code: item.code };
			const variant = entries.find(
				(e) =>
					e.templateBarcodes.includes(scanned) ||
					(e.variantOf && e.variantOf === normalizeText(text))
			);
			return variant ? { template: variant.templateCode } : null;
		},
	};
}
