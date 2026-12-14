// @vitest-environment jsdom
import { flushPromises, mount } from "@vue/test-utils";
import { beforeEach, describe, expect, it, vi } from "vitest";

const call = vi.fn();
vi.mock("@/utils/apiWrapper", () => ({ call: (...args) => call(...args) }));
vi.mock("@/composables/useShift", () => ({ applyShiftData: vi.fn() }));
vi.mock("@/composables/useToast", () => ({ useToast: () => ({ showError: vi.fn() }) }));
vi.mock("frappe-ui", () => ({
	Dialog: { template: "<div><slot name='body-content' /><slot name='actions' /></div>" },
	Button: { template: "<button><slot /></button>" },
}));
globalThis.__ = (s) => String(s);

import SpgShiftDialog from "@/components/sale/SpgShiftDialog.vue";

function mountDialog(props = {}) {
	return mount(SpgShiftDialog, {
		props: { modelValue: false, ...props },
		global: { mocks: { __: globalThis.__ } },
	});
}

describe("SpgShiftDialog", () => {
	beforeEach(() => {
		call.mockReset();
		call.mockResolvedValue([]);
	});

	it("loads the open shifts when it mounts already open (opened while the POS was loading)", async () => {
		mountDialog({ modelValue: true });
		await flushPromises();
		expect(call).toHaveBeenCalledWith("nextend.pos_order.get_open_shifts");
	});

	it("does not load while closed, and loads when opened", async () => {
		const wrapper = mountDialog();
		await flushPromises();
		expect(call).not.toHaveBeenCalled();

		await wrapper.setProps({ modelValue: true });
		await flushPromises();
		expect(call).toHaveBeenCalledTimes(1);
	});
});
