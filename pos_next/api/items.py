# Copyright (c) 2024, POS Next and contributors
# For license information, please see license.txt

import json
from collections import defaultdict

import frappe
from erpnext.stock.doctype.batch.batch import get_batch_qty
from erpnext.stock.get_item_details import get_item_details as erpnext_get_item_details
from frappe import _
from frappe.query_builder import DocType
from frappe.query_builder import functions as fn
from frappe.query_builder.functions import IfNull
from frappe.utils import cint, flt, getdate, nowdate

from pos_next.api.utilities import get_selling_price_list

# Item group tree resolution is shared with the promotion engine, which matches
# Pricing Rule item_groups rows against cart lines by lineage.
from pos_next.promotions.scope import (
	get_item_group_with_descendants as _get_item_group_with_descendants,
)
from pos_next.services.item_search import build_search

ITEM_RESULT_FIELDS = [
	"name as item_code",
	"item_name",
	"description",
	"stock_uom",
	"image",
	"is_stock_item",
	"has_batch_no",
	"has_serial_no",
	"item_group",
	"brand",
	"has_variants",
	"variant_of",
	"disabled",
]

ITEM_RESULT_COLUMNS = ",\n\t".join(ITEM_RESULT_FIELDS)


def _get_item_price_transaction_date(transaction_date=None):
	return getdate(transaction_date or nowdate())


def _item_price_validity_conditions(ItemPrice, transaction_date=None):
	"""Match ERPNext get_item_price: only prices valid on transaction_date."""
	date = _get_item_price_transaction_date(transaction_date)
	return (IfNull(ItemPrice.valid_from, "2000-01-01") <= date) & (
		IfNull(ItemPrice.valid_upto, "2500-12-31") >= date
	)


def _fetch_uom_prices_map(item_codes, price_list, transaction_date=None, selling=None):
	"""Batch-fetch UOM prices valid on transaction_date (latest valid_from wins per UOM)."""
	if not item_codes or not price_list:
		return {}

	ItemPrice = DocType("Item Price")
	query = (
		frappe.qb.from_(ItemPrice)
		.select(ItemPrice.item_code, ItemPrice.uom, ItemPrice.price_list_rate)
		.where(ItemPrice.item_code.isin(item_codes))
		.where(ItemPrice.price_list == price_list)
		.where(_item_price_validity_conditions(ItemPrice, transaction_date))
		.orderby(ItemPrice.item_code)
		.orderby(ItemPrice.valid_from, order=frappe.qb.desc)
		.orderby(ItemPrice.uom)
	)
	if selling:
		query = query.where(ItemPrice.selling == 1)

	uom_prices_map = {}
	for price in query.run(as_dict=True):
		item_prices = uom_prices_map.setdefault(price["item_code"], {})
		uom_key = price["uom"] or ""
		if uom_key not in item_prices:
			item_prices[uom_key] = price["price_list_rate"]
	return uom_prices_map


def _fetch_item_uom_prices(item_code, price_list, transaction_date=None):
	"""Fetch UOM prices for one item valid on transaction_date."""
	if not item_code or not price_list:
		return {}

	ItemPrice = DocType("Item Price")
	prices = (
		frappe.qb.from_(ItemPrice)
		.select(ItemPrice.uom, ItemPrice.price_list_rate)
		.where(ItemPrice.item_code == item_code)
		.where(ItemPrice.price_list == price_list)
		.where(_item_price_validity_conditions(ItemPrice, transaction_date))
		.orderby(ItemPrice.valid_from, order=frappe.qb.desc)
		.orderby(ItemPrice.uom)
		.run(as_dict=True)
	)
	uom_prices = {}
	for row in prices:
		uom_key = row["uom"] or ""
		if uom_key not in uom_prices:
			uom_prices[uom_key] = row["price_list_rate"]
	return uom_prices


def get_stock_locks(item_codes, warehouses):
	"""Stock held back from sale by other apps, as ``{(item_code, warehouse): qty}``.

	Apps register ``pos_next_stock_locks`` hooks - callables taking
	``(warehouses, item_codes)`` and returning that map (e.g. nextend's pending
	SPG orders). Subtracted from ``actual_qty`` wherever POS shows or
	validates stock, so a terminal can't sell what is already promised.
	"""
	locks = defaultdict(float)
	if not item_codes or not warehouses:
		return locks
	for method in frappe.get_hooks("pos_next_stock_locks"):
		for key, qty in (frappe.get_attr(method)(list(warehouses), list(item_codes)) or {}).items():
			locks[tuple(key)] += flt(qty)
	return locks


def _locked_qty(locks, item_code, warehouses):
	return sum(locks.get((item_code, warehouse), 0.0) for warehouse in warehouses)


def get_stock_availability(item_code, warehouse):
	"""Return total available quantity for an item in the given warehouse."""
	if not warehouse:
		return 0.0

	warehouses = [warehouse]
	if frappe.db.get_value("Warehouse", warehouse, "is_group"):
		# Include all child warehouses when a group warehouse is set
		warehouses = frappe.db.get_descendants("Warehouse", warehouse) or []

	Bin = DocType("Bin")
	result = (
		frappe.qb.from_(Bin)
		.select(fn.Sum(Bin.actual_qty).as_("actual_qty"))
		.where(Bin.item_code == item_code)
		.where(Bin.warehouse.isin(warehouses))
		.run(as_dict=True)
	)

	actual_qty = flt(result[0].actual_qty) if result and result[0].actual_qty else 0.0
	return actual_qty - _locked_qty(get_stock_locks([item_code], warehouses), item_code, warehouses)


def get_session_scope(pos_profile_doc):
	"""Warehouse tiers a POS session sells from: ``{native, branch, outside}``.

	Defined by nextend's Warehouse Group (``get_session_warehouses``). Without
	nextend the session is just POS Profile.warehouse (children included when
	it is a group warehouse), like stock POS.
	"""
	native = pos_profile_doc.warehouse
	uses_nextend = False
	try:
		from nextend.warehouse_group import get_session_warehouses

		scope = get_session_warehouses(pos_profile_doc.name)
		uses_nextend = True
	except ImportError:
		scope = {"native": native, "branch": [native] if native else [], "outside": []}

	if native and scope["branch"] == [native] and frappe.db.get_value("Warehouse", native, "is_group"):
		# A mapped Warehouse Group already defines the selling scope. Expanding
		# its warehouse tree again could bypass the app's Territory restriction.
		if not uses_nextend or not frappe.db.get_value("Warehouse", native, "warehouse_group"):
			scope["branch"] = frappe.db.get_descendants("Warehouse", native) or [native]
	return scope


@frappe.whitelist()
def get_session_warehouses(pos_profile):
	"""``get_session_scope`` for the frontend (filters realtime stock events).

	Adds ``company_by_warehouse`` (``{warehouse: {company, abbr}}`` for the
	branch) so the cart can preview how a sale splits per company.
	"""
	profile = frappe.get_cached_doc("POS Profile", pos_profile)
	scope = get_session_scope(profile)
	rows = frappe.get_all("Warehouse", filters={"name": ["in", scope["branch"]]}, fields=["name", "company"])
	# is_pkp (nextend): which company is the PT when a Sales Order down payment is split
	fields = ["name", "abbr"] + (["is_pkp"] if frappe.get_meta("Company").has_field("is_pkp") else [])
	companies = {
		row.name: row
		for row in frappe.get_all(
			"Company", filters={"name": ["in", list({row.company for row in rows})]}, fields=fields
		)
	}
	scope["company"] = profile.company
	scope["company_by_warehouse"] = {
		row.name: {
			"company": row.company,
			"abbr": (companies.get(row.company) or {}).get("abbr"),
			"is_pkp": cint((companies.get(row.company) or {}).get("is_pkp")),
		}
		for row in rows
	}
	return scope


def get_session_stock(item_codes, pos_profile_doc, with_order_company=True):
	"""Stock (stock UOM, locks deducted) of `item_codes` across a POS session.

	Returns ``{item_code: {actual_qty, stock_by_warehouse, stock_by_company,
	outside_qty}}``: ``actual_qty`` is the branch total the cashier sells from,
	split per branch warehouse (in tier order) and per company abbr (native
	company first);
	``outside_qty`` is what the branch companies hold in their other
	warehouses, which the cashier may only pick by hand (``outside_by_warehouse``
	holds the positive part of it per warehouse).
	"""
	scope = get_session_scope(pos_profile_doc)
	warehouses = scope["branch"] + scope["outside"]
	if not item_codes or not warehouses:
		return {}

	company_by_warehouse = dict(
		frappe.get_all(
			"Warehouse", filters={"name": ["in", scope["branch"]]}, fields=["name", "company"], as_list=True
		)
	)
	abbr_by_company = dict(
		frappe.get_all(
			"Company",
			filters={"name": ["in", list(set(company_by_warehouse.values()))]},
			fields=["name", "abbr"],
			as_list=True,
		)
	)
	abbr_by_warehouse = {wh: abbr_by_company.get(company) for wh, company in company_by_warehouse.items()}
	company_order = list(dict.fromkeys(abbr_by_warehouse.get(wh) for wh in scope["branch"]))

	Bin = DocType("Bin")
	rows = (
		frappe.qb.from_(Bin)
		.select(Bin.item_code, Bin.warehouse, Bin.actual_qty)
		.where(Bin.item_code.isin(list(item_codes)))
		.where(Bin.warehouse.isin(warehouses))
		.run(as_dict=True)
	)
	locks = get_stock_locks(item_codes, warehouses)
	branch = set(scope["branch"])

	stock = {}
	for row in rows:
		qty = flt(row.actual_qty) - locks.get((row.item_code, row.warehouse), 0.0)
		entry = stock.setdefault(
			row.item_code,
			{
				"actual_qty": 0.0,
				# Tier order (native first) - the POS picks its default warehouse from it
				"stock_by_warehouse": dict.fromkeys(scope["branch"], 0.0),
				"stock_by_company": dict.fromkeys(company_order, 0.0),
				"outside_qty": 0.0,
				"outside_by_warehouse": {},
			},
		)
		if row.warehouse in branch:
			entry["actual_qty"] += qty
			entry["stock_by_warehouse"][row.warehouse] = qty
			entry["stock_by_company"][abbr_by_warehouse.get(row.warehouse)] += qty
		elif qty > 0:
			entry["outside_qty"] += qty
			entry["outside_by_warehouse"][row.warehouse] = qty
	if with_order_company:
		_set_order_company(stock, item_codes, scope["branch"], company_order)
	return stock


def _set_order_company(stock, item_codes, branch, company_order):
	"""``order_company``: where a Sales Order books qty the branch cannot cover
	(hook ``pos_next_order_company``), so the cart previews an order offline
	the way the server plans it. Items without a Bin get an empty entry."""
	hooks = frappe.get_hooks("pos_next_order_company")
	if not hooks:
		return
	companies = frappe.get_attr(hooks[-1])(list(item_codes)) or {}
	for item_code in item_codes:
		entry = stock.get(item_code)
		if entry is None:
			entry = stock[item_code] = {
				"actual_qty": 0.0,
				"stock_by_warehouse": dict.fromkeys(branch, 0.0),
				"stock_by_company": dict.fromkeys(company_order, 0.0),
				"outside_qty": 0.0,
				"outside_by_warehouse": {},
			}
		entry["order_company"] = companies.get(item_code)


def _apply_session_stock(item, session_stock):
	"""Set an item payload's stock fields from a `get_session_stock` result."""
	entry = session_stock.get(item["item_code"]) or {}
	item["actual_qty"] = entry.get("actual_qty", 0.0)
	item["stock_by_warehouse"] = entry.get("stock_by_warehouse", {})
	item["stock_by_company"] = entry.get("stock_by_company", {})
	item["outside_qty"] = entry.get("outside_qty", 0.0)
	item["outside_by_warehouse"] = entry.get("outside_by_warehouse", {})
	item["order_company"] = entry.get("order_company")


def _get_uom_conversion_factor(item_code, uom):
	"""Stock-uom-per-1-`uom` factor, 1.0 when `uom` is empty or is the item's own stock UOM."""
	if not uom:
		return 1.0

	stock_uom = frappe.db.get_value("Item", item_code, "stock_uom")
	if not stock_uom or uom == stock_uom:
		return 1.0

	factor = frappe.db.get_value(
		"UOM Conversion Detail", {"parent": item_code, "uom": uom}, "conversion_factor"
	)
	return flt(factor) if factor else 1.0


@frappe.whitelist()
def get_item_warehouse_stock(item_code, uom=None, pos_profile=None):
	"""Warehouses of the POS session + stock (converted to `uom`) for one item,
	for the add/edit item dialogs.

	Ordered by tier (see ``get_session_scope``): the native warehouse, the
	rest of the branch (Warehouse Group, any company), then the branch
	companies' warehouses outside it - which the dialog only lets the cashier
	pick when the branch's own stock falls short. POS Settings' own warehouse
	picker is untouched by this - it always stays locked to POS Profile.warehouse.
	"""
	if not item_code or not pos_profile:
		return []

	profile = frappe.get_cached_doc("POS Profile", pos_profile)
	if not profile.company or not profile.warehouse:
		return []

	scope = get_session_scope(profile)
	tier_by_warehouse = {wh: "outside" for wh in scope["outside"]}
	tier_by_warehouse.update({wh: "branch" for wh in scope["branch"]})
	tier_by_warehouse[scope["native"]] = "native"

	candidates = frappe.get_all(
		"Warehouse",
		filters={"name": ["in", list(tier_by_warehouse)], "is_group": 0},
		fields=["name", "warehouse_name", "company"],
	)
	if not candidates:
		return []

	company_abbr = dict(
		frappe.get_all(
			"Company",
			filters={"name": ["in", list({w.company for w in candidates})]},
			fields=["name", "abbr"],
			as_list=True,
		)
	)

	conversion_factor = _get_uom_conversion_factor(item_code, uom)
	whole_uom = cint(
		frappe.db.get_value(
			"UOM", uom or frappe.db.get_value("Item", item_code, "stock_uom"), "must_be_whole_number"
		)
	)

	Bin = DocType("Bin")
	stock_rows = (
		frappe.qb.from_(Bin)
		.select(Bin.warehouse, Bin.actual_qty)
		.where(Bin.item_code == item_code)
		.where(Bin.warehouse.isin([w.name for w in candidates]))
		.run(as_dict=True)
	)
	locks = get_stock_locks([item_code], [w.name for w in candidates])
	stock_by_warehouse = {
		row.warehouse: flt(row.actual_qty) - locks.get((item_code, row.warehouse), 0.0) for row in stock_rows
	}

	tier_order = {"native": 0, "branch": 1, "outside": 2}
	result = [
		{
			"warehouse": warehouse.name,
			"warehouse_name": warehouse.warehouse_name or warehouse.name,
			"company": warehouse.company,
			"company_abbr": company_abbr.get(warehouse.company),
			"tier": tier_by_warehouse[warehouse.name],
			"is_native_company": warehouse.company == profile.company,
			"stock_qty": flt(stock_by_warehouse.get(warehouse.name, 0.0) / conversion_factor),
			# The allocation takes whole units per warehouse (split_invoice._split_row)
			"whole_uom": whole_uom,
		}
		for warehouse in candidates
	]
	result.sort(key=lambda row: (tier_order[row["tier"]], row["warehouse_name"]))
	return result


def get_item_detail(item, doc=None, warehouse=None, price_list=None, company=None):
	"""
	Get comprehensive item details including batch/serial data, pricing, and stock information.

	This function enriches basic item data with real-time information needed for POS transactions:
	- Batch numbers with expiry dates (for batch-tracked items)
	- Serial numbers (for serial-tracked items)
	- Pricing with multi-currency support
	- UOM conversions
	- Stock availability
	- Item attributes (group, brand)

	Batch Tracking:
	===============
	For items with has_batch_no=1, returns all active batches with:
	- Available quantity per batch
	- Expiry dates (excludes expired batches)
	- Manufacturing dates
	- Only includes batches with qty > 0 and not disabled

	Serial Number Tracking:
	=======================
	For items with has_serial_no=1, returns all available serial numbers:
	- Only Active serial numbers
	- From specified warehouse only
	- Serial numbers are unique identifiers for individual units

	Multi-Currency Pricing:
	=======================
	Handles price lists in different currencies with automatic conversion:
	- Fetches exchange rates from price list currency to company currency
	- Applies conversion factors (plc_conversion_rate)
	- Falls back to 1:1 if exchange rate unavailable (with error logging)

	UOM (Unit of Measure) Handling:
	================================
	Returns all UOM conversions for the item:
	- Stock UOM (base unit)
	- Alternative UOMs with conversion factors
	- Example: Item sold in "Box" but stocked in "Pcs" (1 Box = 12 Pcs)

	Args:
		item (dict|str): Item data dict or JSON string with at least:
						 - item_code: Item identifier (required)
						 - has_batch_no: 1 if batch tracked
						 - has_serial_no: 1 if serial tracked
						 - qty: Quantity (default: 1)
		doc (frappe.Document, optional): Sales Invoice document for context
		warehouse (str, optional): Warehouse for stock/batch/serial lookup
		price_list (str, optional): Selling price list name
		company (str, optional): Company for currency conversion

	Returns:
		dict: Enriched item details containing:
			  - All ERPNext item_details (rate, tax, etc.)
			  - actual_qty: Stock available in warehouse
			  - batch_no_data: List of available batches with expiry dates
			  - serial_no_data: List of available serial numbers
			  - max_discount: Maximum discount allowed
			  - item_uoms: Alternative UOMs with conversion factors
			  - item_group, brand: For offer eligibility checking

	Example:
		>>> item = {"item_code": "LAPTOP-001", "has_serial_no": 1, "qty": 1}
		>>> details = get_item_detail(
		...     item=json.dumps(item),
		...     warehouse="Main Store",
		...     price_list="Standard Selling",
		...     company="My Company",
		... )
		>>> print(details["serial_no_data"])
		[{"serial_no": "SN001"}, {"serial_no": "SN002"}]

	Database Queries:
		- Batches: 1 query (only if has_batch_no=1)
		- Serial Numbers: 1 query (only if has_serial_no=1)
		- Item Details: 1 query via ERPNext's get_item_details
		- Stock: 1 query (only if is_stock_item=1)
		- UOMs: 1 query for conversion details
		Total: 2-5 queries depending on item type
	"""
	# Parse item data (accept both JSON string and dict)
	item = json.loads(item) if isinstance(item, str) else item
	today = nowdate()
	item_code = item.get("item_code")
	batch_no_data = []
	serial_no_data = []

	# ===========================================================================
	# BATCH TRACKING: Get available batches with expiry filtering
	# ===========================================================================
	# For batch-tracked items (e.g., medicines, perishables), return only:
	# 1. Batches with qty > 0 (available stock)
	# 2. Non-expired batches (expiry_date > today or no expiry)
	# 3. Enabled batches (disabled = 0)
	#
	# Sorted by: Expiry date (FIFO - First to Expire, First Out)
	#
	# Use Case: POS cashier selects batch when adding item to cart
	# Example: Medicine "ABC" has 3 batches:
	#   - Batch A: 50 qty, expires in 2 days → INCLUDED (sell first!)
	#   - Batch B: 100 qty, expires in 30 days → INCLUDED
	#   - Batch C: 20 qty, expired yesterday → EXCLUDED
	if warehouse and item.get("has_batch_no"):
		# Get all batches with available quantity for this item in warehouse
		batch_list = get_batch_qty(warehouse=warehouse, item_code=item_code)
		if batch_list:
			for batch in batch_list:
				# Filter 1: Only batches with available stock
				if batch.qty > 0 and batch.batch_no:
					# Fetch batch metadata (expiry, manufacturing dates, disabled status)
					batch_doc = frappe.get_cached_doc("Batch", batch.batch_no)

					# Filter 2: Exclude expired batches
					# Filter 3: Exclude disabled batches
					is_not_expired = str(batch_doc.expiry_date) > str(today) or batch_doc.expiry_date in [
						"",
						None,
					]
					is_enabled = batch_doc.disabled == 0

					if is_not_expired and is_enabled:
						batch_no_data.append(
							{
								"batch_no": batch.batch_no,
								"batch_qty": batch.qty,
								"expiry_date": batch_doc.expiry_date,
								"manufacturing_date": batch_doc.manufacturing_date,
							}
						)

	# ===========================================================================
	# SERIAL NUMBER TRACKING: Get available serial numbers
	# ===========================================================================
	# For serial-tracked items (e.g., laptops, phones), return only:
	# 1. Serial numbers with status = "Active" (not sold/scrapped)
	# 2. Serial numbers in the specified warehouse
	#
	# Serial numbers are unique identifiers for individual item units.
	# Each serial number can only be sold once.
	#
	# Use Case: POS cashier scans or selects serial number when selling
	# Example: Laptop "XYZ" has serial numbers:
	#   - SN001 (Active, Main Store) → INCLUDED
	#   - SN002 (Active, Main Store) → INCLUDED
	#   - SN003 (Delivered, Main Store) → EXCLUDED (already sold)
	#   - SN004 (Active, Branch Store) → EXCLUDED (different warehouse)
	if warehouse and item.get("has_serial_no"):
		serial_no_data = frappe.get_all(
			"Serial No",
			filters={
				"item_code": item_code,
				"status": "Active",  # Only available serial numbers
				"warehouse": warehouse,  # From specified warehouse only
			},
			fields=["name as serial_no"],
		)

	item["selling_price_list"] = price_list

	# Handle multi-currency
	if company:
		company_currency = frappe.db.get_value("Company", company, "default_currency")
		price_list_currency = company_currency
		if price_list:
			price_list_currency = (
				frappe.db.get_value("Price List", price_list, "currency") or company_currency
			)

		exchange_rate = 1
		if price_list_currency != company_currency:
			from erpnext.setup.utils import get_exchange_rate

			try:
				exchange_rate = get_exchange_rate(price_list_currency, company_currency, today)
			except Exception:
				frappe.log_error(
					f"Missing exchange rate from {price_list_currency} to {company_currency}", "POS Next"
				)

		item["price_list_currency"] = price_list_currency
		item["plc_conversion_rate"] = exchange_rate
		item["conversion_rate"] = exchange_rate

		if doc:
			doc.price_list_currency = price_list_currency
			doc.plc_conversion_rate = exchange_rate
			doc.conversion_rate = exchange_rate

	# Add company to the item args
	if company:
		item["company"] = company

	# Create a proper doc structure with company
	if not doc and company:
		doc = frappe._dict({"doctype": "Sales Invoice", "company": company})

	# Fetch all needed Item fields in a single query (performance optimization)
	item_data = (
		frappe.db.get_value(
			"Item", item_code, ["max_discount", "item_group", "brand", "stock_uom"], as_dict=True
		)
		or {}
	)

	# Prepare args dict for get_item_details - only include necessary fields
	args = frappe._dict(
		{
			"doctype": "Sales Invoice",
			"item_code": item.get("item_code"),
			"company": item.get("company"),
			"qty": item.get("qty", 1),
			"uom": item.get("uom"),  # Include UOM to fetch correct price list rate
			"selling_price_list": item.get("selling_price_list"),
			"price_list_currency": item.get("price_list_currency"),
			"plc_conversion_rate": item.get("plc_conversion_rate"),
			"conversion_rate": item.get("conversion_rate"),
		}
	)

	res = erpnext_get_item_details(args, doc)

	if item.get("is_stock_item") and warehouse:
		res["actual_qty"] = get_stock_availability(item_code, warehouse)

	res["max_discount"] = item_data.get("max_discount")
	res["batch_no_data"] = batch_no_data
	res["serial_no_data"] = serial_no_data
	res["item_group"] = item_data.get("item_group")
	res["brand"] = item_data.get("brand")

	# Add UOMs data
	uoms = frappe.get_all(
		"UOM Conversion Detail",
		filters={"parent": item_code},
		fields=["uom", "conversion_factor"],
	)

	# Add stock UOM if not already in uoms list
	stock_uom = item_data.get("stock_uom")
	if stock_uom and not any(u.get("uom") == stock_uom for u in uoms):
		uoms.append({"uom": stock_uom, "conversion_factor": 1.0})

	res["item_uoms"] = uoms

	return res


@frappe.whitelist()
def search_by_barcode(barcode, pos_profile):
	"""Search item by barcode"""
	try:
		# Parse pos_profile if it's a JSON string
		if isinstance(pos_profile, str):
			try:
				pos_profile = json.loads(pos_profile)
			except (json.JSONDecodeError, ValueError):
				pass  # It's already a plain string

		# Ensure pos_profile is a string (handle dict or string input)
		if isinstance(pos_profile, dict):
			pos_profile = pos_profile.get("name") or pos_profile.get("pos_profile")

		if not pos_profile:
			frappe.throw(_("POS Profile is required"))

		# Try to resolve weighted/priced barcodes if barcode_resolver is available
		resolved_barcode_data = None
		effective_barcode = barcode
		from pos_next.services.barcode import resolve_barcode

		resolved_barcode_data = resolve_barcode(barcode, pos_profile)
		if resolved_barcode_data and resolved_barcode_data.get("item_barcode"):
			effective_barcode = resolved_barcode_data["item_barcode"]

		# Search for item by barcode - also get UOM if barcode has specific UOM
		barcode_data = frappe.db.get_value(
			"Item Barcode", {"barcode": effective_barcode}, ["parent", "uom"], as_dict=True
		)

		if barcode_data:
			item_code = barcode_data.parent
			barcode_uom = barcode_data.uom
		else:
			# Try searching in item code field directly
			item_code = frappe.db.get_value("Item", {"name": effective_barcode})
			barcode_uom = None

		if not item_code:
			frappe.throw(_("Item with barcode {0} not found").format(barcode))

		# Get POS Profile details
		pos_profile_doc = frappe.get_cached_doc("POS Profile", pos_profile)

		# Validate POS Profile has required fields
		if not pos_profile_doc.warehouse:
			frappe.throw(_("Warehouse not set in POS Profile {0}").format(pos_profile))
		if not get_selling_price_list(pos_profile_doc):
			frappe.throw(_("Selling Price List not set in POS Profile {0}").format(pos_profile))
		if not pos_profile_doc.company:
			frappe.throw(_("Company not set in POS Profile {0}").format(pos_profile))

		# Get item doc
		item_doc = frappe.get_cached_doc("Item", item_code)

		# Check if item is allowed for sales
		if not item_doc.is_sales_item:
			frappe.throw(_("Item {0} is not allowed for sales").format(item_code))

		# A template cannot be sold (and has no sale details): the POS shows its variants instead
		if item_doc.has_variants:
			return {
				"item_code": item_code,
				"item_name": item_doc.item_name,
				"stock_uom": item_doc.stock_uom,
				"has_variants": 1,
			}

		# Prepare item dict for get_item_detail
		item = {
			"item_code": item_code,
			"has_batch_no": item_doc.has_batch_no or 0,
			"has_serial_no": item_doc.has_serial_no or 0,
			"is_stock_item": item_doc.is_stock_item or 0,
			"pos_profile": pos_profile,
		}

		# Include UOM from barcode if available
		if barcode_uom:
			item["uom"] = barcode_uom

		# Get item details
		item_details = get_item_detail(
			item=json.dumps(item),
			warehouse=pos_profile_doc.warehouse,
			price_list=get_selling_price_list(pos_profile_doc),
			company=pos_profile_doc.company,
		)

		# Ensure warehouse is set on the response (needed for cart/invoice)
		item_details["warehouse"] = pos_profile_doc.warehouse
		if item_doc.is_stock_item:
			_apply_session_stock(item_details, get_session_stock([item_code], pos_profile_doc))

		# Build uom_prices map (same pattern as get_items)
		uom_prices = _fetch_item_uom_prices(
			item_code,
			get_selling_price_list(pos_profile_doc),
		)

		item_details["uom_prices"] = uom_prices

		# Same shape as get_items: the stock UOM is not an "other" UOM, and the
		# barcode's UOM is preselected in the unit popup
		item_details["has_variants"] = 0
		item_details["item_uoms"] = [
			u for u in item_details.get("item_uoms") or [] if u.get("uom") != item_doc.stock_uom
		]
		if barcode_uom:
			item_details["uom"] = barcode_uom
			item_details["barcode_uoms"] = barcode_uom
		if item_doc.variant_of:
			item_details["variant_of"] = item_doc.variant_of
			item_details["attributes"] = {row.attribute: row.attribute_value for row in item_doc.attributes}

		# Apply resolved barcode data (weighted/priced) to the item details
		if resolved_barcode_data:
			from pos_next.services.barcode import compute_resolved_item_data

			resolved_item_data = compute_resolved_item_data(
				resolved_barcode_data,
				item=item_details,
			)
			if resolved_item_data:
				item_details.update(resolved_item_data)

		return item_details
	except Exception as e:
		frappe.log_error(frappe.get_traceback(), "Search by Barcode Error")
		frappe.throw(_("Error searching by barcode: {0}").format(str(e)))


@frappe.whitelist()
def get_item_stock(item_code, warehouse):
	"""Get real-time stock for item"""
	try:
		# Get both quantities in a single query (performance optimization)
		bin_data = (
			frappe.db.get_value(
				"Bin",
				{"item_code": item_code, "warehouse": warehouse},
				["actual_qty", "reserved_stock"],
				as_dict=True,
			)
			or {}
		)

		stock_qty = flt(bin_data.get("actual_qty", 0)) - _locked_qty(
			get_stock_locks([item_code], [warehouse]), item_code, [warehouse]
		)
		# Stock reserved for Sales Orders is already one of the stock locks.
		reserved_qty = flt(bin_data.get("reserved_stock", 0))

		return {
			"item_code": item_code,
			"warehouse": warehouse,
			"stock_qty": stock_qty,
			"reserved_qty": reserved_qty,
			"available_qty": stock_qty,
		}
	except Exception as e:
		frappe.log_error(frappe.get_traceback(), "Get Item Stock Error")
		frappe.throw(_("Error fetching item stock: {0}").format(str(e)))


@frappe.whitelist()
def get_batch_serial_details(item_code, warehouse):
	"""Get batch/serial number details"""
	try:
		# Get both flags in a single query (performance optimization)
		item_flags = (
			frappe.db.get_value("Item", item_code, ["has_batch_no", "has_serial_no"], as_dict=True) or {}
		)

		has_batch_no = item_flags.get("has_batch_no")
		has_serial_no = item_flags.get("has_serial_no")

		result = {
			"item_code": item_code,
			"has_batch_no": has_batch_no,
			"has_serial_no": has_serial_no,
			"batches": [],
			"serial_nos": [],
		}

		if has_batch_no:
			# Get available batches using Query Builder
			Batch = DocType("Batch")
			batches = (
				frappe.qb.from_(Batch)
				.select(Batch.name.as_("batch_no"), Batch.batch_qty.as_("qty"), Batch.expiry_date)
				.where(Batch.item == item_code)
				.where(Batch.batch_qty > 0)
				.orderby(Batch.expiry_date)
				.orderby(Batch.creation)
				.run(as_dict=True)
			)
			result["batches"] = batches

		if has_serial_no:
			# Get available serial numbers using Query Builder
			SerialNo = DocType("Serial No")
			serial_nos = (
				frappe.qb.from_(SerialNo)
				.select(SerialNo.name.as_("serial_no"), SerialNo.warehouse)
				.where(SerialNo.item_code == item_code)
				.where(SerialNo.warehouse == warehouse)
				.where(SerialNo.status == "Active")
				.orderby(SerialNo.creation)
				.run(as_dict=True)
			)
			result["serial_nos"] = serial_nos

		return result
	except Exception as e:
		frappe.log_error(frappe.get_traceback(), "Get Batch/Serial Details Error")
		frappe.throw(_("Error fetching batch/serial details: {0}").format(str(e)))


@frappe.whitelist()
def get_item_variants(template_item, pos_profile):
	"""Get all variants for a template item with prices and stock"""
	try:
		pos_profile_doc = frappe.get_cached_doc("POS Profile", pos_profile)

		# Get all variants of this template using Query Builder for Frappe 16 compatibility
		# Apply company filter: show variants for specific company + global variants (empty company)
		Item = DocType("Item")
		query = (
			frappe.qb.from_(Item)
			.select(
				Item.name.as_("item_code"),
				Item.item_name,
				Item.stock_uom,
				Item.image,
				Item.is_stock_item,
				Item.has_batch_no,
				Item.has_serial_no,
				Item.item_group,
				Item.brand,
				Item.variant_of,
			)
			.where(Item.variant_of == template_item)
			.where(Item.disabled == 0)
			.where(Item.is_sales_item == 1)
		)

		variants = query.run(as_dict=True)

		# If no variants found, return empty with helpful message
		if not variants:
			frappe.msgprint(
				_(f"No variants created for template item '{template_item}'. Please create variants first.")
			)
			return []

		# Get UOMs for all variants using Query Builder
		variant_codes = [v["item_code"] for v in variants]
		uom_map = {}
		if variant_codes:
			UOMConversion = DocType("UOM Conversion Detail")
			uoms = (
				frappe.qb.from_(UOMConversion)
				.select(UOMConversion.parent, UOMConversion.uom, UOMConversion.conversion_factor)
				.where(UOMConversion.parent.isin(variant_codes))
				.orderby(UOMConversion.parent)
				.orderby(UOMConversion.idx)
				.run(as_dict=True)
			)
			for uom in uoms:
				if uom["parent"] not in uom_map:
					uom_map[uom["parent"]] = []
				uom_map[uom["parent"]].append(
					{"uom": uom["uom"], "conversion_factor": uom["conversion_factor"]}
				)

		# Get all UOM-specific prices for variants (valid on today's date)
		uom_prices_map = _fetch_uom_prices_map(
			variant_codes,
			get_selling_price_list(pos_profile_doc),
		)

		# Get all variant attributes in a single query (performance optimization)
		attributes_map = {}
		if variant_codes:
			attributes = frappe.get_all(
				"Item Variant Attribute",
				filters={"parent": ["in", variant_codes]},
				fields=["parent", "attribute", "attribute_value"],
				order_by="idx",
			)
			for attr in attributes:
				if attr["parent"] not in attributes_map:
					attributes_map[attr["parent"]] = {}
				attributes_map[attr["parent"]][attr["attribute"]] = attr["attribute_value"]

		# Batch query stock for all variants at once using Query Builder
		session_stock = {}
		if variant_codes and pos_profile_doc.warehouse:
			session_stock = get_session_stock(variant_codes, pos_profile_doc)

		# Enrich each variant with attributes, price, stock, and UOMs
		for variant in variants:
			# Get variant attributes from preloaded map
			variant["attributes"] = attributes_map.get(variant["item_code"], {})

			# Get price from preloaded map (check stock UOM first, then any UOM)
			variant_prices = uom_prices_map.get(variant["item_code"], {})
			price = variant_prices.get(variant["stock_uom"])
			if not price and variant_prices:
				# Fallback to first available price if stock UOM price not found
				price = next(iter(variant_prices.values()), None)
			variant["rate"] = price or 0

			# Get stock from pre-loaded stock map (performance optimization)
			_apply_session_stock(variant, session_stock)

			# Add warehouse
			variant["warehouse"] = pos_profile_doc.warehouse

			# Add UOMs (exclude stock UOM to avoid duplicates)
			all_uoms = uom_map.get(variant["item_code"], [])
			variant["item_uoms"] = [uom for uom in all_uoms if uom["uom"] != variant["stock_uom"]]

			# Add UOM-specific prices
			variant["uom_prices"] = uom_prices_map.get(variant["item_code"], {})

		return variants
	except Exception as e:
		frappe.log_error(frappe.get_traceback(), "Get Item Variants Error")
		frappe.throw(_("Error fetching item variants: {0}").format(str(e)))


def _get_pos_profile_configured_brands(pos_profile):
	"""Get distinct brand names configured on the POS Profile (child table only).

	This is the single source of truth for profile-specific brand configuration and is
	used by both:

	- `_get_allowed_profile_brands` (to restrict item queries)
	- `get_brands` (to build the filter list shown in the UI)

	The function is cached per profile to avoid repeated DB hits across calls.
	"""
	cache_key = f"pos_profile_brands_raw:{pos_profile}"
	cached = frappe.cache().get_value(cache_key)
	if cached is not None:
		return cached

	POSBrandsDetail = DocType("POS Brands Detail")
	configured = (
		frappe.qb.from_(POSBrandsDetail)
		.select(POSBrandsDetail.brand)
		.distinct()
		.where(POSBrandsDetail.parent == pos_profile)
		.orderby(POSBrandsDetail.brand)
		.run(pluck="brand")
	)

	# Store even empty list so we only ever hit the DB once per profile per cache TTL
	frappe.cache().set_value(cache_key, configured, expires_in_sec=300)
	return configured or []


def _get_allowed_profile_brands(pos_profile):
	"""Return list of brands that should be enforced in item queries for this profile.

	Behaviour:
	- If the POS Profile has brands configured in the child table, return that list.
	- If no brands are configured, return an empty list so that item queries remain
	  unrestricted by brand (see `get_brands` for UI fallback behaviour).
	"""
	return _get_pos_profile_configured_brands(pos_profile)


def _get_pos_profile_allowed_item_groups(pos_profile_doc):
	"""Return the item groups (with descendants) authorised for a POS Profile.

	Empty list means the profile imposes no group restriction.
	"""
	cache_key = f"pos_profile_allowed_item_groups:{pos_profile_doc.name}"
	cached = frappe.cache().get_value(cache_key)
	if cached is not None:
		return cached

	result = list(
		dict.fromkeys(
			descendant_group
			for profile_group_row in pos_profile_doc.get("item_groups", [])
			for descendant_group in _get_item_group_with_descendants(profile_group_row.item_group)
		)
	)
	frappe.cache().set_value(cache_key, result, expires_in_sec=300)
	return result


READY_CHUNK = 2000


def get_ready_item_codes(pos_profile_doc):
	"""Items the POS item list shows as "Ready", other than services.

	A stock item is ready exactly when the POS does not grey it (``isStockEmpty``):
	``get_session_stock``'s ``actual_qty + outside_qty`` is above zero. A Product
	Bundle is ready when its components are available, a template when one of
	its sellable variants is ready.
	"""
	scope = get_session_scope(pos_profile_doc)
	warehouses = scope["branch"] + scope["outside"]
	bundles = set(frappe.get_all("Product Bundle", pluck="new_item_code"))
	ready = set()

	if warehouses:
		# Locks only take stock away: an item without a positive Bin cannot be ready
		Bin = DocType("Bin")
		Item = DocType("Item")
		candidates = (
			frappe.qb.from_(Bin)
			.inner_join(Item)
			.on(Item.name == Bin.item_code)
			.select(Bin.item_code)
			.distinct()
			.where(Bin.warehouse.isin(warehouses))
			.where(Bin.actual_qty > 0)
			.where(Item.disabled == 0)
			.where(Item.is_sales_item == 1)
			.where(Item.is_stock_item == 1)
			.where(Item.has_variants == 0)
		).run(pluck=True)
		for start in range(0, len(candidates), READY_CHUNK):
			chunk = candidates[start : start + READY_CHUNK]
			stock = get_session_stock(chunk, pos_profile_doc, with_order_company=False)
			ready.update(
				code for code, entry in stock.items() if entry["actual_qty"] + entry["outside_qty"] > 0
			)

	if bundles and pos_profile_doc.warehouse:
		availability = _calculate_bundle_availability_bulk(list(bundles), pos_profile_doc.warehouse)
		ready.update(code for code, qty in availability.items() if qty > 0)

	variants = frappe.get_all(
		"Item",
		filters={"variant_of": ["is", "set"], "disabled": 0, "is_sales_item": 1},
		fields=["name", "variant_of", "is_stock_item"],
	)
	ready.update(
		[
			row.variant_of
			for row in variants
			if row.name in ready or (not row.is_stock_item and row.name not in bundles)
		]
	)
	return ready


def _ready_condition(pos_profile_doc):
	"""SQL condition (over ``tabItem i``) and its params for ``only_ready``."""
	codes = sorted(get_ready_item_codes(pos_profile_doc))
	condition = (
		"(i.is_stock_item = 0 AND i.has_variants = 0 AND NOT EXISTS "
		"(SELECT 1 FROM `tabProduct Bundle` pb WHERE pb.new_item_code = i.name))"
	)
	if codes:
		condition = f"(({condition}) OR i.name IN ({', '.join(['%s'] * len(codes))}))"
	return condition, codes


def _build_item_base_conditions(
	pos_profile_doc,
	item_group=None,
	brand=None,
	exclude_variants=True,
	exclude_templates=False,
	hide_unavailable=False,
	warehouse=None,
	only_ready=False,
):
	"""Build base SQL conditions for POS item search with hierarchical item group support.

	Returns:
		tuple: (conditions, params, extra_joins)
			- conditions: list of WHERE clause strings
			- params: list of params in SQL order (JOIN params first, then WHERE params)
			- extra_joins: SQL JOIN string to insert before WHERE (empty string if none)
	"""
	conditions = [
		"i.disabled = 0",
		"i.is_sales_item = 1",
	]
	if exclude_variants:
		conditions.append("IFNULL(i.variant_of, '') = ''")
	if exclude_templates:
		conditions.append("i.has_variants = 0")

	where_params = []

	allowed_item_groups = _get_pos_profile_allowed_item_groups(pos_profile_doc)

	if item_group:
		# Intersect explicit request with profile scope so a caller cannot reach
		# items outside the profile's authorised groups.
		requested_groups = _get_item_group_with_descendants(item_group)
		if allowed_item_groups:
			allowed_set = set(allowed_item_groups)
			effective_groups = [g for g in requested_groups if g in allowed_set]
		else:
			effective_groups = requested_groups
	else:
		effective_groups = allowed_item_groups

	if effective_groups:
		placeholders = ", ".join(["%s"] * len(effective_groups))
		conditions.append(f"i.item_group IN ({placeholders})")
		where_params.extend(effective_groups)
	elif item_group:
		# Requested group is outside the profile's authorised scope → match nothing.
		conditions.append("i.item_group IN (NULL)")

	allowed_brands = _get_allowed_profile_brands(pos_profile_doc.name)
	if allowed_brands:
		placeholders = ", ".join(["%s"] * len(allowed_brands))
		conditions.append(f"i.brand IN ({placeholders})")
		where_params.extend(allowed_brands)

	if brand:
		conditions.append("i.brand = %s")
		where_params.append(brand)

	extra_joins = ""
	join_params = []

	if hide_unavailable and warehouse:
		# Available anywhere the session may sell from, outside tier included
		scope = get_session_scope(pos_profile_doc)
		warehouses = scope["branch"] + scope["outside"]

		wh_placeholders = ", ".join(["%s"] * len(warehouses))
		extra_joins = (
			f"LEFT JOIN `tabBin` bin ON bin.item_code = i.name AND bin.warehouse IN ({wh_placeholders})"
		)
		join_params.extend(warehouses)
		conditions.append("(i.is_stock_item = 0 OR i.has_variants = 1 OR bin.actual_qty > 0)")

	if only_ready:
		# In the query, before LIMIT: pages have no holes and the count agrees
		condition, ready_params = _ready_condition(pos_profile_doc)
		conditions.append(condition)
		where_params.extend(ready_params)

	# Merge: join params come before WHERE params to match SQL placeholder order
	return conditions, join_params + where_params, extra_joins


def _calculate_bundle_availability_bulk(bundle_codes, warehouse):
	"""
	Calculate Product Bundle availability in bulk with component-based calculation.

	This function determines how many complete bundles can be assembled based on
	available component stock. It uses available_qty (actual - reserved) to prevent
	overselling and supports group warehouses for hierarchical stock tracking.

	Product Bundle Availability Logic:
	=====================================
	A bundle's availability is limited by its MOST CONSTRAINED component.

	Example:
		Bundle: "Laptop Combo"
		Components:
			- Laptop (need 1) → available: 50 units → can make 50 bundles
			- Mouse (need 1) → available: 30 units → can make 30 bundles ← LIMITING
			- Keyboard (need 1) → available: 100 units → can make 100 bundles

		Result: Bundle availability = 30 (limited by Mouse stock)

	Stock Calculation:
	==================
	Uses AVAILABLE quantity (actual_qty - reserved_qty) instead of actual_qty
	to prevent overselling when items are reserved in other pending orders.

	Performance Optimization:
	=========================
	- Single bulk query for all bundle components
	- Single bulk query for all component stock levels
	- Handles multiple bundles simultaneously
	- Supports group warehouses (auto-expands to child warehouses)

	Group Warehouse Support:
	========================
	If warehouse is a group warehouse, automatically includes stock from all
	child warehouses in the calculation. This provides accurate availability
	across multiple storage locations.

	Args:
		bundle_codes (list): List of bundle item codes to check
		warehouse (str): Warehouse name (supports group warehouses)

	Returns:
		dict: Mapping of bundle_code -> available_quantity
			  Example: {"BUNDLE-001": 30, "BUNDLE-002": 15}
			  Returns empty dict if no bundles or warehouse not provided

	Example Usage:
		>>> bundles = ["LAPTOP-COMBO", "DESKTOP-BUNDLE"]
		>>> availability = _calculate_bundle_availability_bulk(bundles, "Stores - WH")
		>>> print(availability)
		{"LAPTOP-COMBO": 30, "DESKTOP-BUNDLE": 15}

	Database Queries:
		1. Fetch all bundle components (1 query for all bundles)
		2. Fetch stock for all components (1 query for all items)
		Total: 2 queries regardless of number of bundles

	Edge Cases:
		- No bundles: Returns {}
		- No warehouse: Returns {}
		- Component with 0 stock: Bundle availability = 0
		- Component not in stock table: Treated as 0 availability
		- Group warehouse with no children: Falls back to warehouse itself
	"""
	# ===========================================================================
	# GUARD CLAUSE: Validate inputs
	# ===========================================================================
	if not bundle_codes or not warehouse:
		return {}

	# ===========================================================================
	# STEP 1: Fetch Bundle Component Definitions
	# ===========================================================================
	# Query all bundle definitions and their components in a single query.
	# This is more efficient than querying each bundle separately.
	#
	# Example Result:
	# [
	#   {"bundle_code": "LAPTOP-COMBO", "component_code": "LAPTOP", "required_qty": 1},
	#   {"bundle_code": "LAPTOP-COMBO", "component_code": "MOUSE", "required_qty": 1},
	#   {"bundle_code": "LAPTOP-COMBO", "component_code": "KEYBOARD", "required_qty": 1}
	# ]
	pb = DocType("Product Bundle")
	pbi = DocType("Product Bundle Item")

	bundle_components = (
		frappe.qb.from_(pb)
		.inner_join(pbi)
		.on(pbi.parent == pb.name)
		.select(
			pb.new_item_code.as_("bundle_code"),
			pbi.item_code.as_("component_code"),
			pbi.qty.as_("required_qty"),
		)
		.where(pb.new_item_code.isin(bundle_codes))
		.run(as_dict=True)
	)

	if not bundle_components:
		# No bundle definitions found - items are not configured as bundles
		return {}

	# ===========================================================================
	# STEP 2: Extract Unique Component Codes
	# ===========================================================================
	# Get all unique component item codes needed across all bundles.
	# This allows us to fetch stock for all components in a single query.
	#
	# Example: {"LAPTOP", "MOUSE", "KEYBOARD", "MONITOR", "CABLE"}
	component_codes = list(set(c["component_code"] for c in bundle_components))

	# ===========================================================================
	# STEP 3: Resolve Warehouse Hierarchy (Group Warehouse Support)
	# ===========================================================================
	# If the warehouse is a group warehouse, expand to include all child warehouses.
	# This provides accurate stock availability across multiple storage locations.
	#
	# Example:
	#   Input: "Main Store" (group warehouse)
	#   Output: ["Main Store - A", "Main Store - B", "Main Store - C"]
	warehouses = [warehouse]
	if frappe.db.get_value("Warehouse", warehouse, "is_group"):
		child_warehouses = frappe.db.get_descendants("Warehouse", warehouse)
		# Fallback to original warehouse if no children found
		warehouses = child_warehouses or [warehouse]

	# ===========================================================================
	# STEP 4: Fetch Stock Availability for All Components (Bulk Query)
	# ===========================================================================
	# Query stock for all component items across all warehouses in ONE query.
	# Uses available_qty (actual - reserved) to prevent overselling.
	#
	# Performance: Single query handles all components regardless of count
	# Formula: available_qty = actual_qty - reserved_qty
	#
	# Example Result:
	# [
	#   {"item_code": "LAPTOP", "available_qty": 50.0},
	#   {"item_code": "MOUSE", "available_qty": 30.0},
	#   {"item_code": "KEYBOARD", "available_qty": 100.0}
	# ]
	bin = DocType("Bin")

	component_stock = (
		frappe.qb.from_(bin)
		.select(bin.item_code, fn.Coalesce(fn.Sum(bin.actual_qty - bin.reserved_qty), 0).as_("available_qty"))
		.where(bin.item_code.isin(component_codes))
		.where(bin.warehouse.isin(warehouses))
		.groupby(bin.item_code)
		.run(as_dict=True)
	)

	# Build fast lookup map: item_code -> available_qty
	# Components not in map are treated as having 0 stock
	component_stock_map = {row["item_code"]: flt(row["available_qty"]) for row in component_stock}

	# ===========================================================================
	# STEP 5: Calculate Bundle Availability (Limited by Most Constrained Component)
	# ===========================================================================
	# For each bundle, determine how many complete bundles can be made based on
	# component availability. The bundle quantity is limited by whichever
	# component can make the FEWEST bundles.
	#
	# Formula: possible_bundles = floor(available_qty / required_qty)
	# Final: bundle_qty = min(possible_bundles across all components)
	#
	# Example:
	#   LAPTOP-COMBO components:
	#     - LAPTOP (need 1): 50 available → 50 possible bundles
	#     - MOUSE (need 1): 30 available → 30 possible bundles ← LIMITING FACTOR
	#     - KEYBOARD (need 1): 100 available → 100 possible bundles
	#   Result: LAPTOP-COMBO availability = 30 (limited by MOUSE)
	bundle_availability = {}
	for comp in bundle_components:
		bundle_code = comp["bundle_code"]
		available = component_stock_map.get(comp["component_code"], 0)
		required = flt(comp["required_qty"])

		if required > 0:
			# Calculate how many bundles this component can supply
			possible = int(available / required)

			# Update bundle availability with minimum across all components
			if bundle_code not in bundle_availability:
				# First component for this bundle
				bundle_availability[bundle_code] = possible
			else:
				# Subsequent components - take minimum (most constrained)
				bundle_availability[bundle_code] = min(bundle_availability[bundle_code], possible)

	return bundle_availability


def _get_bundle_warehouse_availability_bulk(bundle_codes, warehouses):
	"""
	Calculate Product Bundle availability across multiple warehouses efficiently.

	Args:
		bundle_codes (list): List of bundle item codes
		warehouses (list): List of warehouse dicts with 'name' key

	Returns:
		dict: Nested mapping of bundle_code -> warehouse_name -> available_qty
			  Example: {
				  "BUNDLE-001": {"Warehouse A": 30, "Warehouse B": 15},
				  "BUNDLE-002": {"Warehouse A": 10}
			  }
	"""
	if not bundle_codes or not warehouses:
		return {}

	warehouse_names = [w["name"] if isinstance(w, dict) else w for w in warehouses]

	# ===========================================================================
	# Fetch Bundle Component Definitions (once for all bundles)
	# ===========================================================================
	pb = DocType("Product Bundle")
	pbi = DocType("Product Bundle Item")

	bundle_components = (
		frappe.qb.from_(pb)
		.inner_join(pbi)
		.on(pbi.parent == pb.name)
		.select(
			pb.new_item_code.as_("bundle_code"),
			pbi.item_code.as_("component_code"),
			pbi.qty.as_("required_qty"),
		)
		.where(pb.new_item_code.isin(bundle_codes))
		.run(as_dict=True)
	)

	if not bundle_components:
		return {}

	component_codes = list(set(c["component_code"] for c in bundle_components))
	warehouse_resolution_map = {}
	all_resolved_warehouses = set()

	for wh_name in warehouse_names:
		resolved = [wh_name]
		if frappe.db.get_value("Warehouse", wh_name, "is_group"):
			children = frappe.db.get_descendants("Warehouse", wh_name)
			if children:
				resolved = children
		warehouse_resolution_map[wh_name] = resolved
		all_resolved_warehouses.update(resolved)

	# ===========================================================================
	# Fetch Component Stock Across All Warehouses (single bulk query)
	# ===========================================================================
	bin = DocType("Bin")

	component_stock_data = (
		frappe.qb.from_(bin)
		.select(
			bin.item_code,
			bin.warehouse,
			fn.Coalesce(fn.Sum(bin.actual_qty - bin.reserved_qty), 0).as_("available_qty"),
		)
		.where(bin.item_code.isin(component_codes))
		.where(bin.warehouse.isin(list(all_resolved_warehouses)))
		.groupby(bin.item_code, bin.warehouse)
		.run(as_dict=True)
	)

	# Build lookup: (item_code, warehouse) -> available_qty
	# For group warehouses, sum stock from all child warehouses
	component_stock_map = defaultdict(lambda: defaultdict(float))
	for row in component_stock_data:
		component_stock_map[row["item_code"]][row["warehouse"]] = flt(row["available_qty"])

	# ===========================================================================
	# Calculate Bundle Availability Per Warehouse
	# ===========================================================================
	# For each bundle and each warehouse, calculate availability
	# Availability = min(floor(component_available / component_required)) across all components
	result = defaultdict(dict)

	# Group components by bundle (build once, reuse for all warehouses)
	bundles_map = defaultdict(list)
	for comp in bundle_components:
		bundles_map[comp["bundle_code"]].append(comp)

	# Calculate availability for each bundle in each warehouse
	for wh_name in warehouse_names:
		resolved_whs = warehouse_resolution_map[wh_name]

		for bundle_code, components in bundles_map.items():
			min_possible = None

			for comp in components:
				component_code = comp["component_code"]
				required_qty = flt(comp["required_qty"])

				if required_qty <= 0:
					continue

				# Sum stock across all resolved warehouses (for group warehouse support)
				total_available = sum(component_stock_map[component_code].get(wh, 0) for wh in resolved_whs)

				# Calculate how many bundles this component can supply
				possible = int(total_available / required_qty) if required_qty > 0 else 0

				# Track minimum (most constrained component)
				if min_possible is None:
					min_possible = possible
				else:
					min_possible = min(min_possible, possible)

			# Only include if bundle is available (min_possible > 0)
			if min_possible is not None and min_possible > 0:
				result[bundle_code][wh_name] = min_possible

	return dict(result)


def _add_template_barcodes(items):
	"""Give each variant its template's barcodes.

	Variant rows hide the template, so a device offline can only recognise a
	scanned template barcode through its variants.
	"""
	templates = {item["variant_of"] for item in items if item.get("variant_of")}
	if not templates:
		return
	barcodes = defaultdict(list)
	for row in frappe.get_all(
		"Item Barcode",
		filters={"parenttype": "Item", "parent": ["in", list(templates)]},
		fields=["parent", "barcode"],
	):
		barcodes[row.parent].append(row.barcode)
	for item in items:
		if item.get("variant_of") in barcodes:
			item["template_barcodes"] = barcodes[item["variant_of"]]


@frappe.whitelist()
def get_items(
	pos_profile,
	search_term=None,
	item_group=None,
	start=0,
	limit=20,
	include_variants=0,
	show_variants_as_items=0,
	brand=None,
	only_ready=0,
):
	"""Get items for POS with stock, price, and tax details.

	Filter behaviour:
	- You may filter by either ``item_group`` (with hierarchical descendants) OR ``brand``.
	- Providing BOTH ``item_group`` and ``brand`` in the same request is not allowed and will raise a validation error.
	  This matches the POS frontend behaviour where these filters are mutually exclusive.
	"""
	# Enforce the same mutual exclusivity as the frontend:
	# brand filter and item_group filter cannot be used together.
	if item_group and brand:
		frappe.throw(
			_("You can filter by either Item Group or Brand, not both at the same time."),
		)

	try:
		pos_profile_doc = frappe.get_cached_doc("POS Profile", pos_profile)

		# Try to resolve weighted/priced barcodes if barcode_resolver is available
		resolved_barcode_data = None
		effective_search_term = search_term
		if search_term and len(search_term.strip().split()) == 1:
			from pos_next.services.barcode import resolve_barcode

			resolved_barcode_data = resolve_barcode(search_term.strip(), pos_profile)
			if resolved_barcode_data and resolved_barcode_data.get("item_barcode"):
				# Use the extracted item barcode for searching
				effective_search_term = resolved_barcode_data["item_barcode"]

		# FILTERING LOGIC:
		# When show_variants_as_items=1: Variants shown directly in grid, templates excluded
		# When show_variants_as_items=0 (default): Templates shown, variants hidden from browse

		# Build base conditions
		show_variants_mode = int(show_variants_as_items)
		if show_variants_mode:
			exclude_variants = False
			exclude_templates = True
		else:
			exclude_variants = not int(include_variants)
			exclude_templates = False
		hide_unavailable = getattr(pos_profile_doc, "hide_unavailable_items", 0)
		conditions, params, extra_joins = _build_item_base_conditions(
			pos_profile_doc,
			item_group,
			brand,
			exclude_variants=exclude_variants,
			exclude_templates=exclude_templates,
			hide_unavailable=hide_unavailable,
			warehouse=pos_profile_doc.warehouse,
			only_ready=cint(only_ready),
		)

		# Build column list with table alias
		item_columns = ",\n\t".join([f"i.{col}" for col in ITEM_RESULT_FIELDS])
		# For GROUP BY, extract just the column name (before " as " if present)
		group_by_columns = ", ".join([f"i.{col.split(' as ')[0]}" for col in ITEM_RESULT_FIELDS])

		# Matching and ranking rules are shared with the device: pos_next.services.item_search
		if effective_search_term and effective_search_term.strip():
			condition, condition_params, order_by, score_params = build_search(effective_search_term)
			conditions.append(condition)
			params.extend(condition_params)
		else:
			# No search term - simple ordering
			score_params = []
			order_by = "i.item_name ASC"

		where_clause = " AND ".join(conditions)

		query = f"""
			SELECT {item_columns},
				GROUP_CONCAT(DISTINCT ib.barcode) as barcode,
				GROUP_CONCAT(DISTINCT ib.uom) as barcode_uoms
			FROM `tabItem` i
			LEFT JOIN `tabItem Barcode` ib ON ib.parent = i.name
			{extra_joins}
			WHERE {where_clause}
			GROUP BY {group_by_columns}
			ORDER BY {order_by}
			LIMIT %s OFFSET %s
		"""

		all_params = params + score_params + [int(limit), int(start)]
		items = frappe.db.sql(query, tuple(all_params), as_dict=1)

		# Prepare maps for enrichment
		item_codes = [item["item_code"] for item in items]
		conversion_map = defaultdict(dict)  # parent -> {uom: factor}
		uom_map = {}  # parent -> [ {uom, conversion_factor}, ... ]

		# UOM conversions (both list & map for quick lookup)
		if item_codes:
			conversions = frappe.get_all(
				"UOM Conversion Detail",
				filters={"parent": ["in", item_codes]},
				fields=["parent", "uom", "conversion_factor"],
			)
			for row in conversions:
				# build list
				uom_map.setdefault(row.parent, []).append(
					{"uom": row.uom, "conversion_factor": row.conversion_factor}
				)
				# build fast lookup
				if row.uom:
					conversion_map[row.parent][row.uom] = row.conversion_factor

		# UOM-specific prices - only rows valid for today (latest valid_from per UOM)
		uom_prices_map = _fetch_uom_prices_map(
			item_codes,
			get_selling_price_list(pos_profile_doc),
		)

		# Batch query stock for all items across the session's warehouses
		session_stock = {}
		if item_codes and pos_profile_doc.warehouse:
			stock_items = [item["item_code"] for item in items if item.get("is_stock_item")]
			session_stock = get_session_stock(stock_items, pos_profile_doc)

		# ===================================================================
		# PRODUCT BUNDLE AVAILABILITY: Calculate bundle stock (bulk optimized)
		# ===================================================================
		# Product Bundles are "virtual" items assembled from component items.
		# Unlike regular stock items, bundles don't have direct stock entries.
		# Instead, availability is calculated from component stock levels.
		#
		# Example:
		#   Bundle: "Office Starter Kit"
		#   Components:
		#     - Desk (need 1, have 10) → can make 10 bundles
		#     - Chair (need 2, have 15) → can make 7 bundles ← LIMITING
		#     - Lamp (need 1, have 20) → can make 20 bundles
		#   Result: Bundle availability = 7 (limited by chairs)
		#
		# Performance: Single bulk calculation for ALL bundles (not per-item)
		# This is done BEFORE the item enrichment loop for efficiency.
		bundle_availability_map = {}
		if item_codes and pos_profile_doc.warehouse:
			# Bulk calculate availability for all items (bundles auto-detected)
			bundle_availability_map = _calculate_bundle_availability_bulk(
				item_codes, pos_profile_doc.warehouse
			)
		elif item_codes and not pos_profile_doc.warehouse:
			# Warning: Bundles require warehouse for component stock lookup
			# Without warehouse, bundles will show as unavailable (qty = 0)
			has_bundles = frappe.db.exists("Product Bundle", {"new_item_code": ["in", item_codes]})
			if has_bundles:
				frappe.log_error(
					"POS Profile missing warehouse - Product Bundles will show as unavailable",
					"Bundle Availability Warning",
				)

		# Variant attributes (only when variants are included)
		attributes_map = {}
		if not exclude_variants:
			variant_codes = [item["item_code"] for item in items if item.get("variant_of")]
			if variant_codes:
				attributes = frappe.get_all(
					"Item Variant Attribute",
					filters={"parent": ["in", variant_codes]},
					fields=["parent", "attribute", "attribute_value"],
					order_by="idx",
				)
				for attr in attributes:
					attributes_map.setdefault(attr["parent"], {})[attr["attribute"]] = attr["attribute_value"]

		# Enrich items with price, stock, barcode, and UOM data
		for item in items:
			stock_uom = item.get("stock_uom")

			# Use pre-loaded price map instead of per-item queries
			price_row = None
			item_prices = uom_prices_map.get(item["item_code"], {})

			# 1) Try price explicitly for stock UOM (preferred)
			if stock_uom and stock_uom in item_prices:
				price_row = {"price_list_rate": item_prices[stock_uom], "uom": stock_uom}

			# 2) If not found, try any price for the item (and capture its UOM)
			elif item_prices:
				# Get first available price
				first_uom = next(iter(item_prices.keys()))
				price_row = {"price_list_rate": item_prices[first_uom], "uom": first_uom}

			# 3) If still not found and it's a template, derive min variant price
			derived_price = None
			if not price_row and item.get("has_variants"):
				ItemPrice = DocType("Item Price")
				Item = DocType("Item")
				today = nowdate()
				variant_prices = (
					frappe.qb.from_(ItemPrice)
					.inner_join(Item)
					.on(Item.name == ItemPrice.item_code)
					.select(fn.Min(ItemPrice.price_list_rate).as_("min_price"))
					.where(Item.variant_of == item["item_code"])
					.where(ItemPrice.price_list == get_selling_price_list(pos_profile_doc))
					.where(Item.disabled == 0)
					.where(_item_price_validity_conditions(ItemPrice, today))
					.run(as_dict=True)
				)
				derived_price = (
					variant_prices[0]["min_price"]
					if variant_prices and variant_prices[0].get("min_price")
					else None
				)

			# Finalize display price & display UOM
			display_rate = 0.0
			display_uom = stock_uom

			if price_row:
				raw_rate = flt(price_row.get("price_list_rate") or 0)
				price_uom = price_row.get("uom") or stock_uom
				if price_uom and stock_uom and price_uom != stock_uom:
					# convert to per-stock-UOM if possible
					cf = flt(conversion_map[item["item_code"]].get(price_uom) or 0)
					if cf:
						display_rate = raw_rate / cf
						display_uom = stock_uom
					else:
						# no conversion available: show as is (price UOM)
						display_rate = raw_rate
						display_uom = price_uom
				else:
					display_rate = raw_rate
					display_uom = stock_uom
			elif derived_price is not None:
				display_rate = flt(derived_price)
				display_uom = stock_uom

			item["rate"] = display_rate
			item["price_list_rate"] = display_rate
			item["uom"] = display_uom
			item["price_uom"] = display_uom
			item["conversion_factor"] = 1
			item["price_list_rate_price_uom"] = display_rate

			# ===================================================================
			# STOCK QUANTITY ASSIGNMENT: Stock Items vs Product Bundles
			# ===================================================================
			# Stock items: Use actual_qty from Bin table (direct stock tracking)
			# Product Bundles: Use calculated availability from component stock
			#
			# Decision Logic:
			#   IF item.is_stock_item == 1:
			#     actual_qty = stock from Bin table (or 0 if not in stock)
			#   ELSE:
			#     actual_qty = bundle availability (or 0 if not a bundle)
			#
			# Example 1 - Stock Item (Laptop):
			#   is_stock_item = 1
			#   actual_qty = 50 (from Bin table)
			#
			# Example 2 - Product Bundle (Office Kit):
			#   is_stock_item = 0 (bundles are not stock items)
			#   actual_qty = 7 (calculated from components)
			#
			# Example 3 - Service Item (Consulting):
			#   is_stock_item = 0
			#   actual_qty = 0 (not a bundle, no stock tracking)
			if item.get("is_stock_item"):
				_apply_session_stock(item, session_stock)
			else:
				item["actual_qty"] = bundle_availability_map.get(item["item_code"], 0)

			# ===================================================================
			# BUNDLE MARKER: Flag items that are Product Bundles
			# ===================================================================
			# Add is_bundle=True flag for frontend to identify bundle items.
			# This allows UI to show bundle-specific indicators and handle
			# bundle logic differently (e.g., show component details on click).
			#
			# Bundle Detection: If item_code exists in bundle_availability_map,
			# it means a Product Bundle definition exists for this item.
			if item["item_code"] in bundle_availability_map:
				item["is_bundle"] = True

			# Add warehouse to item (needed for stock validation)
			item["warehouse"] = pos_profile_doc.warehouse

			# Barcode
			# item["barcode"] = barcode_map.get(item["item_code"], "")

			# Item UOMs (exclude stock UOM to avoid duplicates)
			all_uoms = uom_map.get(item["item_code"], []) or []
			item["item_uoms"] = [u for u in all_uoms if u.get("uom") != stock_uom]

			# UOM-specific prices map for frontend selector
			item["uom_prices"] = uom_prices_map.get(item["item_code"], {})

			# Variant attributes
			if item.get("variant_of") and item["item_code"] in attributes_map:
				item["attributes"] = attributes_map[item["item_code"]]

		# Apply resolved barcode data (weighted/priced) to the first matching item
		if resolved_barcode_data and items:
			from pos_next.services.barcode import compute_resolved_item_data

			resolved_item_data = compute_resolved_item_data(
				resolved_barcode_data,
				item=items[0],
			)
			if resolved_item_data:
				items[0].update(resolved_item_data)

		_add_template_barcodes(items)

		# Post-filter: hide unavailable bundles
		# The SQL-level filter exempts non-stock items (is_stock_item=0) since they
		# have no Bin rows. Bundles are non-stock items whose availability is computed
		# from component stock. Filter them out here if they have 0 availability.
		if hide_unavailable and bundle_availability_map:
			items = [item for item in items if not item.get("is_bundle") or item.get("actual_qty", 0) > 0]

		return items
	except Exception as e:
		frappe.log_error(frappe.get_traceback(), "Get Items Error")
		frappe.throw(_("Error fetching items: {0}").format(str(e)))


@frappe.whitelist()
def get_items_bulk(
	pos_profile, item_groups=None, start=0, limit=2000, include_variants=0, show_variants_as_items=0
):
	"""
	Fetch items from multiple item groups in a SINGLE query.
	Eliminates N+1 problem where frontend was making one API call per group.

	Args:
		pos_profile: POS Profile name
		item_groups: JSON array of item group names (optional - if empty, fetch all)
		start: Offset for pagination (default 0)
		limit: Max items to return (default 2000)
		include_variants: If 1, include variant items (for offline caching)
		show_variants_as_items: If 1, show variants directly and exclude templates
	"""
	try:
		if isinstance(item_groups, str):
			item_groups = json.loads(item_groups) if item_groups else []

		pos_profile_doc = frappe.get_cached_doc("POS Profile", pos_profile)

		# Build base conditions using shared helper
		show_variants_mode = int(show_variants_as_items)
		if show_variants_mode:
			exclude_variants = False
			exclude_templates = True
		else:
			exclude_variants = not int(include_variants)
			exclude_templates = False
		hide_unavailable = getattr(pos_profile_doc, "hide_unavailable_items", 0)
		conditions, params, extra_joins = _build_item_base_conditions(
			pos_profile_doc,
			exclude_variants=exclude_variants,
			exclude_templates=exclude_templates,
			hide_unavailable=hide_unavailable,
			warehouse=pos_profile_doc.warehouse,
		)

		if item_groups:
			# Expand all groups to include their descendants
			all_groups = set()
			for group in item_groups:
				all_groups.update(_get_item_group_with_descendants(group))

			placeholders = ", ".join(["%s"] * len(all_groups))
			conditions.append(f"i.item_group IN ({placeholders})")
			params.extend(all_groups)

		item_columns = ",\n\t".join([f"i.{col}" for col in ITEM_RESULT_FIELDS])
		group_by_columns = ", ".join([f"i.{col.split(' as ')[0]}" for col in ITEM_RESULT_FIELDS])

		where_clause = " AND ".join(conditions)
		query = f"""
			SELECT {item_columns},
				GROUP_CONCAT(DISTINCT ib.barcode) as barcode,
				GROUP_CONCAT(DISTINCT ib.uom) as barcode_uoms
			FROM `tabItem` i
			LEFT JOIN `tabItem Barcode` ib ON ib.parent = i.name
			{extra_joins}
			WHERE {where_clause}
			GROUP BY {group_by_columns}
			ORDER BY i.item_name ASC
			LIMIT %s OFFSET %s
		"""
		all_params = [*params, int(limit), int(start)]
		items = frappe.db.sql(query, tuple(all_params), as_dict=1)

		if not items:
			return []

		# Bulk enrichment (same as get_items)
		item_codes = [item["item_code"] for item in items]
		conversion_map = defaultdict(dict)
		uom_map = {}

		# UOM conversions
		if item_codes:
			conversions = frappe.get_all(
				"UOM Conversion Detail",
				filters={"parent": ["in", item_codes]},
				fields=["parent", "uom", "conversion_factor"],
			)
			for row in conversions:
				uom_map.setdefault(row.parent, []).append(
					{"uom": row.uom, "conversion_factor": row.conversion_factor}
				)
				if row.uom:
					conversion_map[row.parent][row.uom] = row.conversion_factor

		# Prices (valid on today's date only)
		price_list = get_selling_price_list(pos_profile_doc)
		uom_prices_map = _fetch_uom_prices_map(
			item_codes,
			price_list,
			selling=1,
		)

		# Stock
		warehouse = pos_profile_doc.warehouse
		session_stock = {}
		if warehouse and item_codes:
			session_stock = get_session_stock(item_codes, pos_profile_doc)

		# Bundle availability
		bundle_availability_map = {}
		if item_codes and warehouse:
			bundle_availability_map = _calculate_bundle_availability_bulk(item_codes, warehouse)

		# Variant attributes (only when variants are included)
		attributes_map = {}
		if not exclude_variants:
			variant_codes = [item["item_code"] for item in items if item.get("variant_of")]
			if variant_codes:
				attributes = frappe.get_all(
					"Item Variant Attribute",
					filters={"parent": ["in", variant_codes]},
					fields=["parent", "attribute", "attribute_value"],
					order_by="idx",
				)
				for attr in attributes:
					attributes_map.setdefault(attr["parent"], {})[attr["attribute"]] = attr["attribute_value"]

		# Enrich items
		for item in items:
			item_code = item["item_code"]
			stock_uom = item.get("stock_uom")

			# Price: prefer stock_uom, then None/empty UOM (Item Price without UOM)
			prices = uom_prices_map.get(item_code, {})
			item["rate"] = flt(prices.get(stock_uom) or prices.get(None) or prices.get("") or 0)
			item["price_list_rate"] = item["rate"]
			item["uom"] = stock_uom
			item["price_uom"] = stock_uom
			item["conversion_factor"] = 1
			item["price_list_rate_price_uom"] = item["rate"]

			# Stock: stock items use Bin, bundles use component-based availability
			if item.get("is_stock_item"):
				_apply_session_stock(item, session_stock)
			else:
				item["actual_qty"] = bundle_availability_map.get(item_code, 0)
			item["warehouse"] = warehouse

			# Bundle marker
			if item_code in bundle_availability_map:
				item["is_bundle"] = True

			# UOMs
			all_uoms = uom_map.get(item_code, []) or []
			item["item_uoms"] = [u for u in all_uoms if u.get("uom") != stock_uom]
			item["uom_prices"] = prices

			# Variant attributes
			if item.get("variant_of") and item_code in attributes_map:
				item["attributes"] = attributes_map[item_code]

		_add_template_barcodes(items)

		# Post-filter: hide unavailable bundles
		if hide_unavailable and bundle_availability_map:
			items = [item for item in items if not item.get("is_bundle") or item.get("actual_qty", 0) > 0]

		return items
	except Exception as e:
		frappe.log_error(frappe.get_traceback(), "Get Items Bulk Error")
		frappe.throw(_("Error fetching items: {0}").format(str(e)))


@frappe.whitelist()
def get_items_count(
	pos_profile,
	item_group=None,
	brand=None,
	include_variants=0,
	show_variants_as_items=0,
	only_ready=0,
):
	"""
	Get total count of POS-eligible items for progress tracking and smart pagination.

	Uses the same filtering logic as get_items (via _build_item_base_conditions)
	to ensure consistent results. Lightweight — no enrichment, just COUNT.

	Args:
		pos_profile: POS Profile name
		item_group: Optional item group filter (expands to descendants)
		include_variants: If 1, include variant items in the count
		show_variants_as_items: If 1, count variants directly and exclude templates
		only_ready: If 1, count only items that are ready (see get_ready_item_codes)

	Returns:
		int: Total count of distinct matching items
	"""
	try:
		pos_profile_doc = frappe.get_cached_doc("POS Profile", pos_profile)
		show_variants_mode = int(show_variants_as_items)
		if show_variants_mode:
			exclude_variants = False
			exclude_templates = True
		else:
			exclude_variants = not int(include_variants)
			exclude_templates = False
		hide_unavailable = getattr(pos_profile_doc, "hide_unavailable_items", 0)
		conditions, params, extra_joins = _build_item_base_conditions(
			pos_profile_doc,
			item_group,
			brand,
			exclude_variants=exclude_variants,
			exclude_templates=exclude_templates,
			hide_unavailable=hide_unavailable,
			warehouse=pos_profile_doc.warehouse,
			only_ready=cint(only_ready),
		)

		where_clause = " AND ".join(conditions)
		query = f"""
			SELECT COUNT(DISTINCT i.name) as total
			FROM `tabItem` i
			{extra_joins}
			WHERE {where_clause}
		"""
		result = frappe.db.sql(query, tuple(params), as_dict=1)
		return result[0].total if result else 0
	except Exception as e:
		frappe.log_error(frappe.get_traceback(), "Get Items Count Error")
		frappe.throw(_("Error fetching items count: {0}").format(str(e)))


@frappe.whitelist()
def get_item_details(item_code, pos_profile, customer=None, qty=1, uom=None):
	"""Get detailed item info including price, tax, stock"""
	try:
		# Parse pos_profile if it's a JSON string
		if isinstance(pos_profile, str):
			try:
				pos_profile = json.loads(pos_profile)
			except (json.JSONDecodeError, ValueError):
				pass  # It's already a plain string

		# Ensure pos_profile is a string (handle dict or string input)
		if isinstance(pos_profile, dict):
			pos_profile = pos_profile.get("name") or pos_profile.get("pos_profile")

		if not pos_profile:
			frappe.throw(_("POS Profile is required"))

		pos_profile_doc = frappe.get_cached_doc("POS Profile", pos_profile)
		item_doc = frappe.get_cached_doc("Item", item_code)

		# Check if item is allowed for sales
		if not item_doc.is_sales_item:
			frappe.throw(_("Item {0} is not allowed for sales").format(item_code))

		# Prepare item dict
		item = {
			"item_code": item_code,
			"has_batch_no": item_doc.has_batch_no,
			"has_serial_no": item_doc.has_serial_no,
			"is_stock_item": item_doc.is_stock_item,
			"pos_profile": pos_profile,
			"qty": qty,
		}

		# Include UOM if provided to fetch correct price list rate
		if uom:
			item["uom"] = uom

		details = get_item_detail(
			item=json.dumps(item),
			warehouse=pos_profile_doc.warehouse,
			price_list=get_selling_price_list(pos_profile_doc),
			company=pos_profile_doc.company,
		)
		if item_doc.is_stock_item:
			_apply_session_stock(details, get_session_stock([item_code], pos_profile_doc))
		return details
	except Exception as e:
		frappe.log_error(frappe.get_traceback(), "Get Item Details Error")
		frappe.throw(_("Error fetching item details: {0}").format(str(e)))


@frappe.whitelist()
def get_item_groups(pos_profile):
	"""Get item groups configured in POS Profile with hierarchy info for filtering."""
	cache_key = f"pos_item_groups:{pos_profile}"
	cached = frappe.cache().get_value(cache_key)
	if cached:
		return cached

	try:
		POSItemGroup = DocType("POS Item Group")
		ItemGroup = DocType("Item Group")

		configured_groups = (
			frappe.qb.from_(POSItemGroup)
			.select(POSItemGroup.item_group)
			.distinct()
			.where(POSItemGroup.parent == pos_profile)
			.orderby(POSItemGroup.item_group)
			.run(pluck="item_group")
		)

		if not configured_groups:
			result = (
				frappe.qb.from_(ItemGroup)
				.select(ItemGroup.name.as_("item_group"))
				.where(ItemGroup.is_group == 0)
				.orderby(ItemGroup.name)
				.limit(50)
				.run(as_dict=True)
			)
			frappe.cache().set_value(cache_key, result, expires_in_sec=300)
			return result

		result = []
		for group_name in configured_groups:
			descendants = _get_item_group_with_descendants(group_name)
			result.append(
				{
					"item_group": group_name,
					"is_group": len(descendants) > 1,
					"child_groups": descendants[1:] if len(descendants) > 1 else [],
				}
			)

		frappe.cache().set_value(cache_key, result, expires_in_sec=300)
		return result

	except Exception as e:
		frappe.log_error(frappe.get_traceback(), "Get Item Groups Error")
		frappe.throw(_("Error fetching item groups: {0}").format(str(e)))


@frappe.whitelist()
def get_brands(pos_profile):
	"""Get brands configured in POS Profile for filtering."""
	cache_key = f"pos_brands:{pos_profile}"
	cached = frappe.cache().get_value(cache_key)
	if cached:
		return cached

	try:
		# Reuse shared helper so profile brand configuration has a single source of truth
		configured_brands = _get_pos_profile_configured_brands(pos_profile)

		if not configured_brands:
			# No brands configured on the POS Profile → show all active brands
			# as filter options, while the actual item query remains
			# unrestricted by brand (since `_get_allowed_profile_brands`
			# will also see an empty list and skip brand conditions).
			Brand = DocType("Brand")
			result = (
				frappe.qb.from_(Brand).select(Brand.name.as_("brand")).orderby(Brand.name).run(as_dict=True)
			)
		else:
			result = [{"brand": brand_name} for brand_name in configured_brands]

		frappe.cache().set_value(cache_key, result, expires_in_sec=300)
		return result

	except Exception as e:
		frappe.log_error(frappe.get_traceback(), "Get Brands Error")
		frappe.throw(_("Error fetching brands: {0}").format(str(e)))


@frappe.whitelist()
def get_stock_quantities(item_codes, warehouse, pos_profile=None):
	"""
	Lightweight endpoint to get only stock quantities for specified items.
	Used for real-time stock updates after invoice submission.

	Args:
		item_codes: JSON string or list of item codes
		warehouse: Warehouse name
		pos_profile: When given, stock items are counted across the POS
			session's warehouses (``get_session_stock``) instead of `warehouse`

	Returns:
		List of dicts with item_code, warehouse, and actual_qty
	"""
	try:
		# Parse item_codes if it's a JSON string
		if isinstance(item_codes, str):
			try:
				item_codes = json.loads(item_codes)
			except (json.JSONDecodeError, ValueError):
				item_codes = [item_codes]

		if not item_codes or not warehouse:
			return []

		# Normalize input: accept any iterable, drop falsy values, keep order while deduplicating
		if not isinstance(item_codes, list | tuple | set):
			item_codes = [item_codes]

		normalized_codes = []
		seen = set()
		for code in item_codes:
			clean_code = (code or "").strip() if isinstance(code, str) else code
			if not clean_code or clean_code in seen:
				continue
			seen.add(clean_code)
			normalized_codes.append(clean_code)

		if not normalized_codes:
			return []

		# Support group warehouses by expanding to leaf warehouses
		warehouses = [warehouse]
		if frappe.db.get_value("Warehouse", warehouse, "is_group"):
			child_warehouses = frappe.db.get_descendants("Warehouse", warehouse) or []
			# Fallback to original warehouse if no children are returned
			warehouses = child_warehouses or [warehouse]

		if not warehouses:
			return []

		# Batch query for stock quantities across all relevant warehouses using Query Builder
		Bin = DocType("Bin")
		stock_rows = (
			frappe.qb.from_(Bin)
			.select(
				Bin.item_code,
				fn.Coalesce(fn.Sum(Bin.actual_qty), 0).as_("actual_qty"),
				fn.Coalesce(fn.Sum(Bin.reserved_stock), 0).as_("reserved_qty"),
			)
			.where(Bin.item_code.isin(normalized_codes))
			.where(Bin.warehouse.isin(warehouses))
			.groupby(Bin.item_code)
			.run(as_dict=True)
		)

		# Create a lookup for items that have stock entries
		item_stock_map = {row["item_code"]: row for row in stock_rows}
		locks = get_stock_locks(normalized_codes, warehouses)

		# Get bundle availability for non-stock items (bulk optimized)
		bundle_availability_map = _calculate_bundle_availability_bulk(normalized_codes, warehouse)

		# Return stock for all requested items
		result = []
		for item_code in normalized_codes:
			# Check if it's a bundle
			if item_code in bundle_availability_map:
				# Bundle item - use calculated availability
				actual_qty = flt(bundle_availability_map[item_code])
				reserved_qty = 0.0
			else:
				# Regular item - use Bin data
				row = item_stock_map.get(item_code)
				actual_qty = flt(row["actual_qty"]) if row else 0.0
				actual_qty -= _locked_qty(locks, item_code, warehouses)
				reserved_qty = flt(row["reserved_qty"]) if row else 0.0

			result.append(
				{
					"item_code": item_code,
					"warehouse": warehouse,
					"actual_qty": actual_qty,
					"stock_qty": actual_qty,  # Alias for frontend convenience
					# Sellable stock: actual_qty is already net of stock locks, which
					# include stock reserved for Sales Orders (pos_next_stock_locks).
					"reserved_qty": reserved_qty,
					"available_qty": actual_qty,
				}
			)

		if pos_profile:
			session_stock = get_session_stock(
				[row["item_code"] for row in result if row["item_code"] not in bundle_availability_map],
				frappe.get_cached_doc("POS Profile", pos_profile),
			)
			for row in result:
				if row["item_code"] not in bundle_availability_map:
					_apply_session_stock(row, session_stock)
					row["stock_qty"] = row["actual_qty"]
					row["available_qty"] = row["actual_qty"]

		return result

	except Exception as e:
		frappe.log_error(frappe.get_traceback(), "Get Stock Quantities Error")
		frappe.throw(_("Error fetching stock quantities: {0}").format(str(e)))


# =============================================================================
# WAREHOUSE AVAILABILITY HELPERS
# =============================================================================


def _get_warehouse_display_name(warehouse_id, warehouse_map, fallback_company=None):
	"""
	Get display name for a warehouse with fallback logic.

	Fallback order:
	1. warehouse_name from cached map
	2. warehouse.name (ID) from cached map
	3. Fetch from DB if not in map (handles disabled/group warehouses)
	4. Use warehouse_id as last resort
	"""
	warehouse = warehouse_map.get(warehouse_id)
	if warehouse:
		return warehouse.warehouse_name or warehouse.name, warehouse.company

	# Fallback: fetch from DB if not in active warehouse map
	wh_details = frappe.db.get_value("Warehouse", warehouse_id, ["warehouse_name", "company"], as_dict=True)
	if wh_details:
		return wh_details.warehouse_name or warehouse_id, wh_details.company
	return warehouse_id, fallback_company or ""


def _build_stock_entry(
	warehouse_id, actual_qty, reserved_qty, warehouse_map, item_code=None, fallback_company=None
):
	"""
	Build a standardized stock entry dict with warehouse details.

	Returns:
		dict with warehouse, warehouse_name, actual_qty, reserved_qty, available_qty, company
		and optionally item_code if provided
	"""
	wh_name, wh_company = _get_warehouse_display_name(warehouse_id, warehouse_map, fallback_company)
	entry = {
		"warehouse": warehouse_id,
		"warehouse_name": wh_name,
		"actual_qty": flt(actual_qty),
		# actual_qty is already net of stock locks (incl. stock reserved for Sales
		# Orders); reserved_qty is shown for information only.
		"reserved_qty": flt(reserved_qty),
		"available_qty": flt(actual_qty),
		"company": wh_company,
	}
	if item_code:
		entry["item_code"] = item_code
	return entry


def _parse_item_codes_param(item_codes):
	"""
	Parse item_codes parameter from JSON string or list.
	Handles: JSON string, list, tuple, or single value.
	"""
	if isinstance(item_codes, str):
		try:
			item_codes = json.loads(item_codes)
		except (json.JSONDecodeError, ValueError):
			return [item_codes]
	return list(item_codes) if isinstance(item_codes, list | tuple) else [item_codes]


# =============================================================================
# WAREHOUSE AVAILABILITY API
# =============================================================================


@frappe.whitelist()
def get_item_warehouse_availability(item_code=None, item_codes=None, company=None):
	"""
	Get stock availability for item(s) across all warehouses.
	Useful for showing cashiers where out-of-stock items are available.

	Handles:
	- Regular items: Shows stock in all warehouses
	- Item variants: Shows stock for the specific variant
	- Template items (has_variants): Shows combined stock of all variants
	- Product Bundles: Calculates availability based on component stock
	- Multiple items: Shows stock for each item separately

	Args:
		item_code: Single item code (backward compatible)
		item_codes: List of item codes (JSON string or list) - if provided, item_code is ignored
		company: Optional company filter

	Returns:
		List of warehouse stock entries:
		[{
			"item_code": str,      # Only present if item_codes provided
			"warehouse": str,
			"warehouse_name": str,
			"actual_qty": float,
			"reserved_qty": float,
			"available_qty": float,
			"company": str
		}]
	"""
	try:
		# ---------------------------------------------------------------------
		# STEP 1: Determine which items to check
		# ---------------------------------------------------------------------
		if item_codes:
			items_to_check = _parse_item_codes_param(item_codes)
			include_item_code = True
		elif item_code:
			item_doc = frappe.get_cached_doc("Item", item_code)
			items_to_check = [item_code]
			# If template item, include all its variants
			if item_doc.has_variants:
				items_to_check += frappe.get_all(
					"Item", filters={"variant_of": item_code, "disabled": 0}, pluck="name"
				)
			include_item_code = False
		else:
			frappe.throw(_("Either item_code or item_codes must be provided"))

		# ---------------------------------------------------------------------
		# STEP 2: Get active warehouses (non-disabled, non-group)
		# ---------------------------------------------------------------------
		wh_filters = {"disabled": 0, "is_group": 0}
		if company:
			wh_filters["company"] = company

		warehouses = frappe.get_list(
			"Warehouse",
			filters=wh_filters,
			fields=["name", "warehouse_name", "company"],
			order_by="warehouse_name",
		)
		if not warehouses:
			return []

		warehouse_map = {w.name: w for w in warehouses}
		warehouse_names = list(warehouse_map.keys())

		# ---------------------------------------------------------------------
		# STEP 3: Separate Product Bundles from regular stock items
		# ---------------------------------------------------------------------
		bundle_set = set(
			frappe.get_all(
				"Product Bundle", filters={"new_item_code": ["in", items_to_check]}, pluck="new_item_code"
			)
			or []
		)
		regular_items = [i for i in items_to_check if i not in bundle_set]

		result = []

		# ---------------------------------------------------------------------
		# STEP 4: Query stock for regular items from Bin table
		# ---------------------------------------------------------------------
		if regular_items:
			bin_tbl = DocType("Bin")
			query = (
				frappe.qb.from_(bin_tbl)
				.select(
					bin_tbl.warehouse,
					fn.Sum(bin_tbl.actual_qty).as_("actual_qty"),
					fn.Sum(bin_tbl.reserved_stock).as_("reserved_qty"),
				)
				.where(bin_tbl.item_code.isin(regular_items))
				.where(bin_tbl.warehouse.isin(warehouse_names))
				.having(fn.Sum(bin_tbl.actual_qty) > 0)
			)

			# Group by item_code too when multiple items requested
			if include_item_code:
				query = query.select(bin_tbl.item_code).groupby(bin_tbl.item_code, bin_tbl.warehouse)
			else:
				query = query.groupby(bin_tbl.warehouse)

			locks = get_stock_locks(regular_items, warehouse_names)
			for stock in query.run(as_dict=True):
				locked_items = [stock.item_code] if include_item_code else regular_items
				locked = sum(locks.get((code, stock.warehouse), 0.0) for code in locked_items)
				result.append(
					_build_stock_entry(
						stock.warehouse,
						flt(stock.actual_qty) - locked,
						stock.reserved_qty,
						warehouse_map,
						stock.get("item_code") if include_item_code else None,
						company,
					)
				)

		# ---------------------------------------------------------------------
		# STEP 5: Calculate availability for Product Bundles
		# Bundle availability = min(component_qty / required_qty) per warehouse
		# ---------------------------------------------------------------------
		if bundle_set:
			bundle_availability = _get_bundle_warehouse_availability_bulk(
				list(bundle_set), [{"name": w} for w in warehouse_names]
			)
			for bundle_code, wh_qtys in bundle_availability.items():
				for wh_name, qty in wh_qtys.items():
					if qty > 0:
						result.append(
							_build_stock_entry(
								wh_name,
								qty,
								0,
								warehouse_map,
								bundle_code if include_item_code else None,
								company,
							)
						)

		return result

	except Exception as e:
		frappe.log_error(frappe.get_traceback(), "Get Warehouse Availability Error")
		frappe.throw(_("Error fetching warehouse availability: {0}").format(str(e)))


@frappe.whitelist()
def get_product_bundle_availability(item_code, warehouse):
	"""
	Get Product Bundle availability with detailed component information.
	Uses available_qty (actual - reserved) to prevent overselling.

	Returns:
		{
			"available_qty": int,
			"components": [
				{
					"item_code": str,
					"item_name": str,
					"required_qty": float,
					"available_qty": float,
					"possible_bundles": int,
					"uom": str,
					"is_limiting": bool  # True if this component limits bundle qty
				}
			]
		}
	"""
	try:
		# Use bulk calculation for single bundle
		bundle_availability = _calculate_bundle_availability_bulk([item_code], warehouse)
		available_qty = bundle_availability.get(item_code, 0)

		# Get detailed component information with item names (single query with JOIN)
		components = frappe.db.sql(
			"""
			SELECT
				pbi.item_code,
				i.item_name,
				pbi.qty as required_qty,
				pbi.uom
			FROM `tabProduct Bundle Item` pbi
			INNER JOIN `tabItem` i ON i.name = pbi.item_code
			WHERE pbi.parent = %(bundle)s
			ORDER BY pbi.idx
		""",
			{"bundle": item_code},
			as_dict=1,
		)

		if not components:
			return {"available_qty": 0, "components": []}

		# Get warehouses (support group warehouses)
		warehouses = [warehouse]
		if frappe.db.get_value("Warehouse", warehouse, "is_group"):
			warehouses = frappe.db.get_descendants("Warehouse", warehouse) or [warehouse]

		# Get component stock (use available = actual - reserved)
		component_codes = [c["item_code"] for c in components]
		stock_data = frappe.db.sql(
			"""
			SELECT
				item_code,
				COALESCE(SUM(actual_qty - reserved_qty), 0) as available_qty
			FROM `tabBin`
			WHERE item_code IN %(items)s AND warehouse IN %(warehouses)s
			GROUP BY item_code
		""",
			{"items": component_codes, "warehouses": warehouses},
			as_dict=1,
		)

		component_stock_map = {row["item_code"]: flt(row["available_qty"]) for row in stock_data}

		# Build component details with limiting indicator
		component_details = []
		for comp in components:
			available = component_stock_map.get(comp["item_code"], 0)
			required = flt(comp["required_qty"])
			possible = int(available / required) if required > 0 else 0

			component_details.append(
				{
					"item_code": comp["item_code"],
					"item_name": comp["item_name"],
					"required_qty": required,
					"available_qty": available,
					"possible_bundles": possible,
					"uom": comp["uom"],
					"is_limiting": (possible == available_qty),  # Mark limiting component
				}
			)

		return {"available_qty": available_qty, "components": component_details}

	except Exception as e:
		frappe.log_error(frappe.get_traceback(), f"Bundle Availability Error: {item_code} in {warehouse}")
		frappe.throw(_("Error fetching bundle availability for {0}: {1}").format(item_code, str(e)))


@frappe.whitelist()
def get_batch_serial_data_for_items(item_codes, warehouse):
	"""
	Get batch and serial number data for multiple items (for offline caching).

	This endpoint is optimized for bulk fetching to enable offline batch/serial selection.
	Similar to how variants are cached for offline use.

	Args:
		item_codes (list|str): List of item codes or JSON string
		warehouse (str): Warehouse to fetch stock from

	Returns:
		dict: Mapping of item_code to batch/serial data
			{
				"ITEM-001": {
					"batch_no_data": [...],
					"serial_no_data": [...]
				},
				...
			}
	"""
	try:
		if isinstance(item_codes, str):
			item_codes = json.loads(item_codes)

		if not item_codes or not warehouse:
			return {}

		today = nowdate()
		result = {}

		# Get item details to check which items have batch/serial tracking
		Item = DocType("Item")
		items = (
			frappe.qb.from_(Item)
			.select(
				Item.name.as_("item_code"),
				Item.has_batch_no,
				Item.has_serial_no,
			)
			.where(Item.name.isin(item_codes))
			.run(as_dict=True)
		)

		items_map = {item["item_code"]: item for item in items}

		# Batch items - fetch all batches in bulk
		batch_items = [code for code in item_codes if items_map.get(code, {}).get("has_batch_no")]
		serial_items = [code for code in item_codes if items_map.get(code, {}).get("has_serial_no")]

		# Initialize result for all items
		for item_code in item_codes:
			result[item_code] = {
				"batch_no_data": [],
				"serial_no_data": [],
			}

		# Fetch batch data for batch-tracked items
		if batch_items:
			for item_code in batch_items:
				batch_list = get_batch_qty(warehouse=warehouse, item_code=item_code)
				if batch_list:
					for batch in batch_list:
						if batch.qty > 0 and batch.batch_no:
							batch_doc = frappe.get_cached_doc("Batch", batch.batch_no)
							is_not_expired = str(batch_doc.expiry_date) > str(
								today
							) or batch_doc.expiry_date in ["", None]
							is_enabled = batch_doc.disabled == 0

							if is_not_expired and is_enabled:
								result[item_code]["batch_no_data"].append(
									{
										"batch_no": batch.batch_no,
										"batch_qty": batch.qty,
										"expiry_date": str(batch_doc.expiry_date)
										if batch_doc.expiry_date
										else None,
										"manufacturing_date": str(batch_doc.manufacturing_date)
										if batch_doc.manufacturing_date
										else None,
									}
								)

		# Fetch serial data for serial-tracked items in bulk
		if serial_items:
			serials = frappe.get_all(
				"Serial No",
				filters={
					"item_code": ["in", serial_items],
					"status": "Active",
					"warehouse": warehouse,
				},
				fields=["name as serial_no", "item_code", "warehouse"],
			)

			# Group by item_code
			for serial in serials:
				result[serial["item_code"]]["serial_no_data"].append(
					{
						"serial_no": serial["serial_no"],
						"warehouse": serial["warehouse"],
					}
				)

		return result

	except Exception:
		frappe.log_error(frappe.get_traceback(), "Get Batch/Serial Data for Items Error")
		return {}
