/**
 * Common Error Handler for API Exceptions
 * Provides consistent error parsing and user-friendly messages
 *
 * Usage:
 *
 * import { parseError } from '@/utils/errorHandler'
 *
 * try {
 *   await api.submitInvoice()
 * } catch (error) {
 *   const errorContext = parseError(error)
 *   // errorContext = { title, message, type, technicalDetails, retryable }
 *
 *   // Set dialog state
 *   errorTitle.value = errorContext.title
 *   errorMessage.value = errorContext.message
 *   showErrorDialog.value = true
 * }
 */

/**
 * Clean HTML and extra whitespace from error messages
 */
export function cleanErrorMessage(rawMessage) {
	if (!rawMessage) return "";

	if (Array.isArray(rawMessage)) {
		return cleanErrorMessage(rawMessage[0]);
	}

	if (typeof rawMessage === "object" && rawMessage !== null) {
		return cleanErrorMessage(rawMessage.message || rawMessage.title || rawMessage.value);
	}

	let text = typeof rawMessage === "string" ? rawMessage : String(rawMessage);

	// Remove HTML tags
	if (typeof window !== "undefined" && typeof document !== "undefined") {
		const container = document.createElement("div");
		container.innerHTML = text;
		text = container.textContent || container.innerText || "";
	} else {
		text = text.replace(/<[^>]*>/g, " ");
	}

	return text.replace(/\s+/g, " ").trim();
}

/**
 * The server's own sentence for a failed call (what the user can pass on), or "" when the
 * error carries none. Without it error.message is only "ExcType for url", which says
 * nothing to a cashier.
 */
export function serverMessage(error) {
	if (!error) return "";
	if (Array.isArray(error.messages) && error.messages.length > 0) {
		return cleanErrorMessage(error.messages[0]);
	}
	if (error._server_messages) {
		try {
			const first = JSON.parse(JSON.parse(error._server_messages)[0]);
			return cleanErrorMessage(first.message || first.title);
		} catch {
			return "";
		}
	}
	return "";
}

// Text a cashier must never read: exception names, tracebacks, addresses, field names
const TECHNICAL =
	/Traceback|[A-Za-z]+(Error|Exception)\b|frappe\.|https?:\/\/|\/api\/|Internal Server Error|Failed to fetch|\b(posa|nextend|custom)_\w+/;

const STOCK_SENTENCE =
	/(\d+\.?\d*)\s+units?\s+of\s+(?:Item\s+)?(.+?)\s+needed\s+in\s+(?:Warehouse\s+)?(.+?)(?:\s+to complete|\.?$)/i;

/** The title and sentence our server wrote, as far as the error carries them. */
function serverText(error) {
	if (error._server_messages) {
		try {
			const first = JSON.parse(JSON.parse(error._server_messages)[0]);
			return {
				title: cleanErrorMessage(first.title),
				message: cleanErrorMessage(first.message || first.title),
			};
		} catch {
			// fall through to the other fields
		}
	}
	return {
		title: cleanErrorMessage(error.title),
		message: cleanErrorMessage(error.messages?.[0] || error.message),
	};
}

/**
 * Parse error and return structured error information
 * @param {Error} error - The error object from API call
 * @param {{title?: string}} [options] - title saying what failed, used when the server gave none
 * @returns {Object} - Structured error information
 */
export function parseError(error, { title = "" } = {}) {
	const status = error?.httpStatus || error?.status || error?.response?.status;
	const excType = error?.exc_type || "";
	const server = serverText(error || {});

	// Only for the separate details area
	const details = [];
	if (excType) details.push(__("Type: {0}", [excType]));
	if (status) details.push(__("Status: {0}", [status]));
	if (error?.exception) details.push(__("Exception: {0}", [error.exception]));

	const context = {
		title: title || __("Belum berhasil"),
		message: __(
			"Terjadi kesalahan. Coba sekali lagi. Bila tetap gagal, catat isi Detail teknis lalu hubungi admin."
		),
		type: "error",
		retryable: false,
		technicalDetails: details.length ? details.join(" | ") : null,
	};

	const stock =
		excType === "NegativeStockError" ||
		/needed in|insufficient stock|negative stock/i.test(server.message);
	const offline =
		!status && !excType && /failed to fetch|network|timeout|connection/i.test(server.message);

	if (stock) {
		const match = server.message.match(STOCK_SENTENCE);
		const what = match
			? __('Stok "{0}" di gudang "{2}" tidak cukup: perlu {1}.', [
					match[2],
					Number.parseFloat(match[1]),
					match[3],
				])
			: __("Stok di gudang tidak cukup.");
		context.type = "warning";
		context.title = __("Stok tidak cukup");
		context.message = `${what} ${__(
			"Jika stok memang kurang, kurangi jumlahnya atau minta Kepala Toko membuat Sales Order."
		)}`;
		context.retryable = true;
		return context;
	}
	if (offline) {
		context.type = "warning";
		context.message = __("Tidak tersambung ke server. Periksa internet, lalu coba lagi.");
		context.retryable = true;
		return context;
	}

	if (excType === "PermissionError" || status === 403) {
		context.message = __("Anda tidak punya izin untuk langkah ini. Minta bantuan Kepala Toko atau admin.");
	} else if (status === 404) {
		context.type = "warning";
		context.message = __("Data tidak ditemukan. Muat ulang halaman, lalu coba lagi.");
	} else if (status >= 500) {
		context.message = __(
			"Server sedang bermasalah. Tunggu sebentar lalu coba lagi. Bila tetap gagal, hubungi admin."
		);
		context.retryable = true;
	} else if (excType === "ValidationError" || status === 417) {
		context.type = "validation";
		context.retryable = true;
	}

	if (server.message && !TECHNICAL.test(server.message)) {
		context.message = server.message;
		if (server.title && !TECHNICAL.test(server.title) && !/^(Message|Error)$/i.test(server.title)) {
			context.title = server.title;
		}
	}
	return context;
}

/**
 * Format error for clipboard (for reporting)
 * @param {Object} errorContext - Parsed error context
 * @param {Object} additionalInfo - Additional context (user, profile, etc)
 * @returns {string} - Formatted error report
 */
export function formatErrorReport(errorContext, additionalInfo = {}) {
	const lines = [
		__("Error Report - POS Next"),
		"=".repeat(40),
		__("Title: {0}", [errorContext.title]),
		__("Type: {0}", [errorContext.type]),
		__("Message: {0}", [errorContext.message]),
		"",
	];

	if (errorContext.technicalDetails) {
		lines.push(__("Technical: {0}", [errorContext.technicalDetails]));
		lines.push("");
	}

	if (additionalInfo.timestamp) {
		lines.push(__("Timestamp: {0}", [additionalInfo.timestamp]));
	}
	if (additionalInfo.user) {
		lines.push(__("User: {0}", [additionalInfo.user]));
	}
	if (additionalInfo.posProfile) {
		lines.push(__("POS Profile: {0}", [additionalInfo.posProfile]));
	}

	return lines.join("\n");
}

/**
 * Get toast icon class based on error type
 * @param {string} errorType - error, warning, or validation
 * @returns {string} - Tailwind CSS class
 */
export function getErrorIconClass(errorType) {
	switch (errorType) {
		case "error":
			return "text-red-600";
		case "warning":
			return "text-orange-600";
		case "validation":
			return "text-yellow-600";
		default:
			return "text-red-600";
	}
}

/**
 * Handle API error with toast notification
 * @param {Error} error - The error object
 * @param {Function} toastFn - Toast creation function
 * @param {Object} options - Additional options
 */
export function handleApiError(error, toastFn, options = {}) {
	const errorContext = parseError(error);

	const toastOptions = {
		title: errorContext.title,
		text: errorContext.message,
		icon: "alert-circle",
		iconClasses: getErrorIconClass(errorContext.type),
		timeout: options.timeout || 6000,
	};

	if (toastFn) {
		toastFn(toastOptions);
	}

	return errorContext;
}
