import { describe, expect, it, vi } from "vitest";

import { lepasKeranjang } from "@/utils/penjualanDitahan";

function toko() {
	const urutan = [];
	return {
		urutan,
		cartStore: { clearCart: vi.fn(() => urutan.push("keranjang")) },
		draftsStore: { deleteDraft: vi.fn(() => urutan.push("draf")) },
	};
}

describe("lepasKeranjang", () => {
	it("mengosongkan keranjang dan menghapus draf yang dibayar", () => {
		const { cartStore, draftsStore } = toko();
		lepasKeranjang({ cartStore, draftsStore, draftId: "DRAFT-1" });
		expect(cartStore.clearCart).toHaveBeenCalledOnce();
		expect(draftsStore.deleteDraft).toHaveBeenCalledWith("DRAFT-1");
	});

	it("tanpa draf tidak menghapus apa pun", () => {
		const { cartStore, draftsStore } = toko();
		lepasKeranjang({ cartStore, draftsStore, draftId: null });
		expect(cartStore.clearCart).toHaveBeenCalledOnce();
		expect(draftsStore.deleteDraft).not.toHaveBeenCalled();
	});

	it("keranjang dikosongkan sebelum draf dihapus", () => {
		const { cartStore, draftsStore, urutan } = toko();
		lepasKeranjang({ cartStore, draftsStore, draftId: "DRAFT-1" });
		expect(urutan).toEqual(["keranjang", "draf"]);
	});
});
