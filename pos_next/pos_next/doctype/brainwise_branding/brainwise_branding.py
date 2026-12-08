# Copyright (c) 2025, BrainWise and contributors
# For license information, please see license.txt

"""Branding display settings managed through normal DocType permissions.

Modified 2026-12-08: remove master key protection and signature generation.
"""

from frappe.model.document import Document

# Keep the old RPC paths available for cached clients.
from pos_next.api.branding import get_branding_config, log_client_event, validate_branding


class BrainWiseBranding(Document):
	pass
