// Nota yang ditahan (persetujuan harga atau cek transfer) sudah tersimpan di server
// sebagai draft: kasir bebas melayani pelanggan berikutnya, dan draf POS yang dipakai
// tidak boleh tertinggal untuk dibayar kedua kalinya.
export function lepasKeranjang({ cartStore, draftsStore, draftId }) {
	cartStore.clearCart();
	if (draftId) draftsStore.deleteDraft(draftId);
}
