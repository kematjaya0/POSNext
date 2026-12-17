import { describe, expect, it } from "vitest";

import { offlineOrderFields } from "../offlineOrder";

describe("offlineOrderFields", () => {
	it("adds nothing to an offline sale", () => {
		expect(offlineOrderFields({ targetDoctype: "Sales Invoice", deliveryDate: "2026-12-01" })).toEqual({});
	});

	it("keeps an offline Sales Order a Sales Order, with what the server checks on sync", () => {
		expect(
			offlineOrderFields({
				targetDoctype: "Sales Order",
				deliveryDate: "2026-12-01",
				expectedAllocation: [["PAIL", "UTAMA - MJP", 15]],
			})
		).toEqual({
			doctype: "Sales Order",
			delivery_date: "2026-12-01",
			expected_allocation: [["PAIL", "UTAMA - MJP", 15]],
		});
	});

	it("sends no allocation it does not have", () => {
		expect(offlineOrderFields({ targetDoctype: "Sales Order" })).toEqual({
			doctype: "Sales Order",
			delivery_date: null,
			expected_allocation: null,
		});
	});
});
