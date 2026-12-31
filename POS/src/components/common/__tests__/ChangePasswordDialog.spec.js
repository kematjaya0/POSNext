// @vitest-environment jsdom
import { flushPromises, mount } from "@vue/test-utils";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { call, clearCache, cachePassword, showSuccess } = vi.hoisted(() => ({
	call: vi.fn(), clearCache: vi.fn(), cachePassword: vi.fn(), showSuccess: vi.fn(),
}));
vi.mock("@/utils/apiWrapper", () => ({ call }));
vi.mock("@/composables/useSessionLock", () => ({
	useSessionLock: () => ({ clearCachedPasswordHash: clearCache, cachePasswordHashFromLogin: cachePassword }),
}));
vi.mock("@/composables/useToast", () => ({ useToast: () => ({ showSuccess }) }));
vi.mock("frappe-ui", () => ({
	Dialog: {
		name: "Dialog",
		props: ["modelValue", "options", "dismissable"],
		emits: ["update:modelValue"],
		template: '<div v-if="modelValue"><slot name="body-content" /><slot name="actions" /></div>',
	},
}));
import ChangePasswordDialog from "../ChangePasswordDialog.vue";

globalThis.__ = (s) => s;
const wrappers = [];
beforeEach(() => { vi.clearAllMocks(); call.mockResolvedValue(null); cachePassword.mockResolvedValue(); });
afterEach(() => { for (const wrapper of wrappers.splice(0)) wrapper.unmount(); });

function open(props = {}) {
	const wrapper = mount(ChangePasswordDialog, {
		props: { modelValue: true, ...props }, global: { mocks: { __: globalThis.__ } },
	});
	wrappers.push(wrapper);
	return wrapper;
}
async function fill(wrapper, old = "Old example 42!", next = "New example 53!", repeat = next) {
	await wrapper.get('[name="old_password"]').setValue(old);
	await wrapper.get('[name="new_password"]').setValue(next);
	await wrapper.get('[name="repeat_password"]').setValue(repeat);
}
const submit = (wrapper) => wrapper.get("form").trigger("submit");

describe("Ganti Password POS", () => {
	it("changes only the current user's password, updates offline unlock and keeps the session", async () => {
		const wrapper = open();
		await fill(wrapper);
		await submit(wrapper); await flushPromises();
		expect(call).toHaveBeenCalledOnce();
		expect(call).toHaveBeenCalledWith("nextend.absensi.api.change_password", {
			old_password: "Old example 42!", new_password: "New example 53!",
		});
		expect(clearCache).toHaveBeenCalledOnce();
		expect(cachePassword).toHaveBeenCalledOnce();
		expect(cachePassword).toHaveBeenCalledWith("New example 53!");
		expect(clearCache.mock.invocationCallOrder[0]).toBeLessThan(cachePassword.mock.invocationCallOrder[0]);
		expect(wrapper.emitted("update:modelValue")).toEqual([[false]]);
		expect(showSuccess).toHaveBeenCalledWith(expect.stringContaining("tetap login"));
		expect(wrapper.findAll('input:not([type="checkbox"])').every((i) => i.element.value === "")).toBe(true);
	});

	it.each([
		["", "New example 53!", "New example 53!", "Isi password lama"],
		["Old example 42!", "New example 53!", "Different", "belum sama"],
		["Same example 42!", "Same example 42!", "Same example 42!", "harus berbeda"],
	])("validates fields before sending a request (%s)", async (old, next, repeat, message) => {
		const wrapper = open(); await fill(wrapper, old, next, repeat); await submit(wrapper);
		expect(call).not.toHaveBeenCalled();
		expect(wrapper.get('[role="alert"]').text()).toContain(message);
	});

	it("shows wrong-password or policy errors without changing the offline verifier", async () => {
		call.mockRejectedValue({ messages: ["Password lama salah."] });
		const wrapper = open(); await fill(wrapper); await submit(wrapper); await flushPromises();
		expect(wrapper.get('[role="alert"]').text()).toBe("Password lama salah.");
		expect(clearCache).not.toHaveBeenCalled();
		expect(cachePassword).not.toHaveBeenCalled();
		expect(wrapper.emitted("update:modelValue")).toBeUndefined();
		expect(wrapper.get('button[type="submit"]').element.disabled).toBe(false);
	});

	it("blocks offline requests and explains that a connection is needed", async () => {
		const wrapper = open({ offline: true });
		expect(wrapper.get('[role="status"]').text()).toContain("Sambungkan ke internet");
		expect(wrapper.get('button[type="submit"]').element.disabled).toBe(true);
		await submit(wrapper);
		expect(call).not.toHaveBeenCalled();
	});

	it("prevents double submission and dismissal while saving", async () => {
		let finish;
		call.mockImplementation(() => new Promise((resolve) => { finish = resolve; }));
		const wrapper = open(); await fill(wrapper); await submit(wrapper); await submit(wrapper);
		expect(call).toHaveBeenCalledOnce();
		expect(wrapper.get('button[type="submit"]').element.disabled).toBe(true);
		const dialog = wrapper.findComponent({ name: "Dialog" });
		expect(dialog.props("dismissable")).toBe(false);
		dialog.vm.$emit("update:modelValue", false);
		expect(wrapper.emitted("update:modelValue")).toBeUndefined();
		finish(); await flushPromises();
	});

	it("clears sensitive fields and visibility when reopened", async () => {
		const wrapper = open(); await fill(wrapper);
		await wrapper.get('[type="checkbox"]').setValue(true);
		expect(wrapper.get('[name="new_password"]').attributes("type")).toBe("text");
		await wrapper.setProps({ modelValue: false }); await wrapper.setProps({ modelValue: true });
		expect(wrapper.get('[name="new_password"]').attributes("type")).toBe("password");
		expect(wrapper.findAll('input:not([type="checkbox"])').every((i) => i.element.value === "")).toBe(true);
	});

	it("reports a successful server change even when local caching is unavailable", async () => {
		cachePassword.mockRejectedValue(new Error("Local crypto unavailable"));
		const wrapper = open(); await fill(wrapper); await submit(wrapper); await flushPromises();
		expect(clearCache).toHaveBeenCalledOnce();
		expect(showSuccess).toHaveBeenCalledOnce();
		expect(wrapper.find('[role="alert"]').exists()).toBe(false);
		expect(wrapper.emitted("update:modelValue")).toEqual([[false]]);
	});
});
