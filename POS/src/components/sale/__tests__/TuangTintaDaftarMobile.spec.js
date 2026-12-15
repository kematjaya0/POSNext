// @vitest-environment jsdom
import { mount } from "@vue/test-utils";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/utils/apiWrapper", () => ({ call: vi.fn() }));
vi.mock("frappe-ui", () => ({
	Button: { template: "<button @click=\"$emit('click')\"><slot /></button>", emits: ["click"] },
}));
globalThis.__ = (s, args = []) => String(s).replace(/\{(\d+)\}/g, (_, i) => args[i]);

import TuangTintaDaftar from "@/components/sale/TuangTintaDaftar.vue";

const opts = (props) => ({ props, global: { mocks: { __: globalThis.__ } } });

const doc = (status, extra = {}) => ({
	name: `TT-${status}`,
	brand: "DULUX",
	posting_date: "2026-12-14",
	posting_time: "8:59:12",
	status,
	diajukan_oleh: "SPG UTAMA",
	warehouse: "UTAMA - MJP",
	gudang: "UTAMA (PT · MJP)",
	tinta: [
		{ item_code: "A", item_name: "TINTA DULUX PHTHALO BLUE", qty_kemasan: 1, uom: "Liter" },
		{ item_code: "B", item_name: "TINTA DULUX BLACK", qty_kemasan: 3, uom: "Liter" },
	],
	foto: [],
	...extra,
});

describe("TuangTintaDaftar - phone card", () => {
	it("shows status, one row per tinta with its amount, and a padded time", () => {
		const w = mount(TuangTintaDaftar, opts({ mobile: true, items: [doc("Baru")] }));
		const card = w.find("[data-test='tuang-TT-Baru']");
		expect(card.find("[data-test='status']").text()).toBe("Menunggu Auditor");
		const rows = card.findAll("[data-test='tinta'] > div");
		expect(rows).toHaveLength(2);
		expect(rows[0].find("dt").text()).toBe("PHTHALO BLUE");
		expect(rows[0].find("dd").text()).toBe("1 Liter");
		expect(card.text()).toContain("08.59 · SPG UTAMA");
		expect(card.text()).not.toContain("8:59:");
	});

	it("labels approved and cancelled requests", () => {
		const w = mount(
			TuangTintaDaftar,
			opts({ mobile: true, items: [doc("Disetujui"), doc("Batal", { alasan_batal: "Salah tinta" })] })
		);
		expect(w.find("[data-test='tuang-TT-Disetujui'] [data-test='status']").text()).toBe("Disetujui");
		const batal = w.find("[data-test='tuang-TT-Batal']");
		expect(batal.find("[data-test='status']").text()).toBe("Dibatalkan");
		expect(batal.text()).toContain("Alasan: Salah tinta");
	});

	it("keeps the desktop layout without status chips when not mobile", () => {
		const w = mount(TuangTintaDaftar, opts({ items: [doc("Baru")] }));
		expect(w.find("[data-test='status']").exists()).toBe(false);
		expect(w.text()).toContain("08.59");
	});
});
