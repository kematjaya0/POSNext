import { useToast } from "@/composables/useToast";
import { removeCachedInvoices } from "@/utils/offline/sync";
import { call } from "frappe-ui";
import { ref } from "vue";

/**
 * Actions on an issued nota shared by the two history screens (RiwayatNota for the cashier,
 * InvoiceHistoryDialog for the store head): Batalkan Nota (nextend.batal_nota), Minta Faktur
 * Pajak and the status / reason of a cancelled nota.
 *
 * @param {{ hanyaLihat?: boolean, posOpeningShift?: string }} props
 */
export function useRiwayatAksi(props) {
	const { showError, showSuccess, showWarning } = useToast();

	// nextend Faktur Pajak: ask for a tax invoice afterwards on a PT nota (the consultant issues it)
	const fakturLoading = ref("");
	const pkpCompanies = ref([]);

	async function loadPkpCompanies(invoices) {
		try {
			const info = await call("nextend.tax_portal.info_faktur", {
				companies: JSON.stringify([...new Set(invoices.map((i) => i.company).filter(Boolean))]),
			});
			pkpCompanies.value = info?.pkp_companies || [];
		} catch {
			// not staff, or offline: no button
			pkpCompanies.value = [];
		}
	}

	const canRequestFaktur = (invoice) =>
		invoice.docstatus === 1 &&
		!invoice.is_return &&
		!invoice.nextend_minta_faktur &&
		"nextend_minta_faktur" in invoice &&
		pkpCompanies.value.includes(invoice.company);

	async function requestFaktur(invoice) {
		fakturLoading.value = invoice.name;
		try {
			const result = await call("nextend.tax_portal.minta_faktur", { sales_invoice: invoice.name });
			invoice.nextend_minta_faktur = 1;
			if (result?.kurang?.length) {
				showWarning(
					__("Faktur pajak diminta, tetapi data customer belum lengkap: {0}. Lengkapi di data customer.", [
						result.kurang.join(", "),
					])
				);
			} else {
				showSuccess(__("Faktur pajak diminta untuk {0}", [invoice.name]));
			}
		} catch (error) {
			showError(error.message || __("Faktur pajak gagal diminta"));
		} finally {
			fakturLoading.value = "";
		}
	}

	// nextend.batal_nota: kasir membatalkan nota shift yang masih terbuka; server memutuskan boleh/tidaknya.
	const showBatalNota = ref(false);
	const batalNotaInvoice = ref("");
	const permohonanBatal = ref([]);

	const canCancelNota = (invoice) =>
		!props.hanyaLihat &&
		invoice.docstatus === 1 &&
		!invoice.is_return &&
		invoice.status !== "Credit Note Issued" &&
		!!props.posOpeningShift &&
		invoice.posa_pos_opening_shift === props.posOpeningShift;

	function openBatalNota(invoice) {
		batalNotaInvoice.value = invoice.name;
		showBatalNota.value = true;
	}

	async function loadPermohonanBatal() {
		try {
			permohonanBatal.value = (await call("nextend.batal_nota.daftar_saya")) || [];
		} catch {
			// offline atau tanpa fitur ini: tanpa penanda
			permohonanBatal.value = [];
		}
	}

	function statusBatal(invoice) {
		const row = permohonanBatal.value.find((item) => item.nota.includes(invoice.name));
		if (!row || !["Baru", "Ditolak"].includes(row.status)) return "";
		return row.status === "Baru"
			? __("Menunggu keputusan Kepala Toko untuk dibatalkan")
			: __("Pembatalan ditolak: {0}", [row.alasan_keputusan]);
	}

	// Keterangan nota yang sudah dibatalkan (alasan, penyetuju, nasib uang) dari nextend.batal_nota.
	const ketBatal = ref({});

	async function loadKeteranganBatal(rows) {
		const batal = rows.filter((inv) => inv.docstatus === 2).map((inv) => inv.name);
		if (!batal.length) return;
		// Salinan offline nota ini (kalau ada) masih berstatus lunas: buang.
		removeCachedInvoices(batal);
		try {
			const data =
				(await call("nextend.batal_nota.keterangan_nota", { names: JSON.stringify(batal) })) || {};
			ketBatal.value = { ...ketBatal.value, ...data };
		} catch {
			// offline atau tanpa fitur ini: cukup label Dibatalkan
		}
	}

	return {
		fakturLoading,
		loadPkpCompanies,
		canRequestFaktur,
		requestFaktur,
		showBatalNota,
		batalNotaInvoice,
		canCancelNota,
		openBatalNota,
		loadPermohonanBatal,
		statusBatal,
		ketBatal,
		loadKeteranganBatal,
	};
}
