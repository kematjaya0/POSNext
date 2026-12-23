import unittest
from unittest.mock import Mock, patch

import frappe

from pos_next.api import printing


class TestPrintPolicy(unittest.TestCase):
	def test_resolves_hook_from_permission_checked_saved_document(self):
		doc = Mock()
		policy = {"print_format": "Wide Invoice", "browser_only": True}
		hook = Mock(return_value=policy)
		with (
			patch.object(frappe, "get_doc", return_value=doc) as get_doc,
			patch.object(frappe, "get_hooks", return_value=["app.print_policy"]),
			patch.object(frappe, "get_attr", return_value=hook),
		):
			self.assertEqual(printing.get_print_policy("Sales Invoice", "INV-1"), policy)
			get_doc.assert_called_once_with("Sales Invoice", "INV-1")
			doc.check_permission.assert_called_once_with("print")
			hook.assert_called_once_with(doc)

	def test_unauthorized_invoice_never_reaches_policy_hook(self):
		doc = Mock()
		doc.check_permission.side_effect = frappe.PermissionError
		with patch.object(frappe, "get_doc", return_value=doc), patch.object(frappe, "get_hooks") as hooks:
			with self.assertRaises(frappe.PermissionError):
				printing.get_print_policy("Sales Invoice", "INV-OTHER")
			hooks.assert_not_called()

	def test_no_hook_preserves_normal_pos_printing(self):
		with patch.object(frappe, "get_doc"), patch.object(frappe, "get_hooks", return_value=[]):
			self.assertEqual(printing.get_print_policy("Sales Order", "SO-1"), {})
