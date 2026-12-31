// @vitest-environment jsdom
import { flushPromises, mount } from "@vue/test-utils";
import { beforeEach, expect, it, vi } from "vitest";

const { call } = vi.hoisted(() => ({ call: vi.fn() }));
vi.mock("@/utils/apiWrapper", () => ({ call }));
globalThis.__ = (s) => s;

import SpgFakturSheet from "@/components/sale/SpgFakturSheet.vue";

const mountSheet = (props = {}) => mount(SpgFakturSheet, {
	props: { customer: "Pembeli", shift: "POS-001", modelValue: false, ...props },
	global: { mocks: { __: globalThis.__ }, stubs: { teleport: true } },
});

beforeEach(() => {
	call.mockReset();
	call.mockResolvedValue({ nama: "Pembeli", npwp: "0123456789123456", alamat: "", email: "" });
});

it("only looks up the buyer when opened and carries partial data without overwriting the profile", async () => {
	const wrapper = mountSheet();
	expect(call).not.toHaveBeenCalled();
	await wrapper.setProps({ modelValue: true });
	await flushPromises();
	expect(call).toHaveBeenCalledWith("nextend.pos_order.get_faktur_customer", {
		customer: "Pembeli", pos_opening_shift: "POS-001",
	});
	expect(wrapper.get("input[inputmode=numeric]").element.value).toBe("0123456789123456");
	await wrapper.get("textarea").setValue("Jalan Baru");
	await wrapper.get("form").trigger("submit");
	expect(wrapper.emitted("save")).toEqual([[{
		customer: "Pembeli", kurang: ["Email faktur"], changes: { alamat: "Jalan Baru" },
	}]]);
	await wrapper.unmount();
});

it("restores unsaved details on reopen and lets the SPG remove the request", async () => {
	const wrapper = mountSheet({ modelValue: true, request: { changes: { alamat: "Jalan Baru" } } });
	await flushPromises();
	expect(wrapper.get("textarea").element.value).toBe("Jalan Baru");
	await wrapper.findAll("button").find((button) => button.text() === "Hapus permintaan").trigger("click");
	expect(wrapper.emitted("save")).toEqual([[null]]);
	await wrapper.unmount();
});


it("accepts a 14 digit buyer identity saved from the customer profile", async () => {
	const wrapper = mountSheet({ modelValue: true });
	await flushPromises();
	await wrapper.get("input[inputmode=numeric]").setValue("01234567891234");
	await wrapper.get("form").trigger("submit");
	expect(wrapper.emitted("save")[0][0].changes.npwp).toBe("01234567891234");
	expect(wrapper.emitted("save")[0][0].kurang).not.toContain("NPWP/NIK");
	wrapper.unmount();
});
