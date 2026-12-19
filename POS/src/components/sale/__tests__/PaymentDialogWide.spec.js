import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const css = readFileSync(new URL("../../../index.css", import.meta.url), "utf8");
const vue = readFileSync(new URL("../PaymentDialog.vue", import.meta.url), "utf8");

describe("payment dialog width", () => {
	it("only the payment dialog is widened (95%, max 1240px), never on the phone layout", () => {
		expect(css).toContain("body:not(.pos-mobile-ui) .dialog-content:has([data-pay-dialog])");
		expect(css).toMatch(/max-width:\s*min\(95vw,\s*1240px\)\s*!important/);
		expect(vue).toContain("data-pay-dialog");
		// The general cap for other dialogs is unchanged.
		expect(css).toMatch(/max-width:\s*min\(71vw,\s*1050px\)\s*!important/);
	});
});
