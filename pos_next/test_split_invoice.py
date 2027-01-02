# Copyright (c) 2026, BrainWise and contributors
# For license information, please see license.txt

"""Pure helpers of pos_next.api.split_invoice (no database needed)."""

import json
from unittest import mock
import unittest
from types import SimpleNamespace
from typing import ClassVar
from unittest.mock import patch

from pos_next.api import split_invoice
from pos_next.api.split_invoice import (
	_allocate_payments,
	_allocate_rows,
	_prorate,
	_split_row,
	check_allocation,
)


class TestProrate(unittest.TestCase):
	def test_shares_follow_weights(self):
		self.assertEqual(_prorate(1000, [3, 1]), [750.0, 250.0])

	def test_rounding_remainder_lands_on_first_share(self):
		shares = _prorate(100, [1, 1, 1])
		self.assertEqual(shares, [33.34, 33.33, 33.33])
		self.assertAlmostEqual(sum(shares), 100)

	def test_nothing_to_share(self):
		self.assertEqual(_prorate(0, [1, 2]), [0.0, 0.0])
		self.assertEqual(_prorate(100, [0, 0]), [0.0, 0.0])


class TestAllocatePayments(unittest.TestCase):
	def test_secondary_invoice_paid_exactly_primary_keeps_change(self):
		payments = [{"mode_of_payment": "Cash", "amount": 250, "type": "Cash"}]
		rows = _allocate_payments(payments, [150, 80])
		self.assertEqual(rows[1], [{"mode_of_payment": "Cash", "amount": 80, "type": "Cash"}])
		self.assertEqual(rows[0], [{"mode_of_payment": "Cash", "amount": 170, "type": "Cash"}])

	def test_modes_shared_in_basket_proportions(self):
		payments = [
			{"mode_of_payment": "Cash", "amount": 200, "type": "Cash"},
			{"mode_of_payment": "Card", "amount": 50, "type": "Bank"},
		]
		rows = _allocate_payments(payments, [170, 80])
		self.assertEqual([(r["mode_of_payment"], r["amount"]) for r in rows[1]], [("Cash", 64), ("Card", 16)])
		self.assertEqual(
			[(r["mode_of_payment"], r["amount"]) for r in rows[0]], [("Cash", 136), ("Card", 34)]
		)

	def test_down_payment_never_pays_more_than_was_tendered(self):
		payments = [{"mode_of_payment": "Cash", "amount": 50, "type": "Cash"}]
		rows = _allocate_payments(payments, [150, 80, 40])
		self.assertEqual(rows[1], [{"mode_of_payment": "Cash", "amount": 50, "type": "Cash"}])
		self.assertEqual((rows[0], rows[2]), ([], []))

	def test_nothing_paid_leaves_every_invoice_without_payments(self):
		self.assertEqual(_allocate_payments([], [150, 80]), [[], []])

	def test_single_invoice_takes_everything(self):
		payments = [{"mode_of_payment": "Cash", "amount": 100, "type": "Cash"}]
		self.assertEqual(
			_allocate_payments(payments, [100]),
			[[{"mode_of_payment": "Cash", "amount": 100, "type": "Cash"}]],
		)

	def test_order_pays_pt_first_when_payment_is_short(self):
		payments = [{"mode_of_payment": "Cash", "amount": 500000, "type": "Cash"}]
		rows = _allocate_payments(payments, [400000, 600000], order=[1, 0])
		self.assertEqual(rows[1], [{"mode_of_payment": "Cash", "amount": 500000, "type": "Cash"}])
		self.assertEqual(rows[0], [])

	def test_order_keeps_change_on_the_primary_invoice(self):
		payments = [{"mode_of_payment": "Cash", "amount": 1200000, "type": "Cash"}]
		rows = _allocate_payments(payments, [400000, 600000], order=[1, 0])
		self.assertEqual(rows[1], [{"mode_of_payment": "Cash", "amount": 600000, "type": "Cash"}])
		self.assertEqual(rows[0], [{"mode_of_payment": "Cash", "amount": 600000, "type": "Cash"}])

	def test_order_shares_each_mode_proportionally(self):
		payments = [
			{"mode_of_payment": "Cash", "amount": 400000, "type": "Cash"},
			{"mode_of_payment": "Transfer", "amount": 300000, "type": "Bank"},
		]
		rows = _allocate_payments(payments, [400000, 600000], order=[1, 0])
		self.assertEqual(
			[(r["mode_of_payment"], r["amount"]) for r in rows[1]],
			[("Cash", 342857.14), ("Transfer", 257142.86)],
		)
		self.assertEqual(
			[(r["mode_of_payment"], r["amount"]) for r in rows[0]],
			[("Cash", 57142.86), ("Transfer", 42857.14)],
		)

	def test_order_with_primary_first_matches_the_legacy_result(self):
		payments = [{"mode_of_payment": "Cash", "amount": 250, "type": "Cash"}]
		rows = _allocate_payments(payments, [150, 80], order=[0, 1])
		self.assertEqual(rows[1], [{"mode_of_payment": "Cash", "amount": 80, "type": "Cash"}])
		self.assertEqual(rows[0], [{"mode_of_payment": "Cash", "amount": 170, "type": "Cash"}])


class TestSplitPaymentsCashPriority(unittest.TestCase):
	def setUp(self):
		policy = {
			"first_companies": ["CV"],
			"cash_modes": ["Tunai Kasir"],
			"transfer_modes": ["Transfer BCA"],
		}
		self.enterContext(patch.object(split_invoice, "_payment_order", return_value=[0, 1]))
		self.enterContext(patch.object(split_invoice.frappe, "get_hooks", return_value=["cash.priority"]))
		self.enterContext(patch.object(split_invoice.frappe, "get_attr", return_value=lambda: policy))

	def allocate(self, cash, transfer, change=0, companies=("PT", "CV"), bank_mode="Transfer BCA"):
		bills = {"PT": 30000, "CV": 20000}
		payments = [
			{"mode_of_payment": "Tunai Kasir", "amount": cash, "type": "Cash"},
			{"mode_of_payment": bank_mode, "amount": transfer, "type": "Bank"},
		]
		rows = split_invoice._split_payments(
			payments,
			[bills[company] for company in companies],
			[{"company": company} for company in companies],
			change=change,
		)
		return {
			company: {row["mode_of_payment"]: row["amount"] for row in paid}
			for company, paid in zip(companies, rows, strict=True)
		}

	def test_25000_cash_covers_cv_then_pt_regardless_of_primary_company(self):
		for companies in [("PT", "CV"), ("CV", "PT")]:
			with self.subTest(companies=companies):
				self.assertEqual(
					self.allocate(25000, 25000, companies=companies),
					{"CV": {"Tunai Kasir": 20000}, "PT": {"Tunai Kasir": 5000, "Transfer BCA": 25000}},
				)

	def test_cash_short_of_cv_leaves_a_transfer_to_each_company(self):
		self.assertEqual(
			self.allocate(15000, 35000),
			{"CV": {"Tunai Kasir": 15000, "Transfer BCA": 5000}, "PT": {"Transfer BCA": 30000}},
		)

	def test_cash_change_stays_on_primary_invoice(self):
		self.assertEqual(
			self.allocate(30000, 35000, change=15000),
			{"CV": {"Tunai Kasir": 15000, "Transfer BCA": 5000}, "PT": {"Tunai Kasir": 15000, "Transfer BCA": 30000}},
		)

	def test_cash_and_card_keep_the_existing_split(self):
		self.assertEqual(
			self.allocate(25000, 25000, bank_mode="Kartu"),
			{"CV": {"Tunai Kasir": 10000, "Kartu": 10000}, "PT": {"Tunai Kasir": 15000, "Kartu": 15000}},
		)


class TestPaymentOrderHook(unittest.TestCase):
	def test_last_hook_receives_company_flags(self):
		groups = [{"company": "CV Utama"}, {"company": "PT Cabang"}]
		payload = [{"company": "CV Utama", "is_pkp": 0}, {"company": "PT Cabang", "is_pkp": 1}]
		seen = []

		def first(companies):
			seen.append(("first", companies))
			return [0, 1]

		def last(companies):
			seen.append(("last", companies))
			return [1, 0]

		with (
			patch.object(
				split_invoice.frappe,
				"get_all",
				return_value=[
					{"name": "CV Utama", "is_pkp": 0},
					{"name": "PT Cabang", "is_pkp": 1},
				],
			),
			patch.object(split_invoice.frappe, "get_hooks", return_value=["a", "b"]),
			patch.object(
				split_invoice.frappe,
				"get_attr",
				side_effect=lambda hook: {"a": first, "b": last}[hook],
			),
		):
			self.assertEqual(split_invoice._payment_order(groups), [1, 0])
		self.assertEqual(seen, [("first", payload), ("last", payload)])

	def test_without_hooks_returns_none(self):
		with (
			patch.object(split_invoice.frappe, "get_all", return_value=[]),
			patch.object(split_invoice.frappe, "get_hooks", return_value=[]),
		):
			self.assertIsNone(split_invoice._payment_order([{"company": "CV Utama"}]))


class TestValidateSplitSale(unittest.TestCase):
	plan: ClassVar[dict] = {"groups": [{"company": "CV"}, {"company": "PT"}]}

	def test_credit_is_rejected_without_a_hook(self):
		with (
			patch.object(split_invoice.frappe, "get_hooks", return_value=[]),
			self.assertRaises(split_invoice.frappe.ValidationError),
		):
			split_invoice._validate_split_sale(
				{"customer": "REGULER", "payments": []}, {"is_credit_sale": 1}, self.plan
			)

	def test_partial_payment_is_rejected_without_a_hook(self):
		invoice = self.invoice(payments=[{"amount": 200_000}])
		with (
			patch.object(split_invoice.frappe, "get_hooks", return_value=[]),
			self.assertRaisesRegex(split_invoice.frappe.ValidationError, "lunas|paid in full"),
		):
			split_invoice._validate_split_sale(invoice, {}, self.plan)

	def test_full_payment_counts_change_and_write_off(self):
		invoice = self.invoice(payments=[{"amount": 1_200_000}])
		with patch.object(split_invoice.frappe, "get_hooks", return_value=[]):
			self.assertFalse(
				split_invoice._validate_split_sale(
					invoice, {"change_amount": 190_000, "write_off_amount": 10_000}, self.plan
				)
			)

	def test_hook_can_allow_a_down_payment(self):
		invoice = self.invoice(customer="CICIL", payments=[{"amount": 200_000}])
		with (
			patch.object(split_invoice.frappe, "get_hooks", return_value=["allow"]),
			patch.object(split_invoice.frappe, "get_attr", return_value=lambda _: True),
		):
			self.assertTrue(split_invoice._validate_split_sale(invoice, {}, self.plan))

	def invoice(self, **overrides):
		return {
			"customer": "REGULER",
			"grand_total": 1_000_000,
			"payments": [],
			**overrides,
		}

	def test_any_hook_can_allow_credit_for_an_installment_customer(self):
		def allow(invoice):
			return invoice.get("customer") == "CICIL"

		def attr(hook):
			return allow if hook == "b" else lambda invoice: False

		with (
			patch.object(split_invoice.frappe, "get_hooks", return_value=["a", "b"]),
			patch.object(split_invoice.frappe, "get_attr", side_effect=attr),
		):
			# Both a credit sale and a zero down payment may go through.
			split_invoice._validate_split_sale(
				{"customer": "CICIL", "payments": []}, {"is_credit_sale": 1}, self.plan
			)
			split_invoice._validate_split_sale(
				{"customer": "CICIL", "receivable_account": "Piutang", "payments": []}, {}, self.plan
			)

	def test_customer_credit_needs_the_credit_hook(self):
		with (
			patch.object(split_invoice.frappe, "get_hooks", return_value=[]),
			self.assertRaises(split_invoice.frappe.ValidationError),
		):
			split_invoice._validate_split_sale(
				{"customer": "REGULER", "payments": [{"amount": 100}]}, {"redeemed_customer_credit": 1}, self.plan
			)

	def test_customer_credit_counts_as_paid_when_the_hook_exists(self):
		invoice = self.invoice(payments=[{"amount": 1_000_000}], redeemed_customer_credit=200_000)
		invoice["customer_credit_dict"] = [{"credit_origin": "R1", "credit_to_redeem": 200_000}]
		invoice["payments"] = [{"amount": 800_000}]
		hooks = {"pos_next_split_credit": ["credit"]}
		with patch.object(split_invoice.frappe, "get_hooks", side_effect=lambda name: hooks.get(name, [])):
			self.assertFalse(split_invoice._validate_split_sale(invoice, {}, self.plan))

	def test_hook_does_not_allow_loyalty_points(self):
		with (
			patch.object(split_invoice.frappe, "get_hooks", return_value=["a"]),
			patch.object(split_invoice.frappe, "get_attr", return_value=lambda invoice: True),
		):
			for data in ({"redeem_loyalty_points": 1},):
				with self.subTest(data=data), self.assertRaises(split_invoice.frappe.ValidationError):
					split_invoice._validate_split_sale(
						{"customer": "CICIL", "payments": [{"amount": 100}]}, data, self.plan
					)


class TestSplitRow(unittest.TestCase):
	def row(self, **overrides):
		return {
			"item_code": "A",
			"qty": 25,
			"uom": "PCS",
			"conversion_factor": 1,
			"warehouse": "W1",
			"discount_amount": 250,
			**overrides,
		}

	def test_spills_to_next_warehouse_and_prorates_row_discount(self):
		remaining = {"W1": 20, "W2": 10}
		rows = _split_row(self.row(), ["W1", "W2"], remaining, set())
		self.assertEqual(
			[(r["warehouse"], r["qty"], r["discount_amount"]) for r in rows], [("W1", 20, 200), ("W2", 5, 50)]
		)
		self.assertEqual(remaining, {"W1": 0, "W2": 5})

	def test_shortfall_stays_on_first_warehouse(self):
		rows = _split_row(self.row(qty=5), ["W1", "W2"], {"W1": 1, "W2": 1}, set())
		self.assertEqual([(r["warehouse"], r["qty"]) for r in rows], [("W1", 4), ("W2", 1)])

	def test_whole_number_uom_is_not_split_into_fractions(self):
		rows = _split_row(
			self.row(qty=2, uom="BOX", conversion_factor=12), ["W1", "W2"], {"W1": 18, "W2": 24}, {"BOX"}
		)
		self.assertEqual([(r["warehouse"], r["qty"]) for r in rows], [("W1", 1), ("W2", 1)])

	def test_add_on_key_stays_on_first_chunk_only(self):
		rows = _split_row(self.row(custom_addon_key="k1"), ["W1", "W2"], {"W1": 20, "W2": 10}, set())
		self.assertEqual([r.get("custom_addon_key") for r in rows], ["k1", None])

	def test_tinting_stays_on_first_chunk_only(self):
		row = self.row(custom_hpp_tinta=15000, custom_tinting_job="J-1")
		rows = _split_row(row, ["W1", "W2"], {"W1": 20, "W2": 10}, set())
		self.assertEqual(
			[(r.get("custom_hpp_tinta"), r.get("custom_tinting_job")) for r in rows],
			[(15000, "J-1"), (None, None)],
		)


class TestAllocateRows(unittest.TestCase):
	"""The cart keeps one row per item + UOM: 2 sabun added from the store and
	2 picked by hand from the other warehouse arrive as one row of 4."""

	def allocate(self, rows, store_first=False, stock=None, outside=None):
		stock = stock or {"TOKO": 2, "GUDANG": 10}
		with (
			# Territory restrictions are covered by nextend's integration tests.
			patch.object(split_invoice, "_validate_sale_warehouses"),
			patch.object(
				split_invoice,
				"get_session_scope",
				return_value={"branch": ["TOKO", "GUDANG"], "native": "TOKO"},
			),
			patch.object(
				split_invoice,
				"get_session_stock",
				return_value={"SABUN": {"stock_by_warehouse": stock, "outside_by_warehouse": outside or {}}},
			),
			patch.object(
				split_invoice, "_warehouse_order", side_effect=lambda code, branch, native: ["TOKO", "GUDANG"]
			),
			patch.object(split_invoice, "store_stock_first", return_value=store_first),
			patch.object(split_invoice.frappe, "get_all", return_value=[]),
		):
			_allocate_rows(rows, SimpleNamespace(name="Kasir"))
		return [(r["warehouse"], r["qty"]) for r in rows]

	def allocate_with(self, rows, stock, store_first):
		with (
			patch.object(split_invoice, "_validate_sale_warehouses"),
			patch.object(
				split_invoice,
				"get_session_scope",
				return_value={"branch": ["TOKO", "GUDANG"], "native": "TOKO"},
			),
			patch.object(split_invoice, "get_session_stock", stock),
			patch.object(
				split_invoice, "_warehouse_order", side_effect=lambda code, branch, native: ["TOKO", "GUDANG"]
			),
			patch.object(split_invoice, "store_stock_first", return_value=store_first),
			patch.object(split_invoice.frappe, "get_all", return_value=[]),
		):
			_allocate_rows(rows, SimpleNamespace(name="Kasir"))
		return [(r["warehouse"], r["qty"]) for r in rows]

	def row(self, **overrides):
		return {"item_code": "SABUN", "qty": 4, "uom": "PCS", "conversion_factor": 1, **overrides}

	def test_hand_picked_branch_warehouse_no_longer_pins_the_whole_row(self):
		rows = [self.row(warehouse="GUDANG", warehouse_manual=1)]
		self.assertEqual(self.allocate(rows, stock={"TOKO": 2, "GUDANG": 2}), [("GUDANG", 2), ("TOKO", 2)])

	def test_hand_picked_branch_warehouse_is_drawn_first(self):
		rows = [self.row(warehouse="GUDANG", warehouse_manual=1)]
		self.assertEqual(self.allocate(rows), [("GUDANG", 4)])

	def test_store_stock_first_empties_the_store_before_the_pick(self):
		rows = [self.row(warehouse="GUDANG", warehouse_manual=1)]
		self.assertEqual(self.allocate(rows, store_first=True), [("TOKO", 2), ("GUDANG", 2)])

	def test_hand_picked_warehouse_outside_the_branch_is_kept(self):
		rows = [self.row(warehouse="LUAR", warehouse_manual=1)]
		self.assertEqual(self.allocate(rows, outside={"LUAR": 10}), [("LUAR", 4)])

	def test_hand_picked_warehouse_outside_the_branch_goes_before_the_store(self):
		rows = [self.row(qty=3, warehouse="LUAR", warehouse_manual=1)]
		self.assertEqual(
			self.allocate(rows, store_first=True, stock={"TOKO": 2, "GUDANG": 0}, outside={"LUAR": 1}),
			[("LUAR", 1), ("TOKO", 2)],
		)

	def two_lines(self, auto_qty=8, picked_qty=5, picked="GUDANG"):
		return [
			self.row(qty=auto_qty, warehouse="TOKO"),
			self.row(qty=picked_qty, warehouse=picked, warehouse_manual=1),
		]

	def test_honoured_pick_draws_before_the_auto_row_above_it(self):
		rows = self.two_lines()
		self.assertEqual(
			self.allocate(rows, stock={"TOKO": 6, "GUDANG": 6}),
			[("TOKO", 7), ("GUDANG", 1), ("GUDANG", 5)],
		)

	def test_store_stock_first_keeps_cart_order(self):
		rows = self.two_lines()
		self.assertEqual(
			self.allocate(rows, store_first=True, stock={"TOKO": 6, "GUDANG": 6}),
			[("TOKO", 6), ("GUDANG", 2), ("TOKO", 1), ("GUDANG", 4)],
		)

	def test_pick_short_of_stock_spills_before_the_auto_row_draws(self):
		rows = self.two_lines(auto_qty=2, picked_qty=5)
		self.assertEqual(
			self.allocate(rows, stock={"TOKO": 6, "GUDANG": 3}),
			[("TOKO", 2), ("GUDANG", 3), ("TOKO", 2)],
		)

	def test_outside_pick_draws_first_even_with_store_stock_first(self):
		rows = self.two_lines(auto_qty=2, picked_qty=5, picked="LUAR")
		with patch.object(
			split_invoice,
			"get_session_stock",
			return_value={
				"SABUN": {"stock_by_warehouse": {"TOKO": 4}, "outside_by_warehouse": {"LUAR": 3}}
			},
		) as stock:
			self.assertEqual(
				self.allocate_with(rows, stock, store_first=True),
				[("TOKO", 2), ("LUAR", 3), ("TOKO", 2)],
			)

	def test_short_order_row_is_allocated_but_locked_order_row_stays(self):
		from pos_next.api.split_invoice import _allocate_short_order_rows

		rows = [
			self.row(qty=1, warehouse="TOKO", pos_order_short=1),
			self.row(qty=2, warehouse="TOKO"),
		]
		with patch.object(split_invoice, "_allocate_rows", side_effect=self._move_to_gudang):
			_allocate_short_order_rows(rows, SimpleNamespace(name="Kasir"))
		self.assertEqual([(r["warehouse"], r["qty"]) for r in rows], [("TOKO", 2), ("GUDANG", 1)])

	@staticmethod
	def _move_to_gudang(rows, profile):
		for row in rows:
			row["warehouse"] = "GUDANG"

	def test_order_without_short_rows_is_left_alone(self):
		from pos_next.api.split_invoice import _allocate_short_order_rows

		rows = [self.row(qty=2, warehouse="TOKO")]
		with patch.object(split_invoice, "_allocate_rows") as allocate:
			_allocate_short_order_rows(rows, SimpleNamespace(name="Kasir"))
		allocate.assert_not_called()
		self.assertEqual(rows[0]["warehouse"], "TOKO")

	def test_add_on_ships_from_its_base_rows_first_chunk(self):
		rows = [
			self.row(warehouse="GUDANG", custom_addon_key="k"),
			{"item_code": "TINTA", "qty": 1, "warehouse": "GUDANG", "custom_addon_parent_key": "k"},
		]
		self.assertEqual(self.allocate(rows, store_first=True), [("TOKO", 2), ("GUDANG", 2), ("TOKO", 1)])


class TestAllocateTintedLines(unittest.TestCase):
	"""Two cart lines of one base (each its own machine job) share the item's
	stock: nothing is drawn twice and each job stays on its line's first row."""

	allocate = TestAllocateRows.allocate
	row = TestAllocateRows.row

	def lines(self, **second):
		return [
			self.row(qty=3, custom_tinting_job="J1", custom_hpp_tinta=12000),
			self.row(qty=2, custom_tinting_job="J2", custom_hpp_tinta=31000, **second),
		]

	def test_stock_is_drawn_once_across_lines(self):
		rows = self.lines()
		# TOKO 2 / GUDANG 10, store first: line 1 takes TOKO 2 + GUDANG 1, line 2 GUDANG 2
		got = self.allocate(rows, store_first=True)
		self.assertEqual(got, [("TOKO", 2), ("GUDANG", 1), ("GUDANG", 2)])
		self.assertEqual(sum(qty for _, qty in got), 5)

	def test_each_job_stays_on_its_lines_first_row(self):
		rows = self.lines()
		self.allocate(rows, store_first=True)
		self.assertEqual(
			[(r["custom_tinting_job"] if "custom_tinting_job" in r else None) for r in rows],
			["J1", None, "J2"],
		)
		self.assertEqual(
			[r.get("custom_hpp_tinta") for r in rows],
			[12000, None, 31000],
		)

	def test_plain_line_marker_is_kept_on_every_chunk(self):
		rows = [
			self.row(qty=3, custom_tanpa_tinta=1),
			self.row(qty=2, custom_tinting_job="J1", custom_hpp_tinta=12000),
		]
		self.allocate(rows, store_first=True)
		# the plain line splits TOKO 2 + GUDANG 1: both chunks keep the marker
		self.assertEqual(
			[(r["warehouse"], r.get("custom_tanpa_tinta")) for r in rows],
			[("TOKO", 1), ("GUDANG", 1), ("GUDANG", None)],
		)
		self.assertEqual(rows[2]["custom_tinting_job"], "J1")

	def test_total_allocated_qty_is_the_cart_qty_even_when_stock_is_short(self):
		rows = self.lines()
		got = self.allocate(rows, store_first=True, stock={"TOKO": 1, "GUDANG": 1})
		self.assertEqual(sum(qty for _, qty in got), 5)

	def test_check_allocation_sums_lines_per_item_and_warehouse(self):
		rows = self.lines()
		self.allocate(rows, store_first=True)
		check_allocation(rows, [["SABUN", "TOKO", 2], ["SABUN", "GUDANG", 3]])
		with self.assertRaises(split_invoice.frappe.ValidationError):
			check_allocation(rows, [["SABUN", "TOKO", 2], ["SABUN", "GUDANG", 2]])


class TestCheckAllocation(unittest.TestCase):
	rows = (
		{"item_code": "SABUN", "qty": 2, "conversion_factor": 1, "warehouse": "TOKO"},
		{"item_code": "SABUN", "qty": 1, "conversion_factor": 1, "warehouse": "GUDANG"},
		{"item_code": "TINTA", "qty": 1, "warehouse": "TOKO", "custom_addon_parent_key": "k"},
	)

	def test_same_split_as_the_cart_passes(self):
		check_allocation(self.rows, [["SABUN", "TOKO", 2], ["SABUN", "GUDANG", 1]])

	def test_split_the_cart_did_not_show_is_refused(self):
		with self.assertRaises(split_invoice.frappe.ValidationError):
			check_allocation(self.rows, [["SABUN", "GUDANG", 3]])


if __name__ == "__main__":
	unittest.main()


GROUPS = [{"company": "PT"}, {"company": "CV"}]


def entry(company, amount, **extra):
	return {"id": 1, "company": company, "mode": "BCA", "amount": amount, **extra}


def explicit(entries, totals, other=()):
	invoice = {
		"payments": [
			*(
				{"mode_of_payment": mode, "amount": sum(e["amount"] for e in entries if e["mode"] == mode), "type": "Bank"}
				for mode in dict.fromkeys(e["mode"] for e in entries)
			),
			*({"mode_of_payment": "Cash", "amount": a, "type": "Cash"} for a in other),
		],
		"nextend_transfer_per_tujuan": json.dumps(entries),
	}
	info = split_invoice._explicit_transfers(invoice, GROUPS, totals)
	with mock.patch.object(split_invoice, "_cash_mode", return_value="Cash"):
		return info, split_invoice._explicit_payments(invoice, GROUPS, totals, info, 0)


class TestExplicitTransfers(unittest.TestCase):
	def test_each_company_is_paid_by_its_own_transfer(self):
		info, rows = explicit([entry("PT", 1_665_000), entry("CV", 335_000, id=2)], [1_665_000, 335_000])
		self.assertEqual([r[0]["amount"] for r in rows], [1_665_000, 335_000])
		self.assertEqual(info["pairs"], [])

	def test_two_transfers_to_one_account_stay_two_entries_but_one_payment_row(self):
		info, rows = explicit([entry("PT", 1_000_000), entry("PT", 665_000, id=2)], [1_665_000, 0])
		self.assertEqual(len(rows[0]), 1)
		self.assertEqual(rows[0][0]["amount"], 1_665_000)
		self.assertEqual(len(info["entries"]), 2)

	def test_transfer_excess_is_change_paid_as_cash_into_the_other_invoice(self):
		info, rows = explicit([entry("PT", 2_000_000)], [1_665_000, 335_000])
		self.assertEqual(info["pairs"], [])
		self.assertEqual(info["pindah"], [{"from": "PT", "to": "CV", "amount": 335_000}])
		self.assertEqual(rows[1], [{"mode_of_payment": "Cash", "amount": 335_000, "type": "Cash"}])
		self.assertEqual(info["kembalian"], [335_000, 0])
		self.assertEqual(info["entries"][0]["pindah"], {"company": "CV", "amount": 335_000})
		self.assertEqual(info["entries"][0]["bagian"], [
			{"company": "PT", "amount": 1_665_000}, {"company": "CV", "amount": 335_000, "tunai": 1}
		])

	def test_cash_pays_cv_first_and_the_excess_stays_as_leftover(self):
		info, rows = explicit([entry("PT", 1_700_000)], [1_665_000, 335_000], other=[335_000])
		self.assertEqual(info["pindah"], [])
		self.assertEqual(info["leftover"], [35_000, 0])

	def test_example_whole_excess_moves_and_the_leftover_belongs_to_the_receiving_company(self):
		info, rows = explicit([entry("PT", 400_000, kembalian_tunai=True)], [200_000, 50_000])
		self.assertEqual(info["kembalian"], [200_000, 150_000])
		self.assertEqual(info["leftover"], [0, 150_000])
		self.assertEqual(info["saldo"], [0, 0])
		self.assertEqual(rows[1][0]["amount"], 200_000)

	def test_unticked_leftover_is_cash_change_in_the_receiving_company(self):
		info, _ = explicit([entry("PT", 400_000)], [200_000, 50_000])
		self.assertEqual(info["kembalian"], [200_000, 150_000])
		self.assertEqual(info["saldo"], [0, 0])
		self.assertTrue(info["entries"][0]["kembalian_tunai"])

	def test_exact_amount_needs_no_toggle(self):
		info, _ = explicit([entry("PT", 250_000)], [200_000, 50_000])
		self.assertEqual((info["kembalian"], info["saldo"]), ([50_000, 0], [0, 0]))

	def test_cv_account_excess_pays_pt_in_cash_and_the_leftover_is_pt_cash_change(self):
		info, rows = explicit([entry("CV", 400_000)], [200_000, 50_000])
		self.assertEqual(info["pindah"], [{"from": "CV", "to": "PT", "amount": 350_000}])
		self.assertEqual(info["saldo"], [0, 0])
		self.assertEqual(info["kembalian"], [150_000, 350_000])

	def test_any_non_cash_mode_follows_the_same_rule(self):
		info, rows = explicit(
			[entry("PT", 150_000), entry("CV", 150_000, id=2, mode="QRIS", kembalian_tunai=True)],
			[200_000, 50_000],
		)
		self.assertEqual(info["pindah"], [{"from": "CV", "to": "PT", "amount": 100_000}])
		self.assertEqual(info["kembalian"], [50_000, 100_000])

	def test_both_companies_with_excess_give_their_own_change(self):
		info, _ = explicit(
			[entry("PT", 300_000, kembalian_tunai=True), entry("CV", 80_000, id=2, mode="QRIS", kembalian_tunai=True)],
			[200_000, 50_000],
		)
		self.assertEqual(info["pindah"], [])
		self.assertEqual(info["kembalian"], [100_000, 30_000])

	def test_company_outside_the_sale_is_refused(self):
		with self.assertRaises(split_invoice.frappe.ValidationError):
			explicit([entry("XX", 100)], [100, 100])

	def test_transfers_must_add_up_to_the_payment_row(self):
		invoice = {
			"payments": [{"mode_of_payment": "BCA", "amount": 500}],
			"nextend_transfer_per_tujuan": json.dumps([entry("PT", 1000)]),
		}
		info = split_invoice._explicit_transfers(invoice, GROUPS, [1000, 0])
		with self.assertRaises(split_invoice.frappe.ValidationError):
			split_invoice._explicit_payments(invoice, GROUPS, [1000, 0], info, 0)

	def test_the_older_per_mode_payload_is_not_explicit(self):
		invoice = {"nextend_transfer_per_tujuan": json.dumps({"PT": {"BCA": {}}})}
		self.assertIsNone(split_invoice._explicit_transfers(invoice, GROUPS, [1, 1]))


class TestAllocateCredit(unittest.TestCase):
	def credit(self, rows, totals):
		return split_invoice._allocate_credit({"customer_credit_dict": rows}, {}, GROUPS, totals)

	def row(self, origin, company, amount):
		return {"type": "Invoice", "credit_origin": origin, "company": company, "credit_to_redeem": amount}

	def test_own_company_credit_pays_its_own_invoice_first(self):
		out = self.credit([self.row("R-PT", "PT", 100), self.row("R-CV", "CV", 50)], [1000, 500])
		self.assertEqual([[r["credit_origin"] for r in rows] for rows in out], [["R-PT"], ["R-CV"]])

	def test_other_company_credit_pays_what_is_left(self):
		out = self.credit([self.row("R-CV", "CV", 700)], [300, 1000])
		self.assertEqual(out[1], [{"type": "Invoice", "credit_origin": "R-CV", "credit_to_redeem": 700}])
		self.assertEqual(out[0], [])

	def test_credit_spills_over_to_the_other_invoice(self):
		out = self.credit([self.row("R-CV", "CV", 700)], [300, 400])
		self.assertEqual([sum(r["credit_to_redeem"] for r in rows) for rows in out], [300, 400])

	def test_credit_never_exceeds_the_sale(self):
		with self.assertRaises(split_invoice.frappe.ValidationError):
			self.credit([self.row("R-CV", "CV", 900)], [300, 400])

	def test_no_credit_means_no_rows(self):
		self.assertEqual(self.credit([], [100, 100]), [[], []])


class TestScenarioGaps(unittest.TestCase):
	"""Scenario report gaps: D7, C8, B1, B6."""

	plan: ClassVar[dict] = {"groups": [{"company": "PT"}, {"company": "CV"}]}

	def test_d7_return_of_a_split_sale_is_refused(self):
		with (
			patch.object(split_invoice.frappe, "get_hooks", return_value=[]),
			self.assertRaises(split_invoice.frappe.ValidationError),
		):
			split_invoice._validate_split_sale({"customer": "C", "payments": []}, {"is_return": 1}, self.plan)

	def test_c8_cod_split_may_leave_with_nothing_paid(self):
		invoice = {"customer": "C", "payments": [], "nextend_dikirim": 1, "nextend_bayar_di_tempat": 1}
		with patch.object(split_invoice.frappe, "get_hooks", return_value=[]):
			self.assertFalse(split_invoice._validate_split_sale(invoice, {}, self.plan))

	def test_c8_delivery_without_cod_still_has_to_be_paid(self):
		invoice = {"customer": "C", "grand_total": 1000, "payments": [], "nextend_dikirim": 1}
		with (
			patch.object(split_invoice.frappe, "get_hooks", return_value=[]),
			self.assertRaises(split_invoice.frappe.ValidationError),
		):
			split_invoice._validate_split_sale(invoice, {}, self.plan)

	def test_b1_basket_discount_is_shared_by_invoice_net_and_adds_up(self):
		shares = split_invoice._prorate(100_000, [1_665_000, 335_000])
		self.assertEqual(sum(shares), 100_000)
		self.assertEqual(shares, [83_250.0, 16_750.0])

	def test_b6_rounding_remainder_stays_on_the_first_invoice(self):
		shares = split_invoice._prorate(100, [1, 1, 1])
		self.assertEqual(shares, [33.34, 33.33, 33.33])
		self.assertEqual(round(sum(shares), 2), 100)


class TestSubmitSplitSaleScenarios(unittest.TestCase):
	"""A3, A11, B2, B3: ``submit_split_sale`` end to end with the invoice API stubbed.

	``update_invoice`` and ``submit_invoice`` are replaced by fakes that keep what
	they were given, so the tests see the per-company payloads, the shared
	discount, the coupon and the payment rows without a database.
	"""

	def setUp(self):
		self.drafts = []
		self.docs = {}
		self.submitted = []
		self.accounts_for = []

		def update_invoice(raw):
			payload = json.loads(raw)
			net = sum(row["qty"] * row["rate"] for row in payload["items"])
			name = f"SINV-{len(self.drafts) + 1}"
			self.drafts.append(payload)
			self.docs[name] = SimpleNamespace(
				name=name, company=payload["company"], payments=[], flags=SimpleNamespace(),
				set=lambda key, value, _name=name: setattr(self.docs[_name], key, value),
				save=lambda: None,
			)
			grand_total = round(net - payload["discount_amount"], 2)
			return {"name": name, "grand_total": grand_total, "rounded_total": grand_total}

		def submit_invoice(invoice, data):
			self.submitted.append((invoice, data))
			return {"name": invoice["name"]}

		def set_payment_accounts(payments, company):
			self.accounts_for.append(company)

		patches = [
			patch.object(split_invoice.frappe, "get_hooks", return_value=[]),
			patch.object(split_invoice.frappe, "get_all", return_value=[]),
			patch.object(
				split_invoice.frappe, "get_doc", side_effect=lambda doctype, name: self.docs[name]
			),
			patch("pos_next.api.invoices.update_invoice", side_effect=update_invoice),
			patch("pos_next.api.invoices.submit_invoice", side_effect=submit_invoice),
			patch("pos_next.api.invoices._set_payment_accounts", side_effect=set_payment_accounts),
		]
		for each in patches:
			each.start()
			self.addCleanup(each.stop)

	def sale(self, plan, **extra):
		invoice = {"customer": "C", "pos_profile": "PROFIL-PT", "payments": []}
		invoice.update(extra)
		return split_invoice.submit_split_sale(invoice, {}, plan)

	@staticmethod
	def group(company, qty, rate):
		return {"company": company, "items": [{"item_code": company, "qty": qty, "rate": rate}]}

	def paid(self, index):
		return sum(p["amount"] for p in self.submitted[index][0]["payments"])

	def test_a3_cashier_of_pt_with_only_cv_stock_gets_one_cv_invoice(self):
		profile = SimpleNamespace(company="PT", warehouse="GUDANG-PT")
		rows = [{"item_code": "KUAS", "warehouse": "GUDANG-CV", "qty": 1, "rate": 50_000}]
		with (
			patch.object(split_invoice.frappe, "get_cached_doc", return_value=profile),
			patch.object(split_invoice.frappe, "get_all", return_value=[("GUDANG-CV", "CV")]),
			patch.object(split_invoice, "_allocate_rows"),
		):
			plan = split_invoice.plan_sale({"pos_profile": "PROFIL-PT", "items": rows})
		self.assertEqual([group["company"] for group in plan["groups"]], ["CV"])
		self.assertTrue(plan["split"])

		result = self.sale(plan, payments=[{"mode_of_payment": "Cash", "amount": 50_000}])

		# The one invoice is made for CV; its accounts come from CV, not the PT profile.
		self.assertEqual([draft["company"] for draft in self.drafts], ["CV"])
		self.assertEqual(self.accounts_for, ["CV"])
		self.assertEqual(self.paid(0), 50_000)
		self.assertEqual(result["invoices"], [{"name": "SINV-1", "company": "CV"}])

	def test_b2_promo_discount_reached_only_by_combined_total_is_shared_and_exact(self):
		# Minimum spend of 300.000 is met only by PT 200.000 + CV 100.000 together.
		plan = {"groups": [self.group("PT", 2, 100_000), self.group("CV", 1, 100_000)]}
		self.sale(plan, discount_amount=30_000, payments=[{"mode_of_payment": "Cash", "amount": 270_000}])

		discounts = [draft["discount_amount"] for draft in self.drafts]
		self.assertEqual(discounts, [20_000, 10_000])
		self.assertEqual(sum(discounts), 30_000)
		self.assertEqual(sum(self.docs[name].company == "PT" for name in self.docs), 1)

	def test_cod_split_marks_only_the_child_still_unpaid(self):
		plan = {"groups": [self.group("PT", 1, 100_000), self.group("CV", 1, 100_000)]}
		with patch("frappe.utils.data.rounded", side_effect=lambda value, precision, *args: round(value, precision)):
			self.sale(plan, nextend_dikirim=1, nextend_bayar_di_tempat=1,
				payments=[{"mode_of_payment": "Cash", "amount": 100_000}])
		self.assertEqual([self.docs[name].nextend_bayar_di_tempat for name in self.docs], [1, 0])

	def test_cod_split_fully_paid_is_refused(self):
		plan = {"groups": [self.group("PT", 1, 100_000), self.group("CV", 1, 100_000)]}
		with patch("frappe.utils.data.rounded", side_effect=lambda value, precision, *args: round(value, precision)), self.assertRaisesRegex(split_invoice.frappe.ValidationError, "Nota sudah lunas"):
			self.sale(plan, nextend_dikirim=1, nextend_bayar_di_tempat=1,
				payments=[{"mode_of_payment": "Cash", "amount": 200_000}])

	def test_b3_coupon_stays_on_primary_invoice_and_discount_adds_up(self):
		plan = {
			"groups": [self.group("PT", 1, 100_000), self.group("CV", 1, 100_000), self.group("X", 1, 100_000)]
		}
		self.sale(
			plan,
			coupon_code="HEMAT10",
			discount_amount=10_000,
			payments=[{"mode_of_payment": "Cash", "amount": 290_000}],
		)

		self.assertEqual(self.drafts[0]["coupon_code"], "HEMAT10")
		self.assertTrue(all("coupon_code" not in draft for draft in self.drafts[1:]))
		self.assertEqual([invoice.get("coupon_code") for invoice, _ in self.submitted], ["HEMAT10", None, None])
		discounts = [draft["discount_amount"] for draft in self.drafts]
		self.assertEqual(discounts, [3_333.34, 3_333.33, 3_333.33])
		self.assertEqual(round(sum(discounts), 2), 10_000)

	def test_a11_three_companies_make_three_invoices_exact_change_on_primary(self):
		items = [
			{"item_code": "CAT", "warehouse": "W-PT", "qty": 2, "rate": 100_000},
			{"item_code": "KUAS", "warehouse": "W-CV", "qty": 1, "rate": 50_000},
			{"item_code": "ROLL", "warehouse": "W-X", "qty": 3, "rate": 30_000},
		]
		profile = SimpleNamespace(company="PT", warehouse="W-PT")
		companies = [("W-PT", "PT"), ("W-CV", "CV"), ("W-X", "X")]
		with (
			patch.object(split_invoice.frappe, "get_cached_doc", return_value=profile),
			patch.object(split_invoice.frappe, "get_all", return_value=companies),
			patch.object(split_invoice, "_allocate_rows"),
		):
			plan = split_invoice.plan_sale({"pos_profile": "P", "items": items})
		self.assertEqual([group["company"] for group in plan["groups"]], ["PT", "CV", "X"])

		# Basket 340.000 - 29.000 = 311.000; customer hands over 400.000, change 89.000.
		self.sale(
			plan,
			discount_amount=29_000,
			change_amount=89_000,
			payments=[{"mode_of_payment": "Cash", "amount": 400_000}],
		)

		discounts = [draft["discount_amount"] for draft in self.drafts]
		self.assertEqual(round(sum(discounts), 2), 29_000)
		totals = [
			round(200_000 - discounts[0], 2),
			round(50_000 - discounts[1], 2),
			round(90_000 - discounts[2], 2),
		]
		# The other two invoices are paid exactly; the primary takes the rest, change included.
		self.assertEqual([self.paid(1), self.paid(2)], [totals[1], totals[2]])
		self.assertEqual(self.paid(0), round(400_000 - totals[1] - totals[2], 2))
		self.assertEqual(self.submitted[0][1]["change_amount"], 89_000)
		self.assertTrue(all("change_amount" not in data for _, data in self.submitted[1:]))
