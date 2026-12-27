// @vitest-environment jsdom
import { flushPromises, mount } from "@vue/test-utils";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { submitStatus } = vi.hoisted(() => ({ submitStatus: vi.fn() }));
vi.mock("frappe-ui", () => ({
	Dialog: { template: "<div><slot name='body' /></div>" },
	Button: { template: "<button><slot /></button>" },
	FeatherIcon: { template: "<i />" },
	createResource: () => ({ submit: submitStatus }),
}));
vi.mock("@/composables/useConfirm", () => ({ confirmAction: vi.fn() }));
globalThis.__ = (text, args = []) => text.replace(/\{(\d)\}/g, (_, i) => args[i]);

import ApprovalPendingDialog from "@/components/sale/ApprovalPendingDialog.vue";

function mountDialog(info) {
	return mount(ApprovalPendingDialog, {
		props: { modelValue: true, info },
		global: { mocks: { __: globalThis.__ } },
	});
}

describe("POS sales approval status", () => {
	beforeEach(() => submitStatus.mockReset());

	it("checks the Sales Order instead of looking it up as a Sales Invoice", async () => {
		const status = { found: true, status: "Pending", pending_role: "CEO" };
		submitStatus.mockResolvedValue(status);
		const wrapper = mountDialog({ name: "SO-PT", doctype: "Sales Order" });
		await wrapper.findAll("button").find((button) => button.text() === "Cek Status").trigger("click");
		await flushPromises();
		expect(submitStatus).toHaveBeenCalledWith({ invoice_name: "SO-PT", doctype: "Sales Order" });
		expect(wrapper.emitted("status-checked")).toEqual([[status]]);
		expect(wrapper.emitted("update:modelValue")).toBeUndefined();
	});

	it("says which branch the goods come from and why", () => {
		const wrapper = mountDialog({
			name: "N-1",
			lines: [
				{
					item_code: "A",
					reason: "other_branch",
					ambil_cabang_lain: 1,
					gudang_asal: "SUDIRMAN - MJP",
					alasan_cabang_lain: "Dekat customer",
				},
			],
		});
		expect(wrapper.text()).toContain("padahal stok cabang sendiri masih cukup");
		expect(wrapper.text()).toContain("SUDIRMAN - MJP");
		expect(wrapper.text()).toContain("Dekat customer");
	});

	it("shows the release reason when approval is complete but the source is still draft", () => {
		const wrapper = mountDialog({
			name: "SO-PT",
			approval_status: "Approved",
			release_message: "Dokumen perlu di-submit manual.",
		});
		expect(wrapper.text()).toContain("Approval Selesai");
		expect(wrapper.text()).toContain("Dokumen perlu di-submit manual.");
		expect(wrapper.text()).not.toContain("Batalkan Transaksi");
	});
});
