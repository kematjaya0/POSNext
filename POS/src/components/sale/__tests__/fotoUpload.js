// Upload foto palsu untuk spec panel yang memakai FotoDokumentasi.
import { flushPromises } from "@vue/test-utils";
import { expect, vi } from "vitest";

export function mockUpload({ gagal = false } = {}) {
	let uploads = 0;
	globalThis.URL.createObjectURL = vi.fn(() => "blob:foto");
	globalThis.URL.revokeObjectURL = vi.fn();
	globalThis.fetch = vi.fn(async (url, options) => {
		expect(url).toBe("/api/method/upload_file");
		expect(options.body.get("is_private")).toBe("1");
		if (gagal) return { ok: false, json: async () => ({}) };
		const n = ++uploads;
		return { ok: true, json: async () => ({ message: { name: `FILE-${n}`, file_url: `/private/files/f${n}.jpg` } }) };
	});
}

export async function lampirkanFoto(wrapper, jumlah = 1) {
	const input = wrapper.find('[data-test="input-foto"]');
	const files = Array.from({ length: jumlah }, (_, i) => new File(["x"], `f${i}.jpg`, { type: "image/jpeg" }));
	Object.defineProperty(input.element, "files", { value: files, configurable: true });
	await input.trigger("change");
	await flushPromises();
}
