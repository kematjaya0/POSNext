// @vitest-environment jsdom
import { flushPromises, mount } from "@vue/test-utils";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { buildCard } from "@/components/mobile/approvals/approvalCardModel";
import { decide } from "@/components/mobile/approvals/approvalDecisions";
import { batalText } from "@/utils/cekBayar";
import { call } from "@/utils/apiWrapper";
import ShiftOtomatisDaftar from "../ShiftOtomatisDaftar.vue";

vi.mock("frappe-ui", () => ({
	Button: { template: "<button><slot /></button>" },
	createResource: () => ({}),
}));
vi.mock("@/utils/apiWrapper", () => ({ call: vi.fn(() => Promise.resolve({})) }));

const row = {
	name: "POS-CLO-1",
	opening_shift: "POS-OPN-1",
	kasir_nama: "Ani",
	pos_profile: "Toko A",
	dibuka: "2026-12-31 08:00:00",
	ditutup: "2027-01-01 00:00:05",
	omset: 1000000,
	tunai: 900000,
	tunai_belum_selesai: 700000,
	belum_selesai: [{ names: ["SI-1"], pelanggan: "Budi", cara: ["Cash"], total: 700000, dibuat: "2026-12-31 17:00:00" }],
};

describe("shift ditutup otomatis", () => {
	beforeEach(() => {
		call.mockClear();
		globalThis.__ = (t, a) => (a ? t.replace(/\{(\d)\}/g, (_, i) => a[i]) : t);
	});

	const pasang = () =>
		mount(ShiftOtomatisDaftar, {
			props: { items: [row] },
			global: { mocks: { __: globalThis.__ } },
		});

	it("shows the unfinished sales and marks the shift reviewed", async () => {
		const wrapper = pasang();
		expect(wrapper.text()).toContain("Budi");
		await wrapper.find('[data-test="diperiksa"]').trigger("click");
		await flushPromises();
		expect(call).toHaveBeenCalledWith("nextend.tutup_otomatis.sudah_diperiksa", { closing: "POS-CLO-1" });
		expect(wrapper.emitted("done")).toHaveLength(1);
	});

	it("mobile card has one button and no reject", async () => {
		const card = buildCard("shift_otomatis", row);
		expect(card.approve.label).toBe("Sudah diperiksa");
		expect(card.reject).toBeNull();
		expect(card.sections[0].lines[0].title).toBe("Budi");
		await decide(card, "approve", {});
		expect(call).toHaveBeenCalledWith("nextend.tutup_otomatis.sudah_diperiksa", { closing: "POS-CLO-1" });
	});

	it("asks to return the cash when an approved sale cannot be issued", () => {
		expect(batalText({ keadaan: "gagal_terbit", cek: [] })).toContain("Kembalikan uang pelanggan");
	});
});
