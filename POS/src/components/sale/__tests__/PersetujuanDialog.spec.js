// @vitest-environment jsdom
import { flushPromises, mount } from "@vue/test-utils";
import { beforeEach, describe, expect, it, vi } from "vitest";

const call = vi.fn();
vi.mock("@/utils/apiWrapper", () => ({ call: (...args) => call(...args) }));
vi.mock("frappe-ui", () => ({
	FeatherIcon: { template: "<i />" },
	Dialog: { template: "<div><slot name='body-content' /></div>" },
	Button: {
		props: ["disabled", "loading"],
		template: "<button :disabled=\"disabled\" @click=\"$emit('click')\"><slot /></button>",
		emits: ["click"],
	},
}));
globalThis.__ = (s, args = []) => String(s).replace(/\{(\d+)\}/g, (_, i) => args[i]);

import PersetujuanDialog from "@/components/sale/PersetujuanDialog.vue";

const ITEM = {
	name: "TT-0001",
	brand: "PROPAN",
	cabang: "UTAMA",
	posting_date: "2026-12-01",
	posting_time: "09:15:00",
	status: "Baru",
	tinta: [{ item_code: "PRP-BLUE", item_name: "TINTA PROPAN  BLUE", qty_kemasan: 2, uom: "Liter" }],
	diajukan_oleh: "SPG UTAMA",
	bisa_setujui: true,
	bisa_batal: true,
	perlu_alasan: true,
};

let antrean;

function respond() {
	antrean = [ITEM];
	call.mockImplementation(async (method) => {
		if (method === "nextend.persetujuan.ringkasan")
			return { penyetuju: true, total: antrean.length, jenis: [{ key: "tuang_tinta", label: "Tuang Tinta", jumlah: antrean.length }] };
		if (method === "nextend.persetujuan.daftar") return antrean;
		if (method === "nextend.tuang_tinta.setujui") {
			antrean = [];
			return null;
		}
		return null;
	});
}

async function open() {
	const wrapper = mount(PersetujuanDialog, {
		props: { modelValue: false },
		global: { mocks: { __: globalThis.__ } },
	});
	await wrapper.setProps({ modelValue: true });
	await flushPromises();
	return wrapper;
}

describe("PersetujuanDialog", () => {
	beforeEach(() => call.mockReset());

	it("membuka jenis yang punya antrean dengan jumlah dan cabang", async () => {
		respond();
		const wrapper = await open();
		expect(wrapper.find('[data-test="jenis-tuang_tinta"]').text()).toContain("Tuang Tinta");
		expect(wrapper.find('[data-test="jenis-tuang_tinta"]').text()).toContain("1");
		expect(call).toHaveBeenCalledWith("nextend.persetujuan.daftar", { jenis: "tuang_tinta" });
		const row = wrapper.find('[data-test="tuang-TT-0001"]');
		expect(row.text()).toContain("UTAMA");
		expect(row.text()).toContain("SPG UTAMA");
	});

	it("menyetujui langsung dari kotak lalu memuat ulang ringkasan", async () => {
		respond();
		const wrapper = await open();
		await wrapper.find('[data-test="setujui"]').trigger("click");
		await flushPromises();
		expect(call).toHaveBeenCalledWith("nextend.tuang_tinta.setujui", { name: "TT-0001" });
		expect(wrapper.find('[data-test="kotak-notice"]').text()).toContain("TT-0001 disetujui");
		expect(wrapper.find('[data-test="kosong"]').text()).toContain("Tidak ada permohonan tuang");
		const changed = wrapper.emitted("changed");
		expect(changed.at(-1)[0].total).toBe(0);
	});
});
