// Copyright (c) 2025, BrainWise and contributors
// For license information, please see license.txt
// Modified 2026-12-08: remove master key controls and monitoring UI.

frappe.ui.form.on("BrainWise Branding", {
	refresh(frm) {
		frm.dashboard.add_indicator(
			frm.doc.enabled ? __("Branding Active") : __("Branding Disabled"),
			frm.doc.enabled ? "green" : "grey",
		);
	},
});
