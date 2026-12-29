// @vitest-environment jsdom
import { flushPromises, mount } from "@vue/test-utils";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { setujui, confirm } = vi.hoisted(() => ({ setujui: vi.fn(), confirm: vi.fn() }));
vi.mock("frappe-ui", () => ({
	Button: {
		props: ["disabled", "loading"],
		template: "<button :disabled=\"disabled\" @click=\"$emit('click')\"><slot /></button>",
		emits: ["click"],
	},
}));
vi.mock("@/composables/useConfirm", () => ({ confirmAction: confirm }));
vi.mock("@/composables/approvalActions", () => ({
	approvalRincian: vi.fn(),
	approvalSetujui: setujui,
	approvalSetujuiPesan: () => "disetujui",
	approvalTolak: vi.fn(),
	approvalTolakPesan: () => "ditolak",
	pesanDari: (e) => e.message,
}));
globalThis.__ = (s, args = []) => String(s).replace(/\{(\d+)\}/g, (_, i) => args[i]);

import ApprovalPenjualanDaftar from "@/components/sale/ApprovalPenjualanDaftar.vue";

const DOC = {
	name: "SAR-1",
	sales_docname: "TX-2",
	customer: "Pelanggan",
	item_preview: [],
	item_count: 0,
	grand_total: 3800000,
};
const SERUPA = [{ name: "TX-1", jam: "11:16", status: "Sudah terbit" }];

const buat = (extra = {}) =>
	mount(ApprovalPenjualanDaftar, {
		props: { items: [{ ...DOC, ...extra }] },
		global: { mocks: { __: globalThis.__ } },
	});
const tekanSetujui = async (w) => {
	await w.find('[data-test="setujui"]').trigger("click");
	await flushPromises();
};

describe("ApprovalPenjualanDaftar nota serupa", () => {
	beforeEach(() => {
		setujui.mockReset().mockResolvedValue({});
		confirm.mockReset();
	});

	it("memperingatkan penyetuju dengan nomor nota dan jamnya", () => {
		const teks = buat({ nota_serupa: SERUPA }).find('[data-test="nota-serupa"]').text();
		expect(teks).toBe(
			"Kemungkinan nota ganda: TX-1 pukul 11:16, Sudah terbit. Pastikan ke kasir sebelum menyetujui."
		);
	});

	it("Kembali tidak memanggil server", async () => {
		confirm.mockResolvedValue(false);
		await tekanSetujui(buat({ nota_serupa: SERUPA }));
		const [opsi, teksBrowser] = confirm.mock.calls[0];
		expect(opsi).toMatchObject({ confirmLabel: "Tetap setujui", cancelLabel: "Kembali" });
		expect(opsi.message).toContain("TX-1 pukul 11:16");
		expect(teksBrowser).toContain("TX-1 pukul 11:16");
		expect(setujui).not.toHaveBeenCalled();
	});

	it("Tetap setujui meneruskan persetujuan", async () => {
		confirm.mockResolvedValue(true);
		await tekanSetujui(buat({ nota_serupa: SERUPA }));
		expect(setujui).toHaveBeenCalledWith("SAR-1");
	});

	it("tanpa nota serupa langsung disetujui tanpa konfirmasi", async () => {
		const w = buat({ nota_serupa: [] });
		expect(w.find('[data-test="nota-serupa"]').exists()).toBe(false);
		await tekanSetujui(w);
		expect(confirm).not.toHaveBeenCalled();
		expect(setujui).toHaveBeenCalledWith("SAR-1");
	});
});
