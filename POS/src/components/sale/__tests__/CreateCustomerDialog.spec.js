// @vitest-environment jsdom
import { flushPromises, mount } from "@vue/test-utils";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

const { call, showError, showSuccess, settings, shift, ensureCSRFToken } = vi.hoisted(() => ({
	call: vi.fn(), showError: vi.fn(), showSuccess: vi.fn(), ensureCSRFToken: vi.fn(),
	settings: { miraayaInstalled: false }, shift: { profileCustomer: "UMUM" },
}));
vi.mock("@/stores/posSettings", () => ({ usePOSSettingsStore: () => settings }));
vi.mock("@/stores/posShift", () => ({ usePOSShiftStore: () => shift }));
vi.mock("@/composables/usePermissions", () => ({ usePOSPermissions: () => ({ canCreateCustomer: async () => true, canEditCustomer: async () => true }) }));
vi.mock("@/composables/useToast", () => ({ useToast: () => ({ showError, showSuccess }) }));
vi.mock("@/utils/csrf", () => ({ ensureCSRFToken }));
vi.mock("@/utils/logger", () => ({ logger: { create: () => ({ error: vi.fn() }) } }));
vi.mock("frappe-ui", () => ({
	call,
	Dialog: { template: '<div><slot name="body-content" /><slot name="actions" /></div>' },
	Button: { props: ["disabled", "loading"], template: '<button :disabled="disabled || loading"><slot /></button>' },
	Input: { props: ["modelValue", "type", "placeholder", "required", "disabled"], emits: ["update:modelValue"], template: '<input :type="type" :value="modelValue" :placeholder="placeholder" :required="required" :disabled="disabled" @input="$emit(\'update:modelValue\', $event.target.value)" />' },
	createResource: (options) => {
		const resource = { data: null, reload: vi.fn(async () => {
			resource.data = options.makeParams().doctype === "Selling Settings" ? { customer_group: "Retail", territory: "All Territories" } : [{ name: options.makeParams().doctype === "Customer Group" ? "Retail" : "All Territories" }];
			options.onSuccess?.(resource.data);
			return resource.data;
		}) };
		return resource;
	},
}));

globalThis.__ = (text) => text;
import CreateCustomerDialog from "../CreateCustomerDialog.vue";

let wrapper;
const button = (text) => wrapper.findAll("button").find((item) => item.text().includes(text));
const nameInput = () => wrapper.get('input[placeholder="Enter customer name"]');
const open = async (props = {}) => {
	wrapper = mount(CreateCustomerDialog, { props: { modelValue: true, posProfile: "POS-1", ...props }, global: { mocks: { __: globalThis.__ } } });
	await flushPromises();
};
const base = async () => {
	await wrapper.get('input[type="tel"]').setValue("+62 812 3456 7890");
	await nameInput().setValue("Adi");
};
const upload = async () => {
	const input = wrapper.get('input[type="file"]');
	const file = new File(["%PDF-1.7"], "ktp.pdf", { type: "application/pdf" });
	Object.defineProperty(input.element, "files", { configurable: true, value: [file] });
	await input.trigger("change");
	return file;
};

beforeEach(() => {
	vi.useFakeTimers();
	vi.clearAllMocks();
	settings.miraayaInstalled = false;
	ensureCSRFToken.mockResolvedValue(true);
	call.mockResolvedValue({ nik: false, photo: false, credit_requested: 0, tax_requested: 0 });
	vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: true, json: async () => ({ message: { name: "CUST-1", customer_name: "Adi" } }) }));
});
afterEach(() => { wrapper?.unmount(); vi.useRealTimers(); vi.unstubAllGlobals(); });

it("defaults the invoice name to the customer name and preserves a manual override", async () => {
	await open();
	await base();
	await button("Data tambahan").trigger("click");
	expect(wrapper.get("#customer-invoice-name").element.value).toBe("Adi");
	await nameInput().setValue("Adi Baru");
	expect(wrapper.get("#customer-invoice-name").element.value).toBe("Adi Baru");
	await wrapper.get("#customer-invoice-name").setValue("PT Pembeli");
	await nameInput().setValue("Adi Lain");
	expect(wrapper.get("#customer-invoice-name").element.value).toBe("PT Pembeli");
});

it("saves a regular customer without optional identity and normalizes the phone", async () => {
	await open();
	await base();
	await button("Buat Customer").trigger("click");
	await flushPromises();
	const request = fetch.mock.calls[0][1];
	const payload = JSON.parse(request.body.get("payload"));
	expect(payload.mobile_no).toBe("081234567890");
	expect(payload.profile).toEqual({ credit_requested: false, tax_requested: false, invoice_name: "Adi", invoice_address: "" });
	expect(request.body.has("nik")).toBe(false);
	expect(wrapper.emitted("customer-created")).toHaveLength(1);
});

it("blocks empty name and phone", async () => {
	await open();
	expect(button("Buat Customer").element.disabled).toBe(true);
	await nameInput().setValue("Adi");
	expect(button("Buat Customer").element.disabled).toBe(true);
	expect(fetch).not.toHaveBeenCalled();
});

it("requires only identity and document for credit, accepts PDF and a 14 digit identity", async () => {
	await open();
	await base();
	await wrapper.findAll('input[type="checkbox"]')[0].setValue(true);
	expect(wrapper.get("#customer-email").attributes("required")).toBeUndefined();
	await button("Buat Customer").trigger("click");
	expect(showError).toHaveBeenLastCalledWith("NIK/NPWP wajib untuk pengajuan ini.");
	await wrapper.get("#customer-identity").setValue("1".repeat(14));
	await button("Buat Customer").trigger("click");
	expect(showError).toHaveBeenLastCalledWith("Dokumen KTP/NPWP wajib untuk pengajuan ini.");
	await upload();
	await button("Buat Customer").trigger("click");
	await flushPromises();
	const body = fetch.mock.calls[0][1].body;
	expect(body.get("nik")).toBe("1".repeat(14));
	expect(body.get("photo").name).toBe("ktp.pdf");
	expect(JSON.parse(body.get("payload")).profile.credit_requested).toBe(true);
});

it("requires email and address for tax and keeps the default invoice name", async () => {
	await open();
	await base();
	await wrapper.findAll('input[type="checkbox"]')[1].setValue(true);
	await wrapper.get("#customer-identity").setValue("1".repeat(16));
	await upload();
	await button("Buat Customer").trigger("click");
	expect(showError).toHaveBeenLastCalledWith("Email wajib untuk pengajuan faktur pajak.");
	await wrapper.get("#customer-email").setValue("buyer@example.com");
	await button("Buat Customer").trigger("click");
	expect(showError).toHaveBeenLastCalledWith("Alamat faktur wajib diisi.");
	await wrapper.get("#customer-invoice-address").setValue("Jalan Pembeli");
	await button("Buat Customer").trigger("click");
	await flushPromises();
	expect(JSON.parse(fetch.mock.calls[0][1].body.get("payload")).profile.invoice_name).toBe("Adi");
});

it("loads existing requests and saves edits using stored identity without returning it to the cart", async () => {
	call.mockResolvedValue({ nik: true, photo: true, credit_requested: 1, tax_requested: 1, invoice_name: "PT Pembeli", invoice_address: "Jalan Lama", email: "buyer@example.com" });
	await open({ customer: { name: "CUST-1", customer_name: "Adi", mobile_no: "081234567890" } });
	expect(wrapper.get("#customer-invoice-name").element.value).toBe("PT Pembeli");
	expect(wrapper.find("#customer-identity").exists()).toBe(false);
	expect(wrapper.text()).toContain("Sudah tersimpan");
	await wrapper.get("#customer-invoice-address").setValue("Jalan Baru");
	await button("Simpan Perubahan").trigger("click");
	await flushPromises();
	const body = fetch.mock.calls[0][1].body;
	expect(body.get("customer")).toBe("CUST-1");
	expect(body.has("nik")).toBe(false);
	expect(JSON.parse(body.get("payload")).profile.invoice_address).toBe("Jalan Baru");
	expect(wrapper.emitted("customer-updated")).toHaveLength(1);
});

it("does not overwrite profile data if loading the existing customer fails", async () => {
	call.mockRejectedValue(new Error("offline"));
	await open({ customer: { name: "CUST-1", customer_name: "Adi", mobile_no: "081234567890" } });
	expect(wrapper.text()).toContain("Data tambahan belum bisa dimuat");
	expect(button("Simpan Perubahan").element.disabled).toBe(true);
	expect(fetch).not.toHaveBeenCalled();
});

it("blocks a phone registered to another customer", async () => {
	call.mockResolvedValue({ customer: { name: "OTHER", customer_name: "Budi" } });
	await open();
	await base();
	await vi.advanceTimersByTimeAsync(400);
	await flushPromises();
	expect(button("Buat Customer").element.disabled).toBe(true);
	expect(fetch).not.toHaveBeenCalled();
});

it("keeps the dialog open and emits no customer when the transaction fails", async () => {
	fetch.mockResolvedValue({ ok: false, json: async () => ({ _server_messages: JSON.stringify([JSON.stringify({ message: "Dokumen ditolak" })]) }) });
	await open();
	await base();
	await button("Buat Customer").trigger("click");
	await flushPromises();
	expect(showError).toHaveBeenLastCalledWith("Dokumen ditolak");
	expect(wrapper.emitted("customer-created")).toBeUndefined();
});
