# Copyright (c) 2026, BrainWise and contributors
# For license information, please see license.txt

"""Integration tests for get_item_warehouse_stock - the endpoint behind the
Warehouse + stock picker in ItemSelectionDialog / EditItemDialog.

Deliberately self-contained (no import from pos_next.test_promotions):
that module imports erpnext.stock.doctype.stock_entry.test_stock_entry,
whose module-level `erpnext.tests.utils.BootStrapTestData()` inserts master
data (e.g. Price List "Standard Buying") without ignore_if_duplicate - it
crashes with a DuplicateEntryError the moment it's imported on a site that
already has real data (e.g. erp.programmer-newbie.web.id). Not caused by
this change; just don't import anything that drags that chain in.

Builds against whatever Company/Warehouse the running site has configured,
no assumption of a specific test fixture site. All data this file creates is
prefixed `_PNXT_TEST_WHSTOCK_` so it never collides with real records.
"""

import frappe
from frappe.tests.utils import FrappeTestCase
from frappe.utils import flt
from frappe.utils.nestedset import get_root_of

from pos_next.api.items import get_item_warehouse_stock, get_session_stock
from pos_next.data_test import satuan_uji

ITEM = "_PNXT_TEST_WHSTOCK_ITEM"
UOM_BOX = "_PNXT_TEST_WHSTOCK_BOX"
NATIVE_WAREHOUSE = "_PNXT_TEST_WHSTOCK_WH1"
BRANCH_WAREHOUSE = "_PNXT_TEST_WHSTOCK_WH2"
OUTSIDE_WAREHOUSE = "_PNXT_TEST_WHSTOCK_WH3"
TEST_USER = "_pnxt_test_whstock_user@example.com"
WAREHOUSE_GROUP = "_PNXT_TEST_WHSTOCK_GROUP"


def _resolve_company():
	default = frappe.defaults.get_global_default("company")
	if default:
		return default
	return frappe.db.get_value("Company", {"name": ["!=", ""]}, "name")


def _ensure_warehouse(warehouse_name, company):
	"""Dedicated test warehouses - the session scope tests set their
	Warehouse Group, which must never touch a real warehouse."""
	name = frappe.db.get_value("Warehouse", {"warehouse_name": warehouse_name, "company": company})
	if name:
		return name
	return (
		frappe.get_doc({"doctype": "Warehouse", "warehouse_name": warehouse_name, "company": company})
		.insert(ignore_permissions=True)
		.name
	)


def _ensure_pos_profile(company, warehouse):
	profile_name = f"_PNXT_TEST_WHSTOCK_SESSION_PROFILE_{company}"
	if frappe.db.exists("POS Profile", profile_name):
		return profile_name

	price_list = frappe.db.get_value("Price List", {"selling": 1, "enabled": 1}, "name")
	write_off_account = frappe.get_cached_value(
		"Company", company, "write_off_account"
	) or frappe.db.get_value("Account", {"company": company, "is_group": 0}, "name")
	cost_center = frappe.db.get_value(
		"Cost Center", {"company": company, "is_group": 0, "disabled": 0}, "name"
	)

	profile = frappe.get_doc(
		{
			"doctype": "POS Profile",
			"name": profile_name,
			"company": company,
			"warehouse": warehouse,
			"selling_price_list": price_list,
			"currency": frappe.get_cached_value("Company", company, "default_currency"),
			"write_off_account": write_off_account,
			"write_off_cost_center": cost_center,
			"disabled": 0,
		}
	)
	profile.flags.ignore_validate = True
	profile.insert(ignore_permissions=True, ignore_mandatory=True)
	return profile.name


class TestGetItemWarehouseStock(FrappeTestCase):
	@classmethod
	def setUpClass(cls):
		super().setUpClass()
		cls.company = _resolve_company()
		cls.native_warehouse = _ensure_warehouse(NATIVE_WAREHOUSE, cls.company)
		cls.branch_warehouse = _ensure_warehouse(BRANCH_WAREHOUSE, cls.company)
		cls.outside_warehouse = _ensure_warehouse(OUTSIDE_WAREHOUSE, cls.company)
		cls.pos_profile = _ensure_pos_profile(cls.company, cls.native_warehouse)

		if not frappe.db.exists("UOM", UOM_BOX):
			frappe.get_doc({"doctype": "UOM", "uom_name": UOM_BOX}).insert(ignore_permissions=True)

		if not frappe.db.exists("Item", ITEM):
			frappe.get_doc(
				{
					"doctype": "Item",
					"item_code": ITEM,
					"item_name": ITEM,
					"item_group": frappe.db.get_value("Item Group", {}, "name") or "All Item Groups",
					"stock_uom": satuan_uji(),
					"is_stock_item": 1,
					"uoms": [{"uom": UOM_BOX, "conversion_factor": 10}],
				}
			).insert(ignore_permissions=True)

		cls._receive_stock(cls.native_warehouse, 100)
		cls._receive_stock(cls.branch_warehouse, 40)
		cls._receive_stock(cls.outside_warehouse, 20)

		if not frappe.db.exists("User", TEST_USER):
			frappe.get_doc(
				{
					"doctype": "User",
					"email": TEST_USER,
					"first_name": "PNXT Test WHStock",
					"send_welcome_email": 0,
				}
			).insert(ignore_permissions=True)

	@classmethod
	def _receive_stock(cls, warehouse, qty):
		existing = flt(frappe.db.get_value("Bin", {"item_code": ITEM, "warehouse": warehouse}, "actual_qty"))
		if existing >= qty:
			return
		doc = frappe.get_doc(
			{
				"doctype": "Stock Entry",
				"stock_entry_type": "Material Receipt",
				"company": cls.company,
				"items": [
					{
						"item_code": ITEM,
						"qty": qty - existing,
						"basic_rate": 10,
						"t_warehouse": warehouse,
					}
				],
			}
		)
		doc.insert(ignore_permissions=True)
		doc.submit()

	def tearDown(self):
		frappe.set_user("Administrator")
		# Warehouse Group has no meaningful autoname (random hash) - the label
		# is just a display field, so look it up by label rather than assume
		# it doubles as the name.
		for warehouse in (self.native_warehouse, self.branch_warehouse, self.outside_warehouse):
			frappe.db.set_value("Warehouse", warehouse, "warehouse_group", None)
		frappe.db.delete("User Warehouse Group", {"parent": TEST_USER})
		for label in (WAREHOUSE_GROUP, WAREHOUSE_GROUP + " Outside"):
			group_name = frappe.db.get_value("Warehouse Group", {"label": label}, "name")
			if group_name:
				frappe.delete_doc("Warehouse Group", group_name, force=True, ignore_permissions=True)

	def _join_branch(self):
		"""Native + branch warehouse in one Warehouse Group the test user is in,
		then act as that user; the outside WG explicitly shares its Territory."""
		territory = get_root_of("Territory")
		outside = frappe.get_doc(
			{
				"doctype": "Warehouse Group",
				"label": WAREHOUSE_GROUP + " Outside",
				"territory": territory,
			}
		).insert(ignore_permissions=True)
		frappe.db.set_value("Warehouse", self.outside_warehouse, "warehouse_group", outside.name)
		group = frappe.get_doc(
			{"doctype": "Warehouse Group", "label": WAREHOUSE_GROUP, "territory": territory}
		).insert(ignore_permissions=True)
		for warehouse in (self.native_warehouse, self.branch_warehouse):
			frappe.db.set_value("Warehouse", warehouse, "warehouse_group", group.name)

		user_doc = frappe.get_doc("User", TEST_USER)
		user_doc.append("warehouse_groups", {"warehouse_group": group.name})
		user_doc.save(ignore_permissions=True)
		frappe.set_user(TEST_USER)

	def test_empty_inputs_return_empty_list(self):
		self.assertEqual(get_item_warehouse_stock("", satuan_uji(), self.pos_profile), [])
		self.assertEqual(get_item_warehouse_stock(ITEM, satuan_uji(), ""), [])

	def test_without_group_session_is_native_only(self):
		result = get_item_warehouse_stock(ITEM, satuan_uji(), self.pos_profile)

		self.assertEqual([row["warehouse"] for row in result], [self.native_warehouse])
		self.assertEqual(result[0]["tier"], "native")
		self.assertEqual(result[0]["stock_qty"], 100)

	def test_stock_converted_to_requested_uom(self):
		result = get_item_warehouse_stock(ITEM, UOM_BOX, self.pos_profile)

		# 100 Nos / 10 (conversion_factor) = 10 Box
		self.assertEqual(result[0]["stock_qty"], 10)

	def test_whole_uom_flag_follows_the_requested_uom(self):
		for whole in (1, 0):
			frappe.db.set_value("UOM", UOM_BOX, "must_be_whole_number", whole)
			result = get_item_warehouse_stock(ITEM, UOM_BOX, self.pos_profile)
			self.assertEqual(result[0]["whole_uom"], whole)

	def test_session_tiers_order(self):
		self._join_branch()
		result = get_item_warehouse_stock(ITEM, satuan_uji(), self.pos_profile)
		tiers = {row["warehouse"]: row["tier"] for row in result}

		self.assertEqual(result[0]["warehouse"], self.native_warehouse)
		self.assertEqual(tiers[self.native_warehouse], "native")
		self.assertEqual(tiers[self.branch_warehouse], "branch")
		self.assertEqual(tiers[self.outside_warehouse], "outside")
		self.assertEqual(result[-1]["tier"], "outside")

	def test_session_stock_totals_branch_and_outside(self):
		self._join_branch()
		profile = frappe.get_cached_doc("POS Profile", self.pos_profile)
		entry = get_session_stock([ITEM], profile)[ITEM]
		abbr = frappe.get_cached_value("Company", self.company, "abbr")

		self.assertEqual(entry["actual_qty"], 140)
		self.assertEqual(entry["stock_by_warehouse"], {self.native_warehouse: 100, self.branch_warehouse: 40})
		self.assertEqual(entry["stock_by_company"], {abbr: 140})
		# The company's other warehouses on the site may hold this test item too
		self.assertGreaterEqual(entry["outside_qty"], 20)

	def test_session_stock_without_group_is_native_only(self):
		profile = frappe.get_cached_doc("POS Profile", self.pos_profile)
		entry = get_session_stock([ITEM], profile)[ITEM]

		self.assertEqual(entry["actual_qty"], 100)
		self.assertEqual(entry["outside_qty"], 0)
