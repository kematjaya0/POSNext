import { describe, expect, it } from "vitest";
import { normalizeMobile } from "@/utils/mobileNo";

// Contoh yang sama dengan nextend.test_cicilan.test_normalize_mobile - aturan
// JS dan Python tidak boleh beda.
describe("normalizeMobile: nomor HP selalu 08xx tanpa kode negara", () => {
	it.each([
		["+62 812-1111-2222", "081211112222"],
		["0812 1111 2222", "081211112222"],
		["+62-0812 3456 7890", "081234567890"],
		["6281234567890", "081234567890"],
		["+6281234567890", "081234567890"],
		["0812-3456-7890", "081234567890"],
		["81234567890", "081234567890"],
		["081234567890", "081234567890"],
		[null, ""],
		[undefined, ""],
		["", ""],
		["   ", ""],
		["bukan nomor", ""],
		["(0812) 3456-7890", "081234567890"],
	])("%s -> %s", (mentah, harap) => {
		expect(normalizeMobile(mentah)).toBe(harap);
	});
});
