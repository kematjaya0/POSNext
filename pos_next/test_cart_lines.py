# Copyright (c) 2026, BrainWise and contributors
# For license information, please see license.txt

"""Cart lines of one item (plain cans next to every tinted mix) and the offers.

Run with ``bench --site <site> execute`` or unittest; the data it makes is
rolled back by the caller (nothing here commits).
"""

import json
import unittest

import frappe
from frappe.utils import flt, nowdate

from pos_next.api.invoices import _merge_duplicate_pricing_rows, apply_offers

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
					"stock_uom": "Nos",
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
			"uom": "Nos",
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


if __name__ == "__main__":
	unittest.main()
