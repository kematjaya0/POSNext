"""App-provided invoice print policies, resolved against the saved document."""

import frappe
from frappe import _


@frappe.whitelist()
def get_print_policy(doctype: str, name: str):
	if doctype not in ("Sales Invoice", "Sales Order"):
		frappe.throw(_("Unsupported document type"), frappe.PermissionError)
	doc = frappe.get_doc(doctype, name)
	doc.check_permission("print")
	policy = {}
	for method in frappe.get_hooks("pos_next_invoice_print_policy"):
		policy.update(frappe.get_attr(method)(doc) or {})
	return policy
