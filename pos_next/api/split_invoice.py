# Copyright (c) 2026, BrainWise and contributors
# For license information, please see license.txt

"""Split one POS sale into one Sales Invoice per company.

A branch (nextend Warehouse Group) can hold warehouses of several companies
(PT/CV) while running a single POS Profile. The cashier still rings up one
basket and takes one payment; this module decides which warehouse every row
ships from and bills each company on its own invoice:

* ``plan_sale`` - allocate every row that ships from the branch (session
  warehouse first, then the branch's other warehouses, oldest restock first),
  then group rows per company. A row that needs two warehouses becomes one
  invoice row per warehouse. A branch warehouse the cashier picked by hand is
  drawn first, unless POS Settings.store_stock_first says the session
  warehouse must run out first. ``preview_allocation`` shows the cart the
  same allocation; the sale is refused when it changed since
  (``check_allocation``).
* ``submit_split_sale`` - create every invoice in the request's transaction,
  share the basket discount and the payment between them, and submit them all
  (or keep them all as drafts when a ``pos_next_split_hold`` hook says so).
  The order invoices are paid in comes from the last
  ``pos_next_split_payment_order`` hook; without one, the primary invoice is
  paid last as before.

Explicit transfers (``nextend_transfer_per_tujuan`` as a list, one entry per
physical transfer, each naming the company that owns the receiving account)
pay their own company's invoice first. What exceeds it is handed back as change and paid in cash into the other
invoices still owed (the ``pos_next_split_check_settlement`` hook may refuse the
leftover) and what still remains is always cash change to the customer (no tick any more, no customer credit).
Customer credit (``customer_credit_dict``) is shared per invoice, the invoice's
own company first, and saved on each draft by ``pos_next_split_credit``.

The cart side keeps one row per item + UOM + warehouse picked by hand; the
submitted payload is split here, after promotions ran on the whole basket.
"""

import json
from collections import defaultdict

import frappe
from frappe import _
from frappe.utils import cint, flt

from pos_next.api.items import get_session_scope, get_session_stock

# Invoice header keys that must not be copied from the basket to each invoice.
_PER_INVOICE_KEYS = (
	"name",
	"items",
	"payments",
	"discount_amount",
	"additional_discount_percentage",
	"coupon_code",
	"offline_id",
	"grand_total",
	"rounded_total",
	"total",
	"net_total",
	"total_tax",
	"total_discount",
	"change_amount",
	"write_off_amount",
	"paid_amount",
	"customer_credit_dict",
	"redeemed_customer_credit",
)


def plan_sale(invoice):
	"""Return ``{"groups": [{"company", "items"}], "split": bool}``.

	Groups are in billing order: the POS Profile's company first. ``split`` is
	true when the sale needs more than one invoice or is billed to a company
	other than the POS Profile's - both go through ``submit_split_sale``.
	"""
	profile = frappe.get_cached_doc("POS Profile", invoice.get("pos_profile"))
	items = [dict(row) for row in invoice.get("items") or []]
	expected = invoice.pop("expected_allocation", None)

	# SPG order rows ship from the warehouse the order locked, except rows the
	# order saved short (no stock locked): those are allocated like cashier rows.
	if not invoice.get("custom_pos_order"):
		_allocate_rows(items, profile)
	else:
		_validate_sale_warehouses(profile, items)
		_allocate_short_order_rows(items, profile)
	if expected is not None:
		check_allocation(items, expected)
	for row in items:
		row.pop("warehouse_manual", None)
		row.pop("pos_order_short", None)

	# Whole basket, before it is split: one company's invoice cannot judge the total.
	if not invoice.get("custom_pos_order"):
		for hook in frappe.get_hooks("pos_next_sale_rows_planned"):
			frappe.get_attr(hook)(profile.name, items)

	company_by_warehouse = dict(
		frappe.get_all(
			"Warehouse",
			filters={"name": ["in", list({row.get("warehouse") for row in items if row.get("warehouse")})]},
			fields=["name", "company"],
			as_list=True,
		)
	)
	base_company = {
		row["custom_addon_key"]: company_by_warehouse.get(row.get("warehouse"))
		for row in items
		if row.get("custom_addon_key")
	}

	grouped = {}
	for row in items:
		# Add on rows carry no stock of their own and always bill with their base.
		company = base_company.get(row.get("custom_addon_parent_key")) or company_by_warehouse.get(
			row.get("warehouse")
		)
		grouped.setdefault(company or profile.company, []).append(row)

	order = sorted(grouped, key=lambda company: company != profile.company)
	groups = [{"company": company, "items": grouped[company]} for company in order]
	split = bool(groups) and (len(groups) > 1 or groups[0]["company"] != profile.company)
	return {"groups": groups, "split": split}


def _allocate_short_order_rows(items, profile):
	"""Allocate, in place, the rows of an SPG order flagged ``pos_order_short``
	(and their add ons); the rows that hold the order's locked stock stay."""
	short_keys = {row.get("custom_addon_key") for row in items if cint(row.get("pos_order_short"))}
	short = [
		row
		for row in items
		if cint(row.get("pos_order_short")) or row.get("custom_addon_parent_key") in short_keys - {None}
	]
	if not short:
		return
	ids = {id(row) for row in short}
	kept = [row for row in items if id(row) not in ids]
	_allocate_rows(short, profile)
	items[:] = kept + short


def _allocate_rows(items, profile):
	"""Spread branch rows over the branch warehouses, in place.

	Each row fills from the session warehouse first and spills to the branch's
	other warehouses (oldest restock first). Rows of the same item draw from one
	running balance, so a free-item row cannot reuse stock its paid row took.
	Whatever the branch cannot cover stays on the first warehouse, where the
	usual stock validation reports it.

	The cart keeps one row per item + UOM + hand-picked warehouse. A picked
	branch warehouse moves to the front of its row's order, and not even that
	while store_stock_first is on. A hand-picked warehouse outside the branch
	always goes first: the customer wants the goods from there. What it lacks
	spills to the branch, and a remaining shortfall stays on the branch.

	Rows whose pick is honoured draw first, so a row above them cannot take that
	stock (saleSplit.js previewSaleSplit does the same). The result keeps the
	input order.
	"""
	_validate_sale_warehouses(profile, items)
	scope = get_session_scope(profile)
	branch = scope["branch"]
	picked_outside = any(
		cint(row.get("warehouse_manual")) and row.get("warehouse") not in branch for row in items
	)
	if len(branch) < 2 and not picked_outside:
		return

	candidates = [row for row in items if _is_auto_allocated(row, branch)]
	if not candidates:
		return

	item_codes = list({row["item_code"] for row in candidates})
	stock = get_session_stock(item_codes, profile)
	order_by_item = {code: _warehouse_order(code, branch, scope["native"]) for code in item_codes}
	whole_uoms = set(frappe.get_all("UOM", filters={"must_be_whole_number": 1}, pluck="name"))
	store_first = store_stock_first(profile.name)

	remaining = {code: dict((stock.get(code) or {}).get("stock_by_warehouse") or {}) for code in item_codes}

	def honoured(row):
		picked = row.get("warehouse")
		return bool(cint(row.get("warehouse_manual")) and picked and (not store_first or picked not in branch))

	chunks = {}
	for row in sorted(candidates, key=lambda row: not honoured(row)):
		order = order_by_item[row["item_code"]]
		picked = row.get("warehouse")
		manual = cint(row.get("warehouse_manual"))
		shortfall_to = None
		outside = manual and picked and picked not in order
		if outside:
			shortfall_to = order[0]
			by_outside = (stock.get(row["item_code"]) or {}).get("outside_by_warehouse") or {}
			remaining[row["item_code"]].setdefault(picked, flt(by_outside.get(picked)))
		if outside or (manual and not store_first):
			order = [picked] + [warehouse for warehouse in order if warehouse != picked]
		chunks[id(row)] = _split_row(
			row, order, remaining[row["item_code"]], whole_uoms, shortfall_to=shortfall_to
		)
	allocated = [chunk for row in items for chunk in chunks.get(id(row), [row])]
	# Add ons ship (and bill) with their base row's first chunk.
	base_warehouse = {
		row["custom_addon_key"]: row.get("warehouse") for row in allocated if row.get("custom_addon_key")
	}
	for row in allocated:
		if row.get("custom_addon_parent_key") in base_warehouse:
			row["warehouse"] = base_warehouse[row["custom_addon_parent_key"]]
	items[:] = allocated


def _validate_sale_warehouses(profile, items):
	"""Let installed apps restrict selection without changing allocation."""
	for hook in frappe.get_hooks("pos_next_validate_sale_warehouses"):
		frappe.get_attr(hook)(profile.name, items)


@frappe.whitelist()
def preview_allocation(pos_profile, items):
	"""Where ``_allocate_rows`` ships each cart row from, for the cart to show
	before the sale is paid: ``[[{"warehouse", "qty"}, ...], ...]`` per row of
	``items``, in order. ``whole_uom``: the row's UOM cannot be split, so the cart
	counts what a warehouse lacks in whole units."""
	profile = frappe.get_cached_doc("POS Profile", pos_profile)
	items = [dict(row, _row=index) for index, row in enumerate(frappe.parse_json(items) or [])]
	result = [[] for _ in items]
	_allocate_rows(items, profile)
	company = dict(
		frappe.get_all(
			"Warehouse",
			filters={"name": ["in", list({row.get("warehouse") for row in items})]},
			fields=["name", "company"],
			as_list=True,
		)
	)
	abbr = dict(frappe.get_all("Company", fields=["name", "abbr"], as_list=True))
	whole_uoms = set(frappe.get_all("UOM", filters={"must_be_whole_number": 1}, pluck="name"))
	for row in items:
		warehouse = row.get("warehouse")
		result[row["_row"]].append(
			{
				"warehouse": warehouse,
				"qty": flt(row.get("qty")),
				"company": company.get(warehouse),
				"abbr": abbr.get(company.get(warehouse)),
				"whole_uom": row.get("uom") in whole_uoms,
			}
		)
	return result


@frappe.whitelist()
def preview_order_allocation(pos_profile, items):
	"""``preview_allocation`` for a Sales Order: the app that plans the orders
	(hook ``pos_next_order_preview``) decides where a shortfall goes. Without
	the hook an order ships like a sale."""
	hooks = frappe.get_hooks("pos_next_order_preview")
	if hooks:
		return frappe.get_attr(hooks[-1])(pos_profile, items)
	return preview_allocation(pos_profile, items)


def check_allocation(items, expected):
	"""Throw unless `items` ship from the warehouses the cart showed.

	``expected`` is ``[[item_code, warehouse, stock_qty], ...]`` from the cart's
	split preview. Stock that moved since the preview changes the allocation;
	the cashier must see that before the sale goes through. Add on rows carry
	no stock and are left out on both sides.
	"""
	actual = defaultdict(float)
	for row in items:
		if not row.get("custom_addon_parent_key"):
			factor = flt(row.get("conversion_factor")) or 1.0
			actual[(row.get("item_code"), row.get("warehouse"))] += flt(row.get("qty")) * factor
	shown = defaultdict(float)
	for item_code, warehouse, qty in frappe.parse_json(expected) or []:
		shown[(item_code, warehouse)] += flt(qty)

	changed = [key for key in actual.keys() | shown.keys() if flt(actual[key] - shown[key], 6)]
	if changed:
		frappe.throw(
			_("Pembagian gudang berubah karena stok berubah: {0}. Periksa keranjang lalu ulangi.").format(
				"; ".join(
					_("{0} dari gudang {1}: {2} menjadi {3}").format(
						frappe.db.get_value("Item", item_code, "item_name") or item_code,
						warehouse,
						f"{flt(shown[(item_code, warehouse)], 3):.12g}",
						f"{flt(actual[(item_code, warehouse)], 3):.12g}",
					)
					for item_code, warehouse in changed
				)
			),
			title=_("Pembagian Gudang Berubah"),
		)


def store_stock_first(pos_profile):
	"""POS Settings.store_stock_first: the session warehouse must run out
	before another branch warehouse may supply a row. On unless a POS
	Settings record turns it off."""
	if not pos_profile:
		return True
	value = frappe.db.get_value(
		"POS Settings", {"pos_profile": pos_profile, "enabled": 1}, "store_stock_first"
	)
	return value is None or bool(cint(value))


def _is_auto_allocated(row, branch):
	if row.get("custom_addon_parent_key"):
		return False
	if row.get("batch_no") or row.get("serial_no"):
		return False
	# A warehouse outside the branch only comes in when the cashier picked it.
	return not row.get("warehouse") or row.get("warehouse") in branch or cint(row.get("warehouse_manual"))


def _warehouse_order(item_code, branch, native):
	others = [warehouse for warehouse in branch if warehouse != native]
	try:
		from nextend.warehouse_group import resolve_stock_order

		others = resolve_stock_order(item_code, others)
	except ImportError:
		pass
	return ([native] if native in branch else []) + others


def warehouse_order(item_code, branch, native):
	"""Public wrapper of ``_warehouse_order``: session warehouse first, then the
	branch's others in restock order. Used by apps that split a delivery the same way."""
	return _warehouse_order(item_code, branch, native)


def _split_row(row, warehouses, remaining, whole_uoms, shortfall_to=None):
	"""One row per warehouse that supplies part of `row`, in `warehouses` order.
	What none of them has stays on ``shortfall_to`` (the first one by default)."""
	shortfall_to = shortfall_to or warehouses[0]
	factor = flt(row.get("conversion_factor")) or 1.0
	qty = flt(row.get("qty"))
	if qty <= 0:
		return [row]

	chunks = []
	left = qty
	for warehouse in warehouses:
		if left <= 0:
			break
		available = flt(remaining.get(warehouse)) / factor
		if row.get("uom") in whole_uoms:
			available = int(available)
		take = min(left, available)
		if take <= 0:
			continue
		chunks.append([warehouse, take])
		remaining[warehouse] = flt(remaining.get(warehouse)) - take * factor
		left -= take

	if left > 0:
		short = next((chunk for chunk in chunks if chunk[0] == shortfall_to), None)
		if short:
			short[1] += left
		elif shortfall_to == warehouses[0]:
			chunks.insert(0, [shortfall_to, left])
		else:
			chunks.append([shortfall_to, left])
		remaining[shortfall_to] = flt(remaining.get(shortfall_to)) - left * factor

	rows = []
	discount = flt(row.get("discount_amount"))
	for index, (warehouse, chunk_qty) in enumerate(chunks):
		new_row = dict(row, warehouse=warehouse, qty=chunk_qty)
		# discount_amount is the row total here (see update_invoice), not per unit
		new_row["discount_amount"] = discount * chunk_qty / qty
		if index:
			# The add on key must stay unique in an invoice; add ons and the
			# tinting of a tinted base (one machine job) follow the first chunk.
			job = new_row.get("custom_tinting_job") or new_row.get("custom_job_potongan")
			for field in ("custom_addon_key", "custom_hpp_tinta", "custom_tinting_job"):
				new_row.pop(field, None)
			if job:
				new_row["custom_job_potongan"] = job
		rows.append(new_row)
	return rows


def submit_split_sale(invoice, data, plan):
	"""Create, pay and submit one invoice per plan group in this transaction.

	Returns the first (primary) invoice's result with every invoice listed
	under ``invoices``, or a hold hook's response when the invoices have to
	wait as drafts.
	"""
	from pos_next.api.invoices import _set_payment_accounts, submit_invoice, update_invoice

	allow_credit = _validate_split_sale(invoice, data, plan)

	groups = plan["groups"]
	split_ref = frappe.generate_hash(length=10)
	header = {key: value for key, value in invoice.items() if key not in _PER_INVOICE_KEYS}
	discounts = _prorate(
		flt(invoice.get("discount_amount")), [_items_net(group["items"]) for group in groups]
	)

	drafts = []
	for index, group in enumerate(groups):
		payload = dict(
			header,
			company=group["company"],
			items=group["items"],
			payments=[],
			discount_amount=discounts[index],
			posa_split_ref=split_ref,
		)
		if index == 0 and invoice.get("coupon_code"):
			payload["coupon_code"] = invoice["coupon_code"]
		drafts.append(update_invoice(json.dumps(payload, default=str)))

	totals = [flt(draft.get("rounded_total")) or flt(draft.get("grand_total")) for draft in drafts]
	change = data.get("change_amount") or invoice.get("change_amount")
	credits = _allocate_credit(invoice, data, groups, totals)
	net_totals = [flt(total - sum(row["credit_to_redeem"] for row in rows), 2) for total, rows in zip(totals, credits, strict=True)]
	explicit = _explicit_transfers(invoice, groups, net_totals)
	if explicit:
		payments = _explicit_payments(invoice, groups, net_totals, explicit, change)
		for hook in frappe.get_hooks("pos_next_split_check_settlement"):
			frappe.get_attr(hook)(invoice, groups, explicit)
	else:
		payments = _split_payments(invoice.get("payments") or [], net_totals, groups, change=change)

	# A split basket may pay one company in full while the other still has COD due.
	# Only the child with a balance should carry the COD instruction.
	requested_cod = bool(cint(invoice.get("nextend_dikirim")) and cint(invoice.get("nextend_bayar_di_tempat")))
	balances = [
		flt(total - sum(flt(row.get("amount")) for row in rows), 2)
		for total, rows in zip(net_totals, payments, strict=True)
	]
	if requested_cod and not any(balance > 0 for balance in balances):
		frappe.throw(
			_("Nota sudah lunas. Matikan Bayar di Tempat (COD) atau kurangi pembayaran di kasir."),
			title=_("COD tanpa tagihan"),
		)

	for index, (draft, draft_payments) in enumerate(zip(drafts, payments, strict=True)):
		# Not through update_invoice again: it would re-derive row discounts from
		# the saved (per unit) discount_amount and move the totals just shared out.
		doc = frappe.get_doc("Sales Invoice", draft["name"])
		doc.set("payments", draft_payments)
		if requested_cod:
			doc.nextend_bayar_di_tempat = int(balances[index] > 0)
		if explicit:
			doc.nextend_transfer_per_tujuan = json.dumps(explicit["entries"])
			doc.nextend_kembalian_tunai = explicit["kembalian"][index]
		if credits[index]:
			for hook in frappe.get_hooks("pos_next_split_credit"):
				frappe.get_attr(hook)(doc, credits[index])
		_set_payment_accounts(doc.payments, doc.company)
		doc.flags.ignore_permissions = True
		doc.save()

	names = [draft["name"] for draft in drafts]
	for hook in frappe.get_hooks("pos_next_split_hold"):
		held = frappe.get_attr(hook)(names, invoice.get("offline_id"))
		if held:
			return dict(held, split_ref=split_ref, invoices=[{"name": name} for name in names])

	results = []
	for index, (name, draft_payments) in enumerate(zip(names, payments, strict=True)):
		child = {
			"doctype": "Sales Invoice",
			"name": name,
			"pos_profile": invoice.get("pos_profile"),
			"payments": draft_payments,
		}
		child_data = {}
		if index == 0:
			# Change and write-off belong to the primary invoice only.
			child_data["change_amount"] = data.get("change_amount") or invoice.get("change_amount")
			child_data["write_off_amount"] = data.get("write_off_amount") or invoice.get("write_off_amount")
			if invoice.get("coupon_code"):
				child["coupon_code"] = invoice["coupon_code"]
		if allow_credit:
			# One note of a down-payment sale may end up with no payment row.
			# submit_invoice re-checks the hook before allowing that.
			child_data["split_credit_sale"] = 1
		result = submit_invoice(invoice=child, data=child_data)
		result["company"] = groups[index]["company"]
		results.append(result)

	return dict(results[0], split_ref=split_ref, invoices=results)


def _parse_list(value):
	if isinstance(value, str):
		try:
			value = json.loads(value)
		except ValueError:
			return None
	return value if isinstance(value, list) else None


def _allocate_credit(invoice, data, groups, totals):
	"""Customer credit rows per invoice: each invoice's own company first, then
	what is left of every source goes to whatever the invoices still owe."""
	rows = _parse_list(data.get("customer_credit_dict") or invoice.get("customer_credit_dict")) or []
	result = [[] for _ in groups]
	if not rows:
		return result
	left = [flt(total, 2) for total in totals]
	sources = [
		{"row": row, "company": row.get("company"), "left": flt(row.get("credit_to_redeem"), 2)}
		for row in rows
		if flt(row.get("credit_to_redeem")) > 0
	]

	def take(source, index):
		used = flt(min(source["left"], left[index]), 2)
		if used <= 0:
			return
		source["left"] = flt(source["left"] - used, 2)
		left[index] = flt(left[index] - used, 2)
		mine = next((r for r in result[index] if r["credit_origin"] == source["row"].get("credit_origin")), None)
		if mine:
			mine["credit_to_redeem"] = flt(mine["credit_to_redeem"] + used, 2)
		else:
			result[index].append(
				{
					"type": source["row"].get("type"),
					"credit_origin": source["row"].get("credit_origin"),
					"credit_to_redeem": used,
				}
			)

	for index, group in enumerate(groups):
		for source in sources:
			if source["company"] == group["company"]:
				take(source, index)
	for source in sources:
		for index in range(len(groups)):
			take(source, index)
	if any(source["left"] > 0 for source in sources):
		frappe.throw(
			_("The customer credit chosen is more than this sale needs. Lower the credit amount."),
			title=_("Split Sale"),
		)
	return result


def _explicit_transfers(invoice, groups, totals):
	"""Entries of ``nextend_transfer_per_tujuan`` given as a list, with how every
	transfer is shared (``bagian``), or None for the older per-mode payload.

	Returns ``{"entries", "own", "pindah", "leftover", "saldo", "kembalian"}``; ``own`` is
	the transfer total per invoice, ``pindah`` the excess of one invoice's transfer that is
	paid as cash into the other invoice (change out of the first drawer), ``leftover`` what
	stays over per invoice, ``saldo`` (always zero now), ``kembalian`` the cash change
	handed back per invoice (the moved excess plus what stays over). ``pairs`` is kept empty: there is no
	intercompany payable/receivable any more.
	"""
	entries = _parse_list(invoice.get("nextend_transfer_per_tujuan"))
	if not entries:
		return None
	index_of = {group["company"]: i for i, group in enumerate(groups)}
	clean = []
	for entry in entries:
		amount = flt(entry.get("amount"), 2)
		if amount <= 0:
			continue
		if entry.get("company") not in index_of:
			frappe.throw(
				_("Transfer account of {0} does not belong to this sale.").format(entry.get("company")),
				title=_("Split Sale"),
			)
		# What stays over is always cash change (2026-12-20): stored as ticked, whatever the client sent.
		clean.append(dict(entry, amount=amount, kembalian_tunai=True))
	if not clean:
		return None
	count = len(groups)
	own = [0.0] * count
	for entry in clean:
		own[index_of[entry["company"]]] = flt(own[index_of[entry["company"]]] + entry["amount"], 2)
	excess = [max(0.0, flt(own[i] - totals[i], 2)) for i in range(count)]
	return {
		"entries": clean,
		"own": own,
		"excess": excess,
		"index_of": index_of,
		"pairs": [],
		"pindah": [],
		"leftover": [0.0] * count,
		"saldo": [0.0] * count,
		"kembalian": [0.0] * count,
	}


def _explicit_payments(invoice, groups, totals, explicit, change):
	"""Payment rows per invoice: explicit transfers on their own invoice, the other
	tenders (cash...) over what each invoice still owes, then the transfer excess
	becomes change that is paid as cash into the invoice still owed elsewhere."""
	count = len(groups)
	entries = explicit["entries"]
	modes = {entry.get("mode") for entry in entries}
	types = {p.get("mode_of_payment"): p.get("type") for p in invoice.get("payments") or []}
	for mode in modes:
		total = flt(sum(e["amount"] for e in entries if e.get("mode") == mode), 2)
		sent = flt(
			sum(flt(p.get("amount")) for p in invoice.get("payments") or [] if p.get("mode_of_payment") == mode), 2
		)
		if abs(total - sent) > 0.01:
			frappe.throw(
				_("The transfers listed for {0} ({1}) do not add up to the payment ({2}).").format(
					mode,
					frappe.format_value(total, {"fieldtype": "Currency"}),
					frappe.format_value(sent, {"fieldtype": "Currency"}),
				),
				title=_("Split Sale"),
			)
	rest = [p for p in invoice.get("payments") or [] if p.get("mode_of_payment") not in modes]
	remaining = [max(0.0, flt(totals[i] - explicit["own"][i], 2)) for i in range(count)]
	# The basket's change also holds the transfer excess; only cash overpaid is cash change here.
	cash_change = max(0.0, flt(sum(flt(p.get("amount")) for p in rest) - sum(remaining), 2))
	rows = _split_payments(rest, remaining, groups, change=cash_change) if rest else [[] for _ in groups]
	for i in range(count):
		per_mode = {}
		for entry in entries:
			if explicit["index_of"][entry["company"]] == i:
				per_mode[entry["mode"]] = flt(per_mode.get(entry["mode"], 0) + entry["amount"], 2)
		rows[i] = [
			_payment_row({"mode_of_payment": mode, "type": types.get(mode)}, amount)
			for mode, amount in per_mode.items()
		] + rows[i]

	paid = [flt(sum(r["amount"] for r in rows[i]), 2) for i in range(count)]
	owed = [max(0.0, flt(totals[i] - paid[i], 2)) for i in range(count)]
	cash_mode = _cash_mode(invoice)
	need = list(totals)
	leftover = [0.0] * count
	saldo = [0.0] * count
	for entry in entries:
		i = explicit["index_of"][entry["company"]]
		own_part = flt(min(entry["amount"], need[i]), 2)
		need[i] = flt(need[i] - own_part, 2)
		spare = flt(entry["amount"] - own_part, 2)
		entry["bagian"] = [{"company": entry["company"], "amount": own_part}]
		entry["lebih"] = spare
		entry.pop("pindah", None)
		if spare <= 0:
			continue
		# The excess leaves the account owner's drawer as change and is paid in cash into
		# the invoice of the other company that is still owed: no intercompany payable.
		target = next((j for j in range(count) if j != i and owed[j] > 0), None)
		if target is not None and cash_mode:
			j = target
			cover = flt(min(spare, owed[j]), 2)
			owed[j] = flt(owed[j] - cover, 2)
			left = flt(spare - cover, 2)
			entry["bagian"].append({"company": groups[j]["company"], "amount": spare, "tunai": 1})
			entry["pindah"] = {"company": groups[j]["company"], "amount": spare}
			entry["lebih"] = left
			explicit["pindah"].append({"from": entry["company"], "to": groups[j]["company"], "amount": spare})
			explicit["kembalian"][i] = flt(explicit["kembalian"][i] + spare, 2)
			_add_cash(rows[j], cash_mode, spare)
			spare, i = left, j
		if spare <= 0:
			continue
		leftover[i] = flt(leftover[i] + spare, 2)
		explicit["kembalian"][i] = flt(explicit["kembalian"][i] + spare, 2)
	explicit["leftover"] = leftover
	explicit["saldo"] = saldo
	return rows


def _cash_mode(invoice):
	"""Cash mode of payment used when change of a transfer is paid into another invoice."""
	for pay in invoice.get("payments") or []:
		if pay.get("type") == "Cash" and pay.get("mode_of_payment"):
			return pay["mode_of_payment"]
	profile = invoice.get("pos_profile")
	if profile:
		mode = frappe.db.get_value("POS Profile", profile, "posa_cash_mode_of_payment")
		if mode:
			return mode
		for row in frappe.get_all(
			"POS Payment Method", filters={"parent": profile}, pluck="mode_of_payment", order_by="idx"
		):
			if frappe.get_cached_value("Mode of Payment", row, "type") == "Cash":
				return row
	return frappe.db.get_value("Mode of Payment", {"type": "Cash", "enabled": 1}, "name")


def _add_cash(rows, mode, amount):
	row = next((r for r in rows if r.get("mode_of_payment") == mode), None)
	if row:
		row["amount"] = flt(row["amount"] + amount, 2)
	else:
		rows.append({"mode_of_payment": mode, "amount": flt(amount, 2), "type": "Cash"})


def _basket_total(invoice, plan):
	"""Gross basket total, falling back to the planned rows for a raw payload."""
	total = flt(invoice.get("rounded_total") or invoice.get("grand_total"))
	if total:
		return total
	rows = [row for group in plan["groups"] for row in group["items"]]
	return flt(_items_net(rows) - flt(invoice.get("discount_amount")))


def _validate_split_sale(invoice, data, plan):
	"""Reject what a split sale does not support yet.

	An installed app may allow credit/short payment through
	``pos_next_split_allow_credit`` (nextend does it for Boleh Cicilan
	customers); customer credit and loyalty points are never allowed. Returns
	whether the sale was allowed on credit, so the child invoices can be
	submitted without a payment row.
	"""
	companies = ", ".join(group["company"] for group in plan["groups"])
	allow_credit = any(
		frappe.get_attr(hook)(invoice) for hook in frappe.get_hooks("pos_next_split_allow_credit")
	)

	def get(key):
		return data.get(key) or invoice.get(key)

	def must_be_paid_in_full():
		frappe.throw(
			_("This sale is billed to several companies ({0}) and must be paid in full.").format(companies),
			title=_("Split Sale"),
		)

	if cint(get("is_return")):
		frappe.throw(_("Returns of a split sale are made per invoice."))
	if not allow_credit and (cint(get("is_credit_sale")) or get("receivable_account")):
		must_be_paid_in_full()
	if (flt(get("redeemed_customer_credit")) or get("customer_credit_dict")) and not frappe.get_hooks(
		"pos_next_split_credit"
	):
		frappe.throw(
			_("Customer credit cannot pay a sale billed to several companies ({0}).").format(companies),
			title=_("Split Sale"),
		)
	if cint(get("redeem_loyalty_points")) or flt(get("loyalty_points")):
		frappe.throw(
			_("Loyalty points cannot be used on a sale billed to several companies ({0}).").format(companies),
			title=_("Split Sale"),
		)

	# nextend: a delivered sale marked Bayar di Tempat is collected at the door,
	# so it may leave with a down payment or nothing paid at all.
	if cint(invoice.get("nextend_dikirim")) and cint(invoice.get("nextend_bayar_di_tempat")):
		return allow_credit

	if not allow_credit:
		paid = sum(flt(payment.get("amount")) for payment in invoice.get("payments") or [])
		paid -= flt(get("change_amount")) + flt(get("write_off_amount"))
		paid += flt(get("redeemed_customer_credit"))
		total = _basket_total(invoice, plan)
		if total > 0 and flt(paid - total) < 0:
			must_be_paid_in_full()
	return allow_credit


def _items_net(items):
	return sum(flt(row.get("qty")) * flt(row.get("rate")) for row in items)


def _prorate(amount, weights, precision=2):
	"""Split `amount` by `weights`; rounding remainder lands on the first share."""
	total = sum(weights)
	if not amount or not total:
		return [0.0] * len(weights)
	shares = [flt(amount * weight / total, precision) for weight in weights]
	shares[0] = flt(amount - sum(shares[1:]), precision)
	return shares


def _payment_order(groups):
	"""Invoice indexes to pay first, from the last installed hook.

	Hooks receive ``[{"company", "is_pkp"}, ...]`` in billing order and return
	invoice indexes. ``None`` means no app has an opinion, so the legacy order
	(primary invoice last) is kept.
	"""
	companies = [group["company"] for group in groups]
	flags = {
		row["name"]: row["is_pkp"]
		for row in frappe.get_all("Company", filters={"name": ["in", companies]}, fields=["name", "is_pkp"])
	}
	payload = [{"company": company, "is_pkp": flags.get(company)} for company in companies]
	order = None
	for hook in frappe.get_hooks("pos_next_split_payment_order"):
		chosen = frappe.get_attr(hook)(payload)
		if chosen:
			order = chosen
	return order


def _split_payments(payments, totals, groups, change=None):
	"""Apply an installed app's cash priority to mixed cash/transfer payments."""
	order = _payment_order(groups)
	modes = {p.get("mode_of_payment") for p in payments if flt(p.get("amount")) > 0}
	if len(groups) > 1 and len(modes) > 1:
		for hook in reversed(frappe.get_hooks("pos_next_split_cash_priority")):
			policy = frappe.get_attr(hook)() or {}
			cash_modes = modes.intersection(policy.get("cash_modes") or ())
			if not cash_modes or not (modes - cash_modes).intersection(policy.get("transfer_modes") or ()):
				continue
			first = set(policy.get("first_companies") or ())
			priority = [i for i, group in enumerate(groups) if group["company"] in first]
			if 0 < len(priority) < len(groups):
				priority.extend(i for i in range(len(groups)) if groups[i]["company"] not in first)
				return _allocate_cash_first(payments, totals, cash_modes, priority, order, change)
	return _allocate_payments(payments, totals, order=order)


def _allocate_cash_first(payments, totals, cash_modes, priority, order, change, precision=2):
	"""Pay preferred invoices with net cash, then allocate the remaining tender.

	The primary invoice retains the cash counted as change, as with the ordinary split.
	"""
	cash = [p for p in payments if p.get("mode_of_payment") in cash_modes and flt(p.get("amount")) > 0]
	other = [p for p in payments if p.get("mode_of_payment") not in cash_modes]
	cash_left = [flt(p.get("amount"), precision) for p in cash]
	available = max(0, flt(sum(cash_left) - max(0, flt(change)), precision))
	remaining = list(totals)
	cash_paid = [[0.0] * len(cash) for _ in totals]
	for invoice_index in priority:
		for pay_index, balance in enumerate(cash_left):
			used = flt(min(balance, available, remaining[invoice_index]), precision)
			if used <= 0:
				continue
			cash_paid[invoice_index][pay_index] = used
			cash_left[pay_index] = flt(balance - used, precision)
			remaining[invoice_index] = flt(remaining[invoice_index] - used, precision)
			available = flt(available - used, precision)

	for pay_index, balance in enumerate(cash_left):
		cash_paid[0][pay_index] = flt(cash_paid[0][pay_index] + balance, precision)
	allocated = _allocate_payments(other, remaining, order=order, precision=precision)
	return [
		[_payment_row(p, amount) for p, amount in zip(cash, cash_paid[i], strict=True) if amount > 0] + rows
		for i, rows in enumerate(allocated)
	]


def _allocate_payments(payments, totals, order=None, precision=2):
	"""Payment rows per invoice for one basket payment.

	Invoices are filled in ``order`` when given (e.g. PKP before non-PKP),
	otherwise from the second invoice onwards as before. The first (primary)
	invoice is always left until last and takes the rest, change included. A
	basket paid short (a down payment) pays the invoices in that order as far
	as the money goes, never more than was tendered.
	"""
	modes = [p for p in payments if flt(p.get("amount"))]
	per_invoice = [[] for _ in totals]
	left = {index: flt(p.get("amount")) for index, p in enumerate(modes)}
	unspent = sum(left.values())

	indices = (
		range(1, len(totals))
		if order is None
		else [index for index in order if index != 0 and 0 <= index < len(totals)]
	)
	for invoice_index in indices:
		due = min(totals[invoice_index], unspent)
		unspent = flt(unspent - due, precision)
		shares = _prorate(due, [flt(p.get("amount")) for p in modes], precision)
		for index, share in enumerate(shares):
			left[index] = flt(left[index] - share, precision)
			if share:
				per_invoice[invoice_index].append(_payment_row(modes[index], share))

	per_invoice[0] = [_payment_row(modes[index], amount) for index, amount in left.items() if amount > 0]
	return per_invoice


def _payment_row(payment, amount):
	return {
		"mode_of_payment": payment.get("mode_of_payment"),
		"amount": amount,
		"type": payment.get("type"),
	}
