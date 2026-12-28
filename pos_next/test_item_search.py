# Copyright (c) 2026, BrainWise and contributors
# For license information, please see license.txt

"""Item search of get_items: rules (item_search_cases.json, shared with the
device), stock and price.

Rows are written with db_insert under the ``ZZQ-`` prefix and rolled back,
nothing is committed. Only items of the test group are visible to the queries,
so the site's real items do not get in the way.

`bench run-tests` fails at discovery on a site with real data; run with:

	bench --site <site> execute pos_next.test_item_search.run
"""

import json
import os
import unittest
from unittest.mock import patch

import frappe
from frappe.utils import nowdate

from pos_next.api import items as api
from pos_next.data_test import SATUAN, satuan_uji
from pos_next.services.item_search import parse_query

CASES_FILE = os.path.join(os.path.dirname(__file__), "services", "item_search_cases.json")
with open(CASES_FILE) as handle:
	DATA = json.load(handle)

GROUP = DATA["groups"][0]
PRICE_LIST = "ZZQ-PRICE"


def _insert(doctype, **values):
	doc = frappe.get_doc({"doctype": doctype, **values})
	doc.db_insert()
	return doc


def _insert_item(row):
	_insert(
		"Item",
		name=row["item_code"],
		item_code=row["item_code"],
		item_name=row["item_name"],
		item_group=row.get("item_group") or GROUP,
		brand=row.get("brand") or None,
		description=row.get("description"),
		stock_uom=satuan_uji(),
		is_stock_item=1,
		is_sales_item=1,
		disabled=row.get("disabled", 0),
		has_variants=row.get("has_variants", 0),
		variant_of=row.get("variant_of") or None,
	)
	for idx, barcode in enumerate(row.get("barcodes") or [], 1):
		_insert(
			"Item Barcode",
			name=f"{row['item_code']}-B{idx}",
			parent=row["item_code"],
			parenttype="Item",
			parentfield="barcodes",
			idx=idx,
			barcode=barcode,
		)
	for idx, (attribute, value) in enumerate((row.get("attributes") or {}).items(), 1):
		_insert(
			"Item Variant Attribute",
			name=f"{row['item_code']}-A{idx}",
			parent=row["item_code"],
			parenttype="Item",
			parentfield="attributes",
			idx=idx,
			attribute=attribute,
			attribute_value=value,
			variant_of=row.get("variant_of"),
		)


class ItemSearchCase(unittest.TestCase):
	def setUp(self):
		frappe.db.rollback()
		self.addCleanup(frappe.db.rollback)

		name = frappe.db.get_value("POS Profile", {"disabled": 0}, "name")
		if not name:
			self.skipTest("No POS Profile on this site")
		# An in-memory copy: the tests change it without saving
		self.profile = frappe.get_doc("POS Profile", name)
		self.profile.hide_unavailable_items = 0

		warehouses = frappe.get_all(
			"Warehouse", filters={"is_group": 0, "disabled": 0}, fields=["name", "company"]
		)
		by_company = {w.company: w.name for w in warehouses}
		if len(by_company) < 2:
			self.skipTest("Needs warehouses of two companies")
		self.pt, self.cv = list(by_company.values())[:2]
		self.outside = next(w.name for w in warehouses if w.name not in (self.pt, self.cv))
		self.profile.warehouse = self.pt

		get_cached_doc = frappe.get_cached_doc

		def cached_doc(doctype, *args, **kwargs):
			if doctype == "POS Profile":
				return self.profile
			return get_cached_doc(doctype, *args, **kwargs)

		scope = {"native": self.pt, "branch": [self.pt, self.cv], "outside": [self.outside]}
		for patcher in (
			patch.object(frappe, "get_cached_doc", cached_doc),
			patch.object(api, "_get_pos_profile_allowed_item_groups", return_value=DATA["groups"]),
			patch.object(api, "_get_allowed_profile_brands", return_value=[]),
			patch.object(api, "get_session_scope", side_effect=lambda doc: dict(scope)),
			patch.object(api, "get_selling_price_list", return_value=PRICE_LIST),
			# A failing query must not leave Error Log rows on the site
			patch.object(frappe, "log_error"),
		):
			patcher.start()
			self.addCleanup(patcher.stop)

		for row in DATA["items"]:
			_insert_item(row)

	def rows(self, query, variants=1, limit=100):
		return api.get_items(
			self.profile.name, search_term=query, limit=limit, show_variants_as_items=variants
		)

	def codes(self, query, **kwargs):
		return [row["item_code"] for row in self.rows(query, **kwargs)]


class TestSearchRules(ItemSearchCase):
	def test_shared_cases(self):
		for case in DATA["cases"]:
			variants = 0 if case.get("mode") == "templates" else 1
			with self.subTest(query=case["query"], variants=variants):
				self.assertEqual(
					self.codes(case["query"], variants=variants, limit=case.get("limit", 100)),
					case["expected"],
				)

	def test_parse_query(self):
		self.assertEqual(parse_query("Pentalite  5KG")["sizes"], [("5", "kg")])
		self.assertEqual(parse_query("1/2 ltr")["sizes"], [("1/2", "l")])
		self.assertEqual(parse_query("2,5")["words"], ["2.5"])

	def test_empty_text_lists_everything_sellable(self):
		codes = self.codes("")
		self.assertEqual(len(codes), len(set(codes)))
		self.assertIn("ZZQ-TPL-PUT5", codes)
		self.assertNotIn("ZZQ-TPL", codes)
		self.assertNotIn("ZZQ-TPL-OFF", codes)

	def test_variant_is_returned_once_with_all_attributes_and_barcodes(self):
		rows = self.rows("merah 5 kg vinilex")
		self.assertEqual([row["item_code"] for row in rows], ["ZZQ-TPL-MER5"])
		self.assertEqual(rows[0]["attributes"], {"ZZQ Warna": "MERAH", "ZZQ Ukuran": "5 KG"})
		self.assertEqual(sorted(rows[0]["barcode"].split(",")), ["ZZQ899002", "ZZQ899003"])

	def test_sql_parameters_are_bound(self):
		for query in ("' OR 1=1 --", "a'; drop table tabItem; --", "%%s", "{0}"):
			self.assertEqual(self.codes(query), [])


class TestSearchStockAndPrice(ItemSearchCase):
	def stock(self, item_code, warehouse, qty):
		_insert(
			"Bin",
			name=f"ZZQ-{item_code}-{warehouse}"[:140],
			item_code=item_code,
			warehouse=warehouse,
			actual_qty=qty,
			stock_uom=satuan_uji(),
		)

	def price(self, item_code, rate, uom=SATUAN):
		_insert(
			"Item Price",
			name=f"ZZQ-{item_code}-{uom}",
			item_code=item_code,
			price_list=PRICE_LIST,
			price_list_rate=rate,
			uom=uom,
			selling=1,
			valid_from=nowdate(),
		)

	def test_empty_variant_is_still_listed(self):
		self.stock("ZZQ-TPL-PUT5", self.pt, 3)
		stock = {row["item_code"]: row["actual_qty"] for row in self.rows("vinilex putih")}
		self.assertEqual(stock, {"ZZQ-TPL-PUT5": 3, "ZZQ-TPL-PUT25": 0})

	def test_hide_unavailable_removes_only_the_empty_variant(self):
		self.profile.hide_unavailable_items = 1
		self.stock("ZZQ-TPL-PUT5", self.pt, 3)
		self.stock("ZZQ-TPL-PUT25", self.pt, 0)
		self.assertEqual(self.codes("vinilex putih"), ["ZZQ-TPL-PUT5"])

	def test_stock_split_over_pt_and_cv(self):
		self.stock("ZZQ-TPL-PUT5", self.pt, 3)
		self.stock("ZZQ-TPL-PUT5", self.cv, 5)
		row = self.rows("zzq-tpl-put5")[0]
		self.assertEqual(row["actual_qty"], 8)
		self.assertEqual(row["stock_by_warehouse"], {self.pt: 3, self.cv: 5})

	def test_stock_only_in_an_outside_warehouse(self):
		self.profile.hide_unavailable_items = 1
		self.stock("ZZQ-TPL-PUT5", self.outside, 4)
		row = self.rows("vinilex putih")[0]
		self.assertEqual((row["item_code"], row["actual_qty"], row["outside_qty"]), ("ZZQ-TPL-PUT5", 0, 4))

	def test_price_only_for_another_unit(self):
		_insert(
			"UOM Conversion Detail",
			name="ZZQ-UOM-1",
			parent="ZZQ-TPL-PUT5",
			parenttype="Item",
			parentfield="uoms",
			uom="Box",
			conversion_factor=12,
		)
		self.price("ZZQ-TPL-PUT5", 120000, uom="Box")
		row = self.rows("zzq-tpl-put5")[0]
		self.assertEqual((row["rate"], row["uom"]), (10000, satuan_uji()))
		self.assertEqual(row["uom_prices"], {"Box": 120000})

	def test_no_price_gives_a_zero_rate(self):
		row = self.rows("zzq-tpl-put5")[0]
		self.assertEqual((row["rate"], row["price_list_rate"], row["uom_prices"]), (0, 0, {}))


class TestBarcodeLookup(ItemSearchCase):
	def test_template_is_reported_as_template(self):
		result = api.search_by_barcode("ZZQ-TPL", self.profile.name)
		self.assertEqual(result["has_variants"], 1)
		self.assertEqual(result["item_code"], "ZZQ-TPL")

	def test_variants_carry_their_template_barcodes_for_offline_scans(self):
		_insert(
			"Item Barcode",
			name="ZZQ-TPLBC",
			parent="ZZQ-TPL",
			parenttype="Item",
			parentfield="barcodes",
			barcode="ZZQ888",
		)
		bulk = api.get_items_bulk(
			self.profile.name, item_groups=json.dumps([GROUP]), include_variants=1, show_variants_as_items=1
		)
		for rows in (self.rows("zzq-tpl"), bulk):
			variants = [row for row in rows if row.get("variant_of") == "ZZQ-TPL"]
			self.assertTrue(variants)
			for row in variants:
				self.assertIn("ZZQ888", row["template_barcodes"])
		self.assertFalse(any("template_barcodes" in row for row in bulk if not row.get("variant_of")))

	def test_variant_barcode_gives_the_variant_and_its_unit(self):
		_insert(
			"Item Barcode",
			name="ZZQ-BOXBC",
			parent="ZZQ-TPL-PUT5",
			parenttype="Item",
			parentfield="barcodes",
			barcode="ZZQ777",
			uom="Box",
		)
		_insert(
			"UOM Conversion Detail",
			name="ZZQ-UOM-2",
			parent="ZZQ-TPL-PUT5",
			parenttype="Item",
			parentfield="uoms",
			uom="Box",
			conversion_factor=12,
		)
		detail = frappe._dict(
			item_code="ZZQ-TPL-PUT5",
			item_uoms=[{"uom": "Box", "conversion_factor": 12}, {"uom": satuan_uji(), "conversion_factor": 1}],
		)
		# ERPNext's own item details need a full Item document; only the POS additions are tested here
		with patch.object(api, "get_item_detail", return_value=detail):
			result = api.search_by_barcode("ZZQ777", self.profile.name)
		self.assertEqual(result["item_code"], "ZZQ-TPL-PUT5")
		self.assertEqual((result["uom"], result["barcode_uoms"]), ("Box", "Box"))
		self.assertEqual([u["uom"] for u in result["item_uoms"]], ["Box"])
		self.assertEqual(result["attributes"], {"ZZQ Warna": "PUTIH", "ZZQ Ukuran": "5 KG"})
		self.assertEqual(result["has_variants"], 0)


def run():
	"""Run these tests through `bench execute` (see the module docstring)."""
	suite = unittest.defaultTestLoader.loadTestsFromName(__name__)
	try:
		result = unittest.TextTestRunner(verbosity=1).run(suite)
	finally:
		frappe.db.rollback()
	print(
		"ran",
		result.testsRun,
		"failed",
		len(result.failures),
		"errors",
		len(result.errors),
		"skipped",
		len(result.skipped),
	)
