import { useDialog, useDialogState } from "@/composables/useDialogState";
import { runTabTransition } from "@/composables/useTabTransition";
import { defineStore } from "pinia";
import { computed, ref } from "vue";

const LEFT_PANEL_MIN = 320;
const RIGHT_PANEL_MIN = 360;

export const usePOSUIStore = defineStore("posUI", () => {
	// Loading state
	const isLoading = ref(true);

	// Dialog states using the dialog composable
	const { isOpen: showPaymentDialog } = useDialog("payment");
	const { isOpen: showCustomerDialog } = useDialog("customer");
	const { isOpen: showSuccessDialog } = useDialog("success");
	const { isOpen: showOpenShiftDialog } = useDialog("openShift");
	const { isOpen: showCloseShiftDialog } = useDialog("closeShift");
	const { isOpen: showDraftDialog } = useDialog("draft");
	const { isOpen: showReturnDialog } = useDialog("return");
	const { isOpen: showCouponDialog } = useDialog("coupon");
	const { isOpen: showOffersDialog } = useDialog("offers");
	const { isOpen: showBatchSerialDialog } = useDialog("batchSerial");
	const { isOpen: showHistoryDialog } = useDialog("history");
	const { isOpen: showOfflineInvoicesDialog } = useDialog("offlineInvoices");
	const { isOpen: showCreateCustomerDialog } = useDialog("createCustomer");
	const { isOpen: showClearCartDialog } = useDialog("clearCart");
	const { isOpen: showLogoutDialog } = useDialog("logout");
	const { isOpen: showItemSelectionDialog } = useDialog("itemSelection");
	const { isOpen: showErrorDialog } = useDialog("invoiceError");

	// Global dialog state
	const { isAnyDialogOpen } = useDialogState();

	// Error dialog state
	const errorDialogTitle = ref("");
	const errorDialogMessage = ref("");
	const errorDetails = ref("");
	const errorType = ref("error"); // 'error', 'warning', 'validation'
	const errorRetryAction = ref(null);
	const errorRetryActionData = ref(null);

	// Success dialog state
	const lastInvoiceName = ref("");
	// Every invoice of the last sale - several when it was split per company
	const lastInvoiceNames = ref([]);
	const lastInvoiceTotal = ref(0);
	const lastPaidAmount = ref(0);
	/** "Sales Order" when the last checkout made orders instead of invoices */
	const lastDoctype = ref("Sales Invoice");
	/** nextend group code that ties the orders of one basket together */
	const lastKodeGrup = ref("");
	/** Sales Order result numbers: change to the customer, cash moved between companies */
	const lastKembalian = ref(0);
	const lastPindahTunai = ref([]);
	/** Full receipt payload for invoices not yet on the server (offline queue) */
	const lastOfflinePrintDoc = ref(null);

	// Customer dialog state
	const initialCustomerName = ref("");

	// Mobile responsiveness
	const mobileActiveTab = ref("items"); // 'items' or 'cart'
	const windowWidth = ref(typeof window !== "undefined" ? window.innerWidth : 1024);

	// Layout state
	const leftPanelWidth = ref(800);
	const isResizing = ref(false);

	// Computed
	const isDesktop = computed(() => windowWidth.value >= 1024);
	// Phone layout for SPG / Kepala Toko: a narrow window, or a touch device whose primary pointer
	// is coarse (phone and tablet, any orientation). A laptop or PC with a mouse keeps the desktop
	// layout even with a touchscreen, because its primary pointer is fine.
	const isCoarsePointer = ref(false);
	if (typeof window !== "undefined" && typeof window.matchMedia === "function") {
		const coarse = window.matchMedia("(pointer: coarse)");
		isCoarsePointer.value = coarse.matches;
		const onChange = (e) => {
			isCoarsePointer.value = e.matches;
		};
		if (coarse.addEventListener) coarse.addEventListener("change", onChange);
		else if (coarse.addListener) coarse.addListener(onChange);
	}
	const isMobileUi = computed(() => windowWidth.value < 768 || isCoarsePointer.value);

	// Actions
	function setLoading(loading) {
		isLoading.value = loading;
	}

	function setWindowWidth(width) {
		windowWidth.value = width;
	}

	function setMobileTab(tab) {
		if (tab === mobileActiveTab.value) return;
		// Phone layout: Jual <-> Keranjang slides; elsewhere this is a plain assignment
		runTabTransition(() => {
			mobileActiveTab.value = tab;
		}, tab === "cart" ? "forward" : "back");
	}

	function showError(title, message, details = "", retryAction = null, retryData = null) {
		errorDialogTitle.value = title;
		errorDialogMessage.value = message;
		errorDetails.value = details;
		errorRetryAction.value = retryAction;
		errorRetryActionData.value = retryData;
		showErrorDialog.value = true;
	}

	function clearError() {
		errorDialogTitle.value = "";
		errorDialogMessage.value = "";
		errorDetails.value = "";
		errorRetryAction.value = null;
		errorRetryActionData.value = null;
		showErrorDialog.value = false;
	}

	function showSuccess(invoiceName, total, paidAmount = null, { doctype, kodeGrup, kembalian, pindahTunai } = {}) {
		lastKembalian.value = Number(kembalian) || 0;
		lastPindahTunai.value = Array.isArray(pindahTunai) ? pindahTunai : [];
		lastDoctype.value = doctype || "Sales Invoice";
		lastKodeGrup.value = kodeGrup || "";
		lastInvoiceNames.value = Array.isArray(invoiceName) ? invoiceName : [invoiceName];
		lastInvoiceName.value = lastInvoiceNames.value[0] || "";
		lastInvoiceTotal.value = total;
		lastPaidAmount.value = paidAmount !== null ? paidAmount : total;
		showSuccessDialog.value = true;
	}

	function setLastOfflinePrintDoc(doc) {
		lastOfflinePrintDoc.value = doc;
	}

	function clearLastOfflinePrintDoc() {
		lastOfflinePrintDoc.value = null;
	}

	function setInitialCustomerName(name) {
		initialCustomerName.value = name;
	}

	// Layout actions
	function clampLeftPanelWidth(width, containerWidth) {
		const safeContainerWidth =
			Number.isFinite(containerWidth) && containerWidth > 0
				? containerWidth
				: LEFT_PANEL_MIN + RIGHT_PANEL_MIN;
		const maxWidth = Math.max(LEFT_PANEL_MIN, safeContainerWidth - RIGHT_PANEL_MIN);
		const clampedWidth = Math.min(Math.max(width, LEFT_PANEL_MIN), maxWidth);
		return Number.isFinite(clampedWidth) ? clampedWidth : LEFT_PANEL_MIN;
	}

	function setLeftPanelWidth(width, containerWidth = null) {
		if (containerWidth !== null) {
			const clamped = clampLeftPanelWidth(width, containerWidth);
			leftPanelWidth.value = clamped;
		} else {
			leftPanelWidth.value = width;
		}
	}

	function setResizing(resizing) {
		isResizing.value = resizing;
	}

	function updateLayoutBounds(containerWidth) {
		if (containerWidth) {
			leftPanelWidth.value = clampLeftPanelWidth(leftPanelWidth.value, containerWidth);
		}
	}

	function resetAllDialogs() {
		// Close all dialogs on logout to prevent stale state
		showPaymentDialog.value = false;
		showCustomerDialog.value = false;
		showSuccessDialog.value = false;
		showOpenShiftDialog.value = false;
		showCloseShiftDialog.value = false;
		showDraftDialog.value = false;
		showReturnDialog.value = false;
		showCouponDialog.value = false;
		showOffersDialog.value = false;
		showBatchSerialDialog.value = false;
		showHistoryDialog.value = false;
		showOfflineInvoicesDialog.value = false;
		showCreateCustomerDialog.value = false;
		showClearCartDialog.value = false;
		showLogoutDialog.value = false;
		showItemSelectionDialog.value = false;
		showErrorDialog.value = false;
		clearError();
		lastOfflinePrintDoc.value = null;
	}

	return {
		// State
		isLoading,
		showPaymentDialog,
		showCustomerDialog,
		showSuccessDialog,
		showOpenShiftDialog,
		showCloseShiftDialog,
		showDraftDialog,
		showReturnDialog,
		showCouponDialog,
		showOffersDialog,
		showBatchSerialDialog,
		showHistoryDialog,
		showOfflineInvoicesDialog,
		showCreateCustomerDialog,
		showClearCartDialog,
		showLogoutDialog,
		showItemSelectionDialog,
		showErrorDialog,
		isAnyDialogOpen,
		errorDialogTitle,
		errorDialogMessage,
		errorDetails,
		errorType,
		errorRetryAction,
		errorRetryActionData,
		lastInvoiceName,
		lastInvoiceNames,
		lastInvoiceTotal,
		lastPaidAmount,
		lastDoctype,
		lastKodeGrup,
		lastKembalian,
		lastPindahTunai,
		lastOfflinePrintDoc,
		initialCustomerName,
		mobileActiveTab,
		windowWidth,
		leftPanelWidth,
		isResizing,

		// Computed
		isDesktop,
		isMobileUi,

		// Actions
		setLoading,
		setWindowWidth,
		setMobileTab,
		showError,
		clearError,
		showSuccess,
		setLastOfflinePrintDoc,
		clearLastOfflinePrintDoc,
		setInitialCustomerName,
		setLeftPanelWidth,
		setResizing,
		updateLayoutBounds,
		clampLeftPanelWidth,
		resetAllDialogs,
	};
});
