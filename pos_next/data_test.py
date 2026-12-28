# Copyright (c) 2026, BrainWise and contributors
# For license information, please see license.txt

"""Master data the tests bring themselves, so they do not depend on what the
site's database happens to hold (a unit such as Nos may be disabled there)."""

import frappe

SATUAN = "_T Satuan"


def satuan_uji() -> str:
	"""Name of the tests' own whole-number unit, created and enabled."""
	if not frappe.db.exists("UOM", SATUAN):
		frappe.get_doc(
			{"doctype": "UOM", "uom_name": SATUAN, "enabled": 1, "must_be_whole_number": 1}
		).insert(ignore_permissions=True)
	return SATUAN
