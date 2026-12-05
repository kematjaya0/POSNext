// @vitest-environment jsdom
import { flushPromises, mount } from "@vue/test-utils";
import { beforeEach, describe, expect, it, vi } from "vitest";

const call = vi.fn();
vi.mock("@/utils/apiWrapper", () => ({ call: (...args) => call(...args) }));

vi.mock("frappe-ui", () => ({
	Dialog: { template: "<div><slot name='body-content' /><slot name='actions' /></div>" },
	Button: { template: "<button @click=\"$emit('click')\"><slot /></button>", emits: ["click"] },
}));
vi.mock("@/utils/currency", () => ({ formatCurrency: (n) => String(n) }));
vi.mock("@/utils/itemAddons", async (importOriginal) => {
	const original = await importOriginal();
	return {
		...original,
		getAvailableAddons: (_item, jenis) => {
			globalThis.__tintaJenis = jenis;
			if (globalThis.__tanpaTinta) return { items: [], groups: [] };
			return {
				items: [
					{ item_code: "PRP-YEL", item_name: "Propan Yellow", addon_group: "Tinta Propan" },
					{ item_code: "PRP-RED", item_name: "Propan Red", addon_group: "Tinta Propan" },
					{ item_code: "LOOSE", item_name: "Loose", addon_group: null },
				],
				groups: ["Tinta Propan"],
			};
		},
		isOpenPriceItem: (code) => code === "BASE",
	};
});
globalThis.__ = (s) => s;

import TintingDialog from "@/components/sale/TintingDialog.vue";

const ITEM = { item_code: "BASE", item_name: "Base", warehouse: "W1", rate: 60000 };

async function open(tinting = null, item = {}) {
	const wrapper = mount(TintingDialog, {
		props: { modelValue: false, item: { ...ITEM, ...item, tinting } },
		global: { mocks: { __: (s) => s } },
	});
	await wrapper.setProps({ modelValue: true });
	return wrapper;
}

function hppInput(wrapper) {
	return wrapper.find("[data-test=tinting-hpp]");
}

async function save(wrapper, arg = 0) {
	await wrapper.findAll("button").find((b) => b.text() === "Save").trigger("click");
	return wrapper.emitted("save")?.at(-1)?.[arg];
}

async function fill(wrapper) {
	await wrapper.find("[data-test=tinting-job]").setValue("J-1");
	await hppInput(wrapper).setValue("5000");
}

describe("TintingDialog", () => {
	beforeEach(() => {
		call.mockReset();
		globalThis.__tanpaTinta = false;
	});

	it("uses the machine's pengait label and placeholder", async () => {
		call.mockResolvedValue({
			label: "Formula Name",
			contoh_no_job: "Devon Cream",
			pengait_unik: false,
		});
		const wrapper = await open();
		await flushPromises();
		expect(call).toHaveBeenCalledWith("nextend.tinting_import.api.job_hint", {
			item_code: "BASE",
			warehouse: "W1",
		});
		expect(wrapper.text()).toContain("Formula Name");
		expect(wrapper.find("[data-test=tinting-job]").attributes("placeholder")).toBe("Devon Cream");
		expect(wrapper.text()).toContain("persis seperti di layar mesin");
	});

	it("falls back to the default label when the hint fails", async () => {
		call.mockResolvedValue(null);
		const wrapper = await open();
		await flushPromises();
		expect(wrapper.text()).toContain("No. Job Mesin");
		expect(wrapper.text()).not.toContain("persis seperti di layar mesin");
	});

	it("asks one HPP tinta, not one per tinta", async () => {
		const wrapper = await open();
		expect(globalThis.__tintaJenis).toBe("Tinta Produksi");
		expect(wrapper.findAll("input[inputmode=decimal]:not([data-test=tinting-rate])")).toHaveLength(1);
		expect(wrapper.text()).not.toContain("Propan Yellow");
		expect(wrapper.text()).not.toContain("Gelondongan");
		expect(wrapper.find("[data-test=tinting-job]").attributes("placeholder")).toBe("");
	});

	it("formats the HPP while typing and saves the total with the job", async () => {
		const wrapper = await open();
		await wrapper.find("[data-test=tinting-job]").setValue(" J-77 ");
		await hppInput(wrapper).setValue("15000");
		expect(hppInput(wrapper).element.value).toBe("15,000");
		expect(await save(wrapper)).toEqual({ job: "J-77", hpp_tinta: 15000 });
	});

	it("needs a job and an HPP above 0", async () => {
		const wrapper = await open();
		await hppInput(wrapper).setValue("5000");
		expect(await save(wrapper)).toBeUndefined();
		expect(wrapper.find("[data-test=tinting-error]").exists()).toBe(true);

		await wrapper.find("[data-test=tinting-job]").setValue("J-1");
		await hppInput(wrapper).setValue("0");
		expect(await save(wrapper)).toBeUndefined();
		await hppInput(wrapper).setValue("");
		expect(await save(wrapper)).toBeUndefined();
	});

	it("reopens with the saved job and total, including an old per tinta line", async () => {
		let wrapper = await open({ job: "J-2", hpp_tinta: 12000 });
		expect(wrapper.find("[data-test=tinting-job]").element.value).toBe("J-2");
		expect(hppInput(wrapper).element.value).toBe("12,000");

		wrapper = await open({
			job: "J-1",
			hpp_tinta: 2500,
			tinta: [{ item_code: "PRP-YEL", addon_group: "Tinta Propan", item_name: "Y", amount: 2500 }],
		});
		expect(hppInput(wrapper).element.value).toBe("2,500");
		await hppInput(wrapper).setValue("3000");
		expect(await save(wrapper)).toEqual({ job: "J-1", hpp_tinta: 3000 });
	});

	it("refuses a base without tinta in its warehouse", async () => {
		globalThis.__tanpaTinta = true;
		const wrapper = await open();
		expect(hppInput(wrapper).exists()).toBe(false);
		expect(wrapper.find("[data-test=tinting-none]").exists()).toBe(true);
		await wrapper.find("[data-test=tinting-job]").setValue("J-1");
		expect(await save(wrapper)).toBeUndefined();
		expect(wrapper.find("[data-test=tinting-error]").exists()).toBe(true);
	});

	it("removes the tinta", async () => {
		const wrapper = await open({ job: "J-1", hpp_tinta: 100, tinta: [] });
		await wrapper.findAll("button").find((b) => b.text() === "Hapus Tinta").trigger("click");
		expect(wrapper.emitted("save").at(-1)[0]).toBeNull();
	});

	it("shows the selling price and saves a changed open price", async () => {
		const wrapper = await open();
		const rate = wrapper.find("[data-test=tinting-rate]");
		expect(rate.element.value).toBe("60,000");
		expect(rate.element.readOnly).toBe(false);
		await fill(wrapper);
		expect(await save(wrapper, 1)).toBeNull();

		await rate.setValue("75000");
		expect(rate.element.value).toBe("75,000");
		expect(await save(wrapper, 1)).toBe(75000);
	});

	it("rejects an open price of 0", async () => {
		const wrapper = await open();
		await fill(wrapper);
		await wrapper.find("[data-test=tinting-rate]").setValue("0");
		expect(await save(wrapper)).toBeUndefined();
		expect(wrapper.find("[data-test=tinting-error]").text()).toContain("Harga jual");
	});

	it("keeps the price read-only for a non open price item or a promotion", async () => {
		for (const item of [{ item_code: "OTHER" }, { pricing_rules: "PR-1" }, { pricing_rules: ["PR-1"] }]) {
			const wrapper = await open(null, item);
			const rate = wrapper.find("[data-test=tinting-rate]");
			expect(rate.element.readOnly).toBe(true);
			await rate.setValue("1");
			await fill(wrapper);
			expect(await save(wrapper, 1)).toBeNull();
		}
	});
});
