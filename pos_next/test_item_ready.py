# Copyright (c) 2026, BrainWise and contributors
# For license information, please see license.txt

"""``only_ready`` of get_items / get_items_count: the "Ready" option of the POS item list.

Same setup as test_item_search (rows written under the ``ZZQ-`` prefix and rolled
back, only the test group is visible). Run with:

	bench --site <site> execute pos_next.test_item_ready.run
"""

import unittest
from unittest.mock import patch

import frappe

from pos_next.api import items as api
from pos_next.data_test import satuan_uji
from pos_next.test_item_search import GROUP, ItemSearchCase, _insert, _insert_item

PREFIX = "ZZQ-R-"
BRAND = "ZZQ-RBRAND"


class ReadyCase(ItemSearchCase):
	def setUp(self):
		super().setUp()
		self.locks = {}
		patcher = patch.object(api, "get_stock_locks", side_effect=lambda codes, warehouses: self.locks)
		patcher.start()
		self.addCleanup(patcher.stop)

	def item(self, code, **values):
		code = PREFIX + code
		_insert_item({"item_code": code, "item_name": code, **values})
		if "is_stock_item" in values:
			frappe.db.set_value("Item", code, "is_stock_item", values["is_stock_item"])
		return code

	def stock(self, item_code, warehouse, qty):
		_insert(
			"Bin",
			name=f"{item_code}-{warehouse}"[:140],
			item_code=item_code,
			warehouse=warehouse,
			actual_qty=qty,
			reserved_qty=0,
			stock_uom=satuan_uji(),
		)

	def bundle(self, code, components):
		code = self.item(code, is_stock_item=0)
		_insert("Product Bundle", name=code, new_item_code=code)
		for idx, (component, qty) in enumerate(components, 1):
			_insert(
				"Product Bundle Item",
				name=f"{code}-C{idx}",
				parent=code,
				parenttype="Product Bundle",
				parentfield="items",
				idx=idx,
				item_code=component,
				qty=qty,
			)
		return code

	def listed(self, only_ready=1, limit=200, start=0, variants=0, **kwargs):
		rows = api.get_items(
			self.profile.name,
			limit=limit,
			start=start,
			show_variants_as_items=variants,
			only_ready=only_ready,
			**kwargs,
		)
		return [r["item_code"] for r in rows if r["item_code"].startswith(PREFIX)]

	def count(self, only_ready=1, variants=0, **kwargs):
		return api.get_items_count(
			self.profile.name, show_variants_as_items=variants, only_ready=only_ready, **kwargs
		)


class TestOnlyReady(ReadyCase):
	def test_branch_outside_and_empty_stock(self):
		branch = self.item("CABANG")
		self.stock(branch, self.cv, 2)
		outside = self.item("LUAR")
		self.stock(outside, self.outside, 4)
		empty = self.item("NOL")
		self.stock(empty, self.pt, 0)
		no_bin = self.item("TANPABIN")

		self.assertEqual(self.listed(), [branch, outside])
		self.assertEqual(self.count(), 2)
		self.assertEqual(self.listed(only_ready=0), [branch, outside, empty, no_bin])

	def test_stock_fully_locked_by_orders(self):
		locked = self.item("KUNCI")
		self.stock(locked, self.pt, 3)
		part = self.item("SEBAGIAN")
		self.stock(part, self.pt, 3)
		self.locks = {(locked, self.pt): 3, (part, self.pt): 2}
		self.assertEqual(self.listed(), [part])
		self.assertEqual(self.count(), 1)

	def test_negative_and_positive_warehouses(self):
		# Branch warehouses are netted; an outside warehouse only adds what is positive
		short = self.item("BERSIH-NOL")
		self.stock(short, self.pt, -5)
		self.stock(short, self.cv, 5)
		net = self.item("BERSIH-ADA")
		self.stock(net, self.pt, -1)
		self.stock(net, self.cv, 3)
		outside = self.item("LUAR-TUTUP")
		self.stock(outside, self.pt, -5)
		self.stock(outside, self.outside, 2)
		self.assertEqual(self.listed(), [net])

		self.stock(short, self.outside, 1)
		self.assertEqual(self.listed(), [net, short])

	def test_service_is_ready_and_bundle_follows_its_components(self):
		service = self.item("JASA", is_stock_item=0)
		component = self.item("KOMPONEN")
		self.stock(component, self.pt, 5)
		scarce = self.item("LANGKA")
		self.stock(scarce, self.pt, 1)
		ready = self.bundle("PAKET-ADA", [(component, 2)])
		lacking = self.bundle("PAKET-KURANG", [(component, 1), (scarce, 2)])

		codes = self.listed()
		self.assertEqual(codes, sorted([service, component, scarce, ready]))
		self.assertNotIn(lacking, codes)
		self.assertEqual(self.count(), 4)

	def test_template_needs_one_ready_sellable_variant(self):
		ready = self.item("TPL-ADA", has_variants=1)
		variant = self.item("TPL-ADA-1", variant_of=ready)
		self.stock(variant, self.outside, 1)
		self.item("TPL-ADA-2", variant_of=ready)

		empty = self.item("TPL-KOSONG", has_variants=1)
		self.stock(self.item("TPL-KOSONG-1", variant_of=empty), self.pt, 0)

		disabled = self.item("TPL-MATI", has_variants=1)
		self.stock(self.item("TPL-MATI-1", variant_of=disabled, disabled=1), self.pt, 9)

		self.assertEqual(self.listed(), [ready])
		self.assertEqual(self.count(), 1)
		# Variants shown as items: the stocked variant only, no templates
		self.assertEqual(self.listed(variants=1), [variant])
		self.assertEqual(self.count(variants=1), 1)

	def test_pages_have_no_holes_and_agree_with_the_count(self):
		ready = []
		for n in range(12):
			code = self.item(f"HAL-{n:02d}")
			if n % 3 == 0:
				ready.append(code)
			elif n % 3 == 1:
				self.stock(code, self.outside, 1)
				ready.append(code)
			# A barcode join must not multiply or lose rows
			_insert(
				"Item Barcode",
				name=f"{code}-B9",
				parent=code,
				parenttype="Item",
				parentfield="barcodes",
				barcode=f"ZZQR{n}",
			)
			if n % 3 == 0:
				self.stock(code, self.pt, 1)
				self.stock(code, self.cv, 1)

		for hide in (0, 1):
			self.profile.hide_unavailable_items = hide
			pages = [self.listed(limit=3, start=start) for start in range(0, len(ready) + 3, 3)]
			self.assertEqual([len(p) for p in pages], [3, 3, 2, 0], f"hide_unavailable={hide}")
			self.assertEqual([code for page in pages for code in page], ready)
			self.assertEqual(self.count(), len(ready))

	def test_with_search_group_and_brand(self):
		ready = self.item("CARI-ADA", brand=BRAND)
		self.stock(ready, self.pt, 1)
		self.item("CARI-KOSONG", brand=BRAND)

		self.assertEqual(self.listed(search_term="zzq-r-cari"), [ready])
		self.assertEqual(self.listed(item_group=GROUP), [ready])
		self.assertEqual(self.count(item_group=GROUP), 1)
		self.assertEqual(self.listed(brand=BRAND), [ready])
		self.assertEqual(self.count(brand=BRAND), 1)
		self.assertEqual(self.listed(brand=BRAND, only_ready=0), [ready, PREFIX + "CARI-KOSONG"])
		self.assertEqual(self.listed(search_term="zzq-r-cari-kosong"), [])
		# The exact scan is not filtered
		detail = frappe._dict(item_code=PREFIX + "CARI-KOSONG", item_uoms=[])
		with patch.object(api, "get_item_detail", return_value=detail):
			found = api.search_by_barcode(PREFIX + "CARI-KOSONG", self.profile.name)
		self.assertEqual(found["item_code"], PREFIX + "CARI-KOSONG")

	def test_default_is_unchanged(self):
		self.item("BIASA")
		default = [r["item_code"] for r in api.get_items(self.profile.name, limit=200)]
		self.assertEqual(
			default, [r["item_code"] for r in api.get_items(self.profile.name, limit=200, only_ready=0)]
		)
		self.assertIn(PREFIX + "BIASA", default)
		self.assertEqual(
			api.get_items_count(self.profile.name), api.get_items_count(self.profile.name, only_ready="0")
		)
		self.assertNotIn(PREFIX + "BIASA", self.listed(only_ready="1"))

	def test_nothing_ready_and_no_warehouse_scope(self):
		self.item("KOSONG")
		service = self.item("JASA2", is_stock_item=0)
		self.assertEqual(self.listed(), [service])
		stocked = self.item("ADA2")
		self.stock(stocked, self.pt, 1)
		with patch.object(api, "get_session_scope", return_value={"branch": [], "outside": []}):
			self.assertEqual(self.listed(), [service])
			self.assertEqual(self.count(), 1)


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
