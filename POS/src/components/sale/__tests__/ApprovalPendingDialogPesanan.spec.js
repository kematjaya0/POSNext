// @vitest-environment jsdom
import { flushPromises, mount } from "@vue/test-utils";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { submits } = vi.hoisted(() => ({ submits: {} }));
vi.mock("frappe-ui", () => ({
	Dialog: { template: "<div><slot name='body' /></div>" },
	Button: { props: ["loading"], template: "<button><slot /></button>" },
	FeatherIcon: { template: "<i />" },
	createResource: ({ url }) => ({
		submit: vi.fn(async (args) => {
			submits[url.split(".").pop()] = args;
			return submits[`reply_${url.split(".").pop()}`] || {};
		}),
	}),
}));
vi.mock("@/composables/useConfirm", () => ({ confirmAction: vi.fn(async () => true) }));
globalThis.__ = (s, args = []) => String(s).replace(/\{(\d+)\}/g, (_, i) => args[i]);

import ApprovalPendingDialog from "@/components/sale/ApprovalPendingDialog.vue";

const mountDialog = (info) =>
	mount(ApprovalPendingDialog, {
		props: { modelValue: true, info },
		global: { mocks: { __: globalThis.__ } },
	});
const cekStatus = (w) => w.findAll("button").find((b) => /Cek Status/i.test(b.text()));

beforeEach(() => {
	for (const key of Object.keys(submits)) delete submits[key];
});

describe("ApprovalPendingDialog for a Pesanan", () => {
	it("asks the server about the Sales Order and reports the status to the cart", async () => {
		const status = { found: true, status: "Approved", invoice_submitted: true };
		submits.reply_get_pos_approval_status = status;
		const w = mountDialog({ name: "SO-1", doctype: "Sales Order", lines: [] });
		await flushPromises();
		await cekStatus(w).trigger("click");
		await flushPromises();
		expect(submits.get_pos_approval_status).toEqual({ invoice_name: "SO-1", doctype: "Sales Order" });
		expect(w.emitted("status-checked")).toEqual([[status]]);
	});

	it("a sale of Sales Invoice keeps asking as an invoice", async () => {
		submits.reply_get_pos_approval_status = { found: true, status: "Pending", pending_role: "Kepala Toko" };
		const w = mountDialog({ name: "SINV-1", lines: [] });
		await flushPromises();
		await cekStatus(w).trigger("click");
		await flushPromises();
		expect(submits.get_pos_approval_status.doctype).toBe("Sales Invoice");
		expect(w.emitted("status-checked")[0][0].status).toBe("Pending");
	});

	it("a rejection shows the reason", async () => {
		const status = { found: true, status: "Rejected", rejection_reason: "Margin tipis" };
		submits.reply_get_pos_approval_status = status;
		const info = { name: "SO-1", doctype: "Sales Order", lines: [] };
		const w = mountDialog(info);
		await flushPromises();
		await cekStatus(w).trigger("click");
		await flushPromises();
		expect(w.emitted("status-checked")).toEqual([[status]]);
	});
});
