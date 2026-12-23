import { beforeEach, describe, expect, it, vi } from "vitest";
import { nextTick, ref } from "vue";

const { search } = vi.hoisted(() => ({ search: vi.fn() }));
vi.mock("@/utils/offline/workerClient", () => ({ offlineWorker: { searchCachedItems: search } }));

import { attributeText, useItemAttributes } from "@/composables/useItemAttributes";

const flush = async () => {
	await nextTick();
	for (let i = 0; i < 5; i++) await Promise.resolve();
};
const VARIANT = { item_code: "T-5", attributes: { Warna: "PUTIH", Ukuran: "5 KG" } };

beforeEach(() => search.mockReset());

describe("useItemAttributes", () => {
	it("joins the values and is empty for a plain item", () => {
		expect(attributeText(VARIANT)).toBe("PUTIH · 5 KG");
		expect(attributeText({ item_code: "A" })).toBe("");
		expect(attributeText(null)).toBe("");
	});

	it("uses the row's own values without a lookup", async () => {
		const text = useItemAttributes(() => [VARIANT]);
		await flush();
		expect(text(VARIANT)).toBe("PUTIH · 5 KG");
		expect(search).not.toHaveBeenCalled();
	});

	it("looks up a row from an SPG order once, by its exact code", async () => {
		search.mockResolvedValue([VARIANT]);
		const rows = ref([]);
		const text = useItemAttributes(() => rows.value);
		rows.value = [{ item_code: "T-5" }];
		await flush();
		expect(text(rows.value[0])).toBe("PUTIH · 5 KG");
		rows.value = [{ item_code: "T-5" }, { item_code: "T-5", uom: "Box" }];
		await flush();
		expect(search).toHaveBeenCalledTimes(1);
	});

	it("never shows another item's values, and survives a failing lookup", async () => {
		search.mockResolvedValueOnce([VARIANT]).mockRejectedValueOnce(new Error("db"));
		const text = useItemAttributes(() => [{ item_code: "T-50" }, { item_code: "X" }]);
		await flush();
		expect(text({ item_code: "T-50" })).toBe("");
		expect(text({ item_code: "X" })).toBe("");
	});
});
