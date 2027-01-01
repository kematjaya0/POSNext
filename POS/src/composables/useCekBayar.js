import { useToast } from "@/composables/useToast";
import { call } from "@/utils/apiWrapper";
import { CEK_METHOD } from "@/utils/cekBayar";
import { ref } from "vue";

/**
 * Cashier actions on a sale held for treasury's check (nextend.cek_bayar).
 * Every call needs the cashier's open shift; the server says why it refuses.
 * Each returns the server result, or null when it failed (already toasted).
 */
export function useCekBayar() {
	const { showError } = useToast();
	const busy = ref("");

	async function run(action, method, params, fallback, modul = CEK_METHOD) {
		busy.value = action;
		try {
			return await call(`${modul}.${method}`, params);
		} catch (error) {
			// Background refresh (badge, closing check) stays quiet, e.g. while offline.
			if (fallback) showError(error?.messages?.[0] || error?.message || fallback);
			return null;
		} finally {
			busy.value = "";
		}
	}

	// Sales held by price approval (nextend.sales_approval.pos_next_bridge).
	const harga = (action, method, invoice, doctype, fallback) =>
		run(
			action,
			method,
			withDoctype({ invoice_name: invoice }, doctype),
			fallback,
			"nextend.sales_approval.pos_next_bridge"
		);

	// `doctype`: what is held (Sales Invoice, Sales Order, Payment Entry); the
	// server's default is Sales Invoice, so a nota needs no extra parameter.
	const withDoctype = (params, doctype) =>
		doctype && doctype !== "Sales Invoice" ? { ...params, doctype } : params;

	return {
		busy,
		kirimUlang: (invoice, doctype = null) =>
			harga("kirim", "kirim_ulang_approval", invoice, doctype, __("Belum bisa dikirim ulang.")),
		batalHarga: (invoice, doctype = null) =>
			harga("batal", "cancel_held_transaction", invoice, doctype, __("Transaksi tidak bisa dibatalkan.")),
		statusCek: (invoice, { silent = false, doctype = null } = {}) =>
			run(
				"status",
				"status_cek",
				withDoctype({ invoice }, doctype),
				silent ? null : __("Status transaksi tidak bisa dimuat.")
			),
		daftarMenunggu: (posProfile, { silent = false } = {}) =>
			run(
				"daftar",
				"daftar_menunggu",
				{ pos_profile: posProfile || null },
				silent ? null : __("Daftar transaksi belum selesai tidak bisa dimuat.")
			),
		batalkan: (draft, doctype = null) =>
			run("batal", "batalkan", withDoctype({ draft }, doctype), __("Transaksi tidak bisa dibatalkan.")),
		terbitkanUlang: (draft, doctype = null) =>
			run("terbit", "terbitkan_ulang", withDoctype({ draft }, doctype), __("Transaksi belum bisa diterbitkan.")),
		infoGanti: (draft, transfer, doctype = null) =>
			run(
				"info",
				"info_ganti",
				withDoctype({ draft, transfer }, doctype),
				__("Data transfer yang ditolak tidak bisa dimuat.")
			),
		gantiBaris: (draft, transfer, payments, transfers, doctype = null) =>
			run(
				"ganti",
				"ganti_baris",
				withDoctype(
					{
						draft,
						transfer,
						payments: JSON.stringify(payments || []),
						transfers: JSON.stringify(transfers || []),
					},
					doctype
				),
				__("Pembayaran pengganti tidak bisa disimpan.")
			),
		gantiCaraBayar: (draft, payments, doctype = null) =>
			run(
				"ganti",
				"ganti_cara_bayar",
				withDoctype({ draft, payments: JSON.stringify(payments) }, doctype),
				__("Cara bayar tidak bisa diganti.")
			),
	};
}
