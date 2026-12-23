"""POS item search rules, applied in SQL.

The device applies the same rules to its cached items
(POS/src/utils/itemSearchRules.js). Both are tested against
item_search_cases.json next to this file - change them together.
"""

import re

UNIT_ALIASES = {
	"kg": ["kgs", "kg"],
	"l": ["liter", "ltr", "l/s", "lt", "ls", "l"],
	"g": ["gram", "gr", "g"],
	"ml": ["ml"],
	"cc": ["cc"],
	"mm": ["mm"],
	"cm": ["cm"],
	"m": ["m"],
}
UNIT_OF = {alias: unit for unit, aliases in UNIT_ALIASES.items() for alias in aliases}
# Longest first, so "ltr" is not read as "l"
_ALL_UNITS = "|".join(sorted(UNIT_OF, key=len, reverse=True))
SIZE_IN_QUERY = re.compile(rf"(^|[^a-z0-9./])(\d+(?:[./]\d+)?) ?({_ALL_UNITS})(?![a-z0-9])", re.ASCII)
DECIMAL = re.compile(r"\d+\.\d+", re.ASCII)


def fold_text(text):
	"""Lowercase with a decimal comma as a dot."""
	return re.sub(r"(\d),(?=\d)", r"\1.", (text or "").lower())


def normalize_text(text):
	return re.sub(r"\s+", " ", fold_text(text)).strip()


def parse_query(query):
	"""Split a search text into words and whole sizes (``(number, unit)``)."""
	text = normalize_text(query)
	sizes = []

	def take(match):
		sizes.append((match[2], UNIT_OF[match[3]]))
		return match[1] + " "

	words = SIZE_IN_QUERY.sub(take, text).split()
	return {"text": text, "words": words, "sizes": sizes}


def _like(text):
	return "%" + _like_escape(text) + "%"


def _like_escape(text):
	return text.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")


def _regex_escape(text):
	return re.sub(r"([^\w\s])", r"\\\1", text)


def _whole_pattern(word):
	if DECIMAL.fullmatch(word):
		# A decimal must be a whole number: "2.5" is not part of "12.5"
		return rf"(^|[^0-9.]){_regex_escape(word)}(?![0-9])(?!\.[0-9])"
	return rf"(^|[^a-z0-9]){_regex_escape(word)}(?![a-z0-9])"


def _size_pattern(number, unit):
	return rf"(^|[^0-9./]){_regex_escape(number)} *({'|'.join(UNIT_ALIASES[unit])})(?![a-z])"


# SQL counterparts of fold_text / normalize_text / the device's field texts.
# No literal "%" may appear in these: the query is parameterised.
def _fold(column):
	return (
		f"LOWER(IF(INSTR(IFNULL({column}, ''), ','), "
		f"REGEXP_REPLACE({column}, '(?<=[0-9]),(?=[0-9])', '.'), IFNULL({column}, '')))"
	)


def _squash(expression):
	return f"REPLACE({expression}, ' ', '')"


_NAME = _fold("i.item_name")
_NAME_KEY = f"TRIM(REGEXP_REPLACE({_NAME}, '[[:space:]]+', ' '))"
_BRAND = _fold("i.brand")
_DESCRIPTION = _fold(
	"IF(INSTR(IFNULL(i.description, ''), '<'), REGEXP_REPLACE(i.description, '<[^>]*>', ' '), i.description)"
)
# Newlines keep a word from matching across two fields
_ALL_FIELDS = "CONCAT_WS(CHAR(10), {})".format(
	", ".join([_fold("i.name"), _NAME, _BRAND, _fold("i.item_group"), _DESCRIPTION])
)
_ATTRIBUTE = _fold("a.attribute_value")


def _any_attribute(condition):
	# Only variants carry attribute values; the guard skips the subquery for the rest.
	# EXISTS, not a join: an item is never returned once per attribute.
	return (
		"(IFNULL(i.variant_of, '') != '' AND EXISTS (SELECT 1 FROM `tabItem Variant Attribute` a "
		f"WHERE a.parent = i.name AND a.parenttype = 'Item' AND {condition}))"
	)


_BARCODE_MATCH = "EXISTS (SELECT 1 FROM `tabItem Barcode` b WHERE b.parent = i.name AND b.barcode = %s)"


def build_search(search_term):
	"""SQL for one search over ``tabItem i``.

	Returns ``(condition, condition_params, order_by, order_params)``.
	"""
	query = parse_query(search_term)
	barcode = search_term.strip()

	matches, params = [], []
	for word in query["words"]:
		if DECIMAL.fullmatch(word):
			pattern = _whole_pattern(word)
			matches.append(f"({_ALL_FIELDS} REGEXP %s OR {_any_attribute(_ATTRIBUTE + ' REGEXP %s')})")
			params += [pattern, pattern]
		else:
			like = _like(word)
			attribute = _any_attribute(_squash(_ATTRIBUTE) + " LIKE %s")
			matches.append(f"({_squash(_ALL_FIELDS)} LIKE %s OR {attribute})")
			params += [like, like]
	for number, unit in query["sizes"]:
		pattern = _size_pattern(number, unit)
		matches.append(f"({_NAME} REGEXP %s OR {_any_attribute(_ATTRIBUTE + ' REGEXP %s')})")
		params += [pattern, pattern]

	# A barcode or a template code (its variants) matches on its own
	condition = f"(({' AND '.join(matches) or '1 = 0'}) OR {_BARCODE_MATCH} OR LOWER(i.variant_of) = %s)"
	params += [barcode, query["text"]]

	scores, score_params = [], []
	for word in query["words"]:
		pattern = _whole_pattern(word)
		whole = f"{_NAME} REGEXP %s OR {_any_attribute(_ATTRIBUTE + ' REGEXP %s')}"
		if DECIMAL.fullmatch(word):
			scores.append(f"(CASE WHEN {whole} THEN 3 WHEN {_BRAND} REGEXP %s THEN 1 ELSE 0 END)")
			score_params += [pattern, pattern, pattern]
		else:
			like = _like(word)
			part = f"{_squash(_NAME)} LIKE %s OR {_any_attribute(_squash(_ATTRIBUTE) + ' LIKE %s')}"
			scores.append(
				f"(CASE WHEN {whole} THEN 3 WHEN {part} THEN 2 "
				f"WHEN {_squash(_BRAND)} LIKE %s THEN 1 ELSE 0 END)"
			)
			score_params += [pattern, pattern, like, like, like]

	exact = f"(LOWER(i.name) = %s OR {_NAME_KEY} = %s OR {_BARCODE_MATCH})"
	order_by = ", ".join(
		[
			f"{exact} DESC",
			*([f"{' + '.join(scores)} DESC"] if scores else []),
			f"({_NAME_KEY} LIKE %s) DESC",
			# Binary, so the order is the same as on the device
			f"CAST({_NAME_KEY} AS BINARY) ASC",
			"CAST(i.name AS BINARY) ASC",
		]
	)
	order_params = [query["text"], query["text"], barcode, *score_params, _like_escape(query["text"]) + "%"]

	return condition, params, order_by, order_params
