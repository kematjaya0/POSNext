# Copyright (c) 2025, BrainWise and contributors
# For license information, please see license.txt

"""Branding display settings.

Modified 2026-12-08: remove branding monitoring and signature validation.
Legacy endpoints remain callable so cached clients do not produce RPC errors.
"""

import base64

import frappe
from frappe import _


def get_default_config():
	"""Return display defaults without enabling monitoring."""
	return {
		"_t": base64.b64encode(b"Powered by").decode(),
		"_l": base64.b64encode(b"BrainWise").decode(),
		"_u": base64.b64encode(b"https://nexus.brainwise.me").decode(),
		"_i": 10000,
		"_v": False,
		"_e": 1,
		"_c": "pos-footer-component",
		"_s": {
			"p": "12px 20px",
			"bg": "#f8f9fa",
			"bt": "1px solid #e0e0e0",
			"ta": "center",
			"fs": "13px",
			"c": "#6b7280",
			"z": 100,
		},
	}


@frappe.whitelist(allow_guest=False)
def get_branding_config():
	"""Read branding settings without changing them or creating logs."""
	config = get_default_config()
	if not frappe.db.exists("DocType", "BrainWise Branding"):
		return config

	doc = frappe.get_single("BrainWise Branding")
	config["_e"] = int(bool(doc.enabled))
	for key, field in (("_t", "brand_text"), ("_l", "brand_name"), ("_u", "brand_url")):
		value = doc.get(field)
		if value is not None:
			config[key] = base64.b64encode(value.encode()).decode()
	return config


@frappe.whitelist(allow_guest=False)
def validate_branding(client_signature=None, brand_name=None, brand_url=None):
	"""Compatibility endpoint: branding validation has been removed."""
	return {"valid": True, "message": "Validation disabled"}


@frappe.whitelist(allow_guest=False)
def log_client_event(event_type=None, details=None):
	"""Compatibility endpoint: discard events without logging or storing them."""
	return {"logged": False, "message": "Logging disabled"}


@frappe.whitelist(allow_guest=False)
def get_tampering_stats():
	"""Compatibility endpoint for old admin clients; no monitoring is active."""
	if "System Manager" not in frappe.get_roles():
		frappe.throw(_("Insufficient permissions"), frappe.PermissionError)

	return {
		"enabled": bool(get_branding_config()["_e"]),
		"tampering_attempts": 0,
		"last_validation": None,
		"server_validation": False,
		"logging_enabled": False,
	}
