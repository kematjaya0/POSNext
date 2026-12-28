# Copyright (c) 2026, BrainWise and contributors
# For license information, please see license.txt

"""Cart lines of one item (plain cans next to every tinted mix) and the offers.

Run with ``bench --site <site> execute`` or unittest; the data it makes is
rolled back by the caller (nothing here commits).
"""

import json
import unittest
from contextlib import contextmanager

import frappe
from frappe.utils import flt, nowdate

from pos_next.api.invoices import _merge_duplicate_pricing_rows, _share_line_offer, apply_offers
from pos_next.data_test import satuan_uji
from pos_next.pos_next.doctype.pos_coupon.pos_coupon import apply_coupon_discount

BASE = "_PNXT_TEST_BASE_TINT"
PRICE = 100000.0


def _row(**overrides):
	row = frappe._dict(
		item_code=BASE,
		uom="Nos",
		conversion_factor=1,
		price_list_rate=PRICE,
		warehouse="W1",
		qty=1,
		stock_qty=1,
	)
	row.update(overrides)
	return row


class TestMergeDuplicatePricingRows(unittest.TestCase):
	def test_same_item_rows_become_one_with_summed_qty(self):
		rows = [_row(), _row(qty=2, stock_qty=2)]
		merged, group_of = _merge_duplicate_pricing_rows(rows)
		self.assertEqual(len(merged), 1)
		self.assertEqual((merged[0].qty, merged[0].stock_qty), (3, 3))
		self.assertEqual(group_of, [0, 0])
		# the cart rows are left alone
		self.assertEqual(rows[0].qty, 1)

	def test_other_item_uom_price_or_warehouse_stays_apart(self):
		rows = [
			_row(),
			_row(item_code="OTHER"),
			_row(uom="Dus", conversion_factor=12),
			_row(price_list_rate=PRICE + 1),
			_row(warehouse="W2"),
		]
		merged, group_of = _merge_duplicate_pricing_rows(rows)
		self.assertEqual(len(merged), 5)
		self.assertEqual(group_of, [0, 1, 2, 3, 4])

	def test_group_index_follows_input_order(self):
		rows = [_row(), _row(item_code="OTHER"), _row(qty=4, stock_qty=4)]
		merged, group_of = _merge_duplicate_pricing_rows(rows)
		self.assertEqual(group_of, [0, 1, 0])
		self.assertEqual(merged[0].qty, 5)

	def test_no_rows(self):
		self.assertEqual(_merge_duplicate_pricing_rows([]), ([], []))


class TestOffersCountAllLinesOfAnItem(unittest.TestCase):
	"""Scenario 5: "buy 2 Base" with 1 cream line + 1 grey line."""

	@classmethod
	def setUpClass(cls):
		# Plain TestCase and no pos_next.test_promotions import on purpose: both start
		# ERPNext's test master data, which commits companies to the site. Everything
		# made here is rolled back by whoever runs it.
		profile = frappe.db.get_value(
			"POS Profile",
			{"disabled": 0},
			["name", "company", "warehouse", "selling_price_list", "customer", "currency"],
			as_dict=True,
		)
		if not profile:
			raise unittest.SkipTest("no POS Profile on this site")
		frappe.db.set_value("POS Profile", profile.name, "ignore_pricing_rule", 0)
		frappe.clear_document_cache("POS Profile", profile.name)
		if not frappe.db.exists("Item", BASE):
			item = frappe.get_doc(
				{
					"doctype": "Item",
					"item_code": BASE,
					"item_name": "Base Tint Test",
					"item_group": frappe.db.get_value("Item Group", {"is_group": 0}, "name"),
					"stock_uom": satuan_uji(),
					"is_stock_item": 1,
				}
			)
			item.flags.from_integration = True
			item.insert(ignore_permissions=True)
		cls.ctx = frappe._dict(
			company=profile.company,
			warehouse=profile.warehouse,
			price_list=profile.selling_price_list,
			currency=profile.currency or frappe.get_cached_value("Company", profile.company, "default_currency"),
			customer=profile.customer,
			pos_profile=profile.name,
		)

	@classmethod
	def tearDownClass(cls):
		frappe.db.rollback()
		frappe.clear_document_cache("POS Profile", cls.ctx.pos_profile)

	def _line(self, qty=1, rate=PRICE):
		return {
			"item_code": BASE,
			"qty": qty,
			"rate": rate,
			"uom": satuan_uji(),
			"warehouse": self.ctx.warehouse,
			"conversion_factor": 1,
			"price_list_rate": PRICE,
			"discount_percentage": 0,
			"discount_amount": 0,
		}

	def _offers(self, rule, lines):
		payload = {
			"doctype": "Sales Invoice",
			"is_pos": 1,
			"pos_profile": self.ctx.pos_profile,
			"company": self.ctx.company,
			"currency": self.ctx.currency,
			"customer": self.ctx.customer,
			"selling_price_list": self.ctx.price_list,
			"posting_date": nowdate(),
			"items": lines,
			"payments": [],
		}
		return apply_offers(invoice_data=json.dumps(payload), selected_offers=json.dumps([rule]))

	def _rule(self):
		existing = frappe.db.get_value("Pricing Rule", {"title": "_PNXT_TEST_Base2"}, "name")
		if existing:
			return existing
		return (
			frappe.get_doc(
				{
					"doctype": "Pricing Rule",
					"title": "_PNXT_TEST_Base2",
					"selling": 1,
					"buying": 0,
					"company": self.ctx.company,
					"currency": self.ctx.currency,
					"valid_from": nowdate(),
					"priority": "1",
					"disable": 0,
					"apply_on": "Item Code",
					"items": [{"item_code": BASE}],
					"rate_or_discount": "Discount Percentage",
					"price_or_product_discount": "Price",
					"discount_percentage": 10,
					"min_qty": 2,
				}
			)
			.insert(ignore_permissions=True)
			.name
		)

	def _other_warehouse(self):
		return frappe.db.get_value(
			"Warehouse",
			{"company": self.ctx.company, "is_group": 0, "disabled": 0, "name": ["!=", self.ctx.warehouse]},
		)

	def _free_rule(self, title, **extra):
		existing = frappe.db.get_value("Pricing Rule", {"title": title}, "name")
		if existing:
			return existing
		doc = {
			"doctype": "Pricing Rule",
			"title": title,
			"selling": 1,
			"company": self.ctx.company,
			"currency": self.ctx.currency,
			"valid_from": nowdate(),
			"priority": "1",
			"apply_on": "Item Code",
			"items": [{"item_code": BASE}],
			"price_or_product_discount": "Product",
			"same_item": 1,
			"free_qty": 1,
			"min_qty": 2,
			**extra,
		}
		return frappe.get_doc(doc).insert(ignore_permissions=True).name

	@contextmanager
	def _only_rule(self, make):
		"""Two active rules for one item is a conflict, and the class keeps its rows."""
		frappe.db.savepoint("only_rule")
		try:
			frappe.db.set_value("Pricing Rule", {"title": ["like", "_PNXT_TEST_%"]}, "disable", 1)
			rule = make()
			frappe.db.set_value("Pricing Rule", rule, "disable", 0)
			frappe.clear_cache(doctype="Pricing Rule")
			yield rule
		finally:
			frappe.db.rollback(save_point="only_rule")
			frappe.clear_cache(doctype="Pricing Rule")

	def _given(self, resp):
		"""(rupiah off the lines, free rows)."""
		return (
			sum(flt(i.get("discount_amount")) for i in resp["items"]),
			sorted((f["item_code"], flt(f["qty"])) for f in resp.get("free_items") or []),
		)

	def test_lines_of_two_warehouses_give_the_same_as_one_line(self):
		other = self._other_warehouse()
		two = [self._line(1), dict(self._line(1), warehouse=other)]
		rules = {
			"price": self._rule,
			"free": lambda: self._free_rule("_PNXT_TEST_Free2"),
			"recursive": lambda: self._free_rule(
				"_PNXT_TEST_Recursive2", is_recursive=1, recurse_for=1, min_qty=0
			),
		}
		for name, make in rules.items():
			with self.subTest(name), self._only_rule(make) as rule:
				split = self._offers(rule, two)
				whole = self._offers(rule, [self._line(2)])
				self.assertEqual(self._given(split), self._given(whole))
				self.assertNotEqual(self._given(whole), (0, []))
				self.assertEqual([i["warehouse"] for i in split["items"]], [self.ctx.warehouse, other])
				self.assertEqual([flt(i["qty"]) for i in split["items"]], [1, 1])
				# no line is given away more than it sells
				for item in split["items"]:
					self.assertLessEqual(flt(item.get("discount_amount")), PRICE)

	def test_two_lines_of_one_cart_reach_the_threshold_together(self):
		resp = self._offers(self._rule(), [self._line(1, 185000), self._line(1, 210000)])
		pcts = [flt(item.get("discount_percentage")) for item in resp["items"]]
		self.assertEqual(pcts, [10, 10])
		# the discount follows each line's own qty and list price (1 can each)
		self.assertEqual([flt(item.get("discount_amount")) for item in resp["items"]], [10000, 10000])

	def test_discount_is_prorated_by_line_qty(self):
		resp = self._offers(self._rule(), [self._line(1), self._line(3)])
		self.assertEqual(
			[flt(item.get("discount_amount")) for item in resp["items"]], [10000, 30000]
		)

	def test_one_line_alone_below_the_threshold_gets_nothing(self):
		resp = self._offers(self._rule(), [self._line(1)])
		self.assertEqual(flt(resp["items"][0].get("discount_percentage")), 0)

	def test_removing_one_line_drops_the_offer(self):
		rule = self._rule()
		both = self._offers(rule, [self._line(1), self._line(1)])
		self.assertTrue(all(flt(i.get("discount_percentage")) == 10 for i in both["items"]))
		one = self._offers(rule, [self._line(1)])
		self.assertEqual(flt(one["items"][0].get("discount_percentage")), 0)

	def test_single_line_with_the_total_qty_gives_the_same_discount(self):
		rule = self._rule()
		split = self._offers(rule, [self._line(1), self._line(1)])
		whole = self._offers(rule, [self._line(2)])
		self.assertEqual(
			sum(flt(i.get("discount_amount")) for i in split["items"]),
			flt(whole["items"][0].get("discount_amount")),
		)


class TestCouponOnSplitLines(unittest.TestCase):
	def test_two_lines_get_the_same_coupon_as_one_line(self):
		def line(qty, warehouse):
			return {
				"item_code": BASE,
				"qty": qty,
				"rate": PRICE,
				"price_list_rate": PRICE,
				"amount": qty * PRICE,
				"warehouse": warehouse,
			}

		for discount in (
			{"discount_type": "Percentage", "discount_percentage": 10},
			{"discount_type": "Amount", "discount_amount": 25000},
			{"discount_type": "Percentage", "discount_percentage": 50, "max_amount": 30000},
		):
			with self.subTest(**discount):
				coupon = frappe._dict(apply_on="Net Total", **discount)
				split = apply_coupon_discount(coupon, 2 * PRICE, items=[line(1, "W1"), line(1, "W2")])
				whole = apply_coupon_discount(coupon, 2 * PRICE, items=[line(2, "W1")])
				self.assertEqual(split["discount"], whole["discount"])
				self.assertGreater(whole["discount"], 0)


class TestSplitBackFreeUnits(unittest.TestCase):
	"""One logical line's answer shared back over its warehouse lines."""

	def share(self, qtys, **offer):
		members = [frappe._dict(item_code=BASE, qty=qty, warehouse=f"W{i}") for i, qty in enumerate(qtys)]
		line = frappe._dict(item_code=BASE, qty=sum(qtys), price_list_rate=100, **offer)
		rows = _share_line_offer(line, members)
		return [(r.qty, r.get("free_qty") or 0, r.discount_amount) for r in rows]

	def test_free_unit_goes_to_a_line_that_still_sells_one(self):
		self.assertEqual(
			self.share([2, 1], free_qty=1, discount_amount=100, discount_source="free_item"),
			[(2, 1, 100), (1, 0, 0)],
		)

	def test_no_line_is_given_away_whole_the_discount_is_shared(self):
		self.assertEqual(
			self.share([1, 1], free_qty=1, discount_amount=100, discount_source="free_item"),
			[(1, 0, 50), (1, 0, 50)],
		)

	def test_plain_amount_is_prorated_and_adds_up(self):
		rows = self.share([1, 1, 1], discount_amount=100, discount_percentage=0)
		self.assertAlmostEqual(sum(r[2] for r in rows), 100)


if __name__ == "__main__":
	unittest.main()
