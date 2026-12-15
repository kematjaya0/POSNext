import { describe, expect, it } from "vitest";
import { formatJam } from "@/utils/formatJam";

describe("formatJam", () => {
	it("pads an hour without a leading zero (was shown as '8:59:')", () => {
		expect(formatJam("8:59:12")).toBe("08.59");
	});
	it("keeps a zero-padded time", () => {
		expect(formatJam("17:42:00.000000")).toBe("17.42");
	});
	it("returns an empty string for an empty value", () => {
		expect(formatJam("")).toBe("");
		expect(formatJam(null)).toBe("");
	});
});
