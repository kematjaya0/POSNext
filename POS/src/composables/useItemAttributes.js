import { reactive, watch } from "vue";
import { offlineWorker } from "@/utils/offline/workerClient";

/** Variant values of an item, e.g. "PUTIH · 5 KG" ("" for a plain item) */
export function attributeText(item) {
	return Object.values(item?.attributes || {}).join(" · ");
}

/**
 * Variant values for cart rows. A row restored from an SPG order or a draft only
 * carries its item code, so those are looked up in the cached items.
 *
 * @param {() => Array} getItems - the cart rows
 * @returns {(item: Object) => string}
 */
export function useItemAttributes(getItems) {
	const known = reactive({});

	watch(
		() =>
			(getItems() || [])
				.filter((item) => item.item_code && !attributeText(item))
				.map((item) => item.item_code)
				.join("\n"),
		(codes) => {
			for (const code of codes.split("\n").filter(Boolean)) {
				if (code in known) continue;
				known[code] = "";
				offlineWorker
					.searchCachedItems(code, 1)
					.then((found) => {
						const match = found?.find((i) => i.item_code === code);
						if (match) known[code] = attributeText(match);
						// Not cached yet: try again when the cart changes
						else delete known[code];
					})
					.catch(() => delete known[code]);
			}
		},
		{ immediate: true }
	);

	return (item) => attributeText(item) || known[item.item_code] || "";
}
