/**
 * POS item search rules. The server applies the same rules in SQL
 * (pos_next/services/item_search.py); both are tested against
 * pos_next/services/item_search_cases.json - change them together.
 *
 * No regex lookbehind: the worker must still parse on older phones.
 */

const UNIT_ALIASES = {
	kg: ["kgs", "kg"],
	l: ["liter", "ltr", "l/s", "lt", "ls", "l"],
	g: ["gram", "gr", "g"],
	ml: ["ml"],
	cc: ["cc"],
	mm: ["mm"],
	cm: ["cm"],
	m: ["m"],
};
const UNIT_OF = Object.fromEntries(
	Object.entries(UNIT_ALIASES).flatMap(([unit, aliases]) => aliases.map((a) => [a, unit]))
);
// Longest first, so "ltr" is not read as "l"
const ALL_UNITS = Object.keys(UNIT_OF).sort((a, b) => b.length - a.length);
const SIZE_IN_QUERY = new RegExp(
	`(^|[^a-z0-9./])(\\d+(?:[./]\\d+)?) ?(${ALL_UNITS.join("|")})(?![a-z0-9])`,
	"g"
);
const DECIMAL = /^\d+\.\d+$/;

const escapeRegex = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** Lowercase with a decimal comma as a dot */
export function foldText(text) {
	return String(text || "")
		.toLowerCase()
		.replace(/(\d),(?=\d)/g, "$1.");
}

export function normalizeText(text) {
	return foldText(text).replace(/\s+/g, " ").trim();
}

const squash = (text) => text.replace(/ /g, "");

export function parseQuery(query) {
	const text = normalizeText(query);
	const sizes = [];
	const rest = text.replace(SIZE_IN_QUERY, (match, before, num, unit) => {
		sizes.push({ num, unit: UNIT_OF[unit] });
		return `${before} `;
	});
	const words = rest.split(" ").filter(Boolean);
	return {
		text,
		// Barcodes are compared as typed, ignoring case
		barcode: String(query || "")
			.trim()
			.toLowerCase(),
		words,
		sizes,
		sizePatterns: sizes.map(
			({ num, unit }) =>
				new RegExp(
					`(^|[^0-9./])${escapeRegex(num)} *(?:${UNIT_ALIASES[unit].join("|")})(?![a-z])`
				)
		),
		wordRules: words.map((word) => {
			const decimal = DECIMAL.test(word);
			return {
				word,
				decimal,
				// A decimal must be a whole number: "2.5" is not part of "12.5"
				whole: decimal
					? new RegExp(`(^|[^0-9.])${escapeRegex(word)}(?![0-9])(?!\\.[0-9])`)
					: new RegExp(`(^|[^a-z0-9])${escapeRegex(word)}(?![a-z0-9])`),
			};
		}),
	};
}

/** Compact searchable form of a cached item */
export function buildEntry(item) {
	const attributes = Object.values(item.attributes || {}).map(foldText);
	const name = foldText(item.item_name);
	const brand = foldText(item.brand);
	const fields = [
		foldText(item.item_code),
		name,
		brand,
		foldText(item.item_group),
		foldText(String(item.description || "").replace(/<[^>]*>/g, " ")),
		...attributes,
	];
	const barcodes = (item.barcodes?.length ? item.barcodes : [item.barcode])
		.filter(Boolean)
		.flatMap((b) => String(b).toLowerCase().split(","));
	return {
		code: item.item_code,
		codeKey: normalizeText(item.item_code),
		nameKey: normalizeText(item.item_name),
		variantOf: normalizeText(item.variant_of),
		hasVariants: Boolean(item.has_variants),
		disabled: Boolean(item.disabled),
		barcodes,
		templateCode: item.variant_of,
		templateBarcodes: (item.template_barcodes || []).map((b) => String(b).toLowerCase()),
		// Newlines keep a word from matching across two fields
		spaced: fields.join("\n"),
		squashed: squash(fields.join("\n")),
		named: [name, ...attributes],
		brand,
	};
}

export function isExact(entry, query) {
	return (
		entry.codeKey === query.text ||
		entry.nameKey === query.text ||
		entry.barcodes.includes(query.barcode)
	);
}

export function matchesQuery(entry, query) {
	if (entry.barcodes.includes(query.barcode)) return true;
	// A template code lists its variants
	if (entry.variantOf && entry.variantOf === query.text) return true;
	return (
		query.wordRules.every((rule) =>
			rule.decimal ? rule.whole.test(entry.spaced) : entry.squashed.includes(rule.word)
		) && query.sizePatterns.every((size) => entry.named.some((text) => size.test(text)))
	);
}

function wordScore(entry, { word, decimal, whole }) {
	if (entry.named.some((text) => whole.test(text))) return 3;
	if (decimal) return whole.test(entry.brand) ? 1 : 0;
	if (entry.named.some((text) => squash(text).includes(word))) return 2;
	return squash(entry.brand).includes(word) ? 1 : 0;
}

const compare = (a, b) => (a < b ? -1 : a > b ? 1 : 0);

/** Entries that match, best first */
export function rankEntries(entries, query) {
	const ranked = [];
	for (const entry of entries) {
		if (!matchesQuery(entry, query)) continue;
		ranked.push({
			entry,
			exact: isExact(entry, query) ? 1 : 0,
			score: query.wordRules.reduce((sum, rule) => sum + wordScore(entry, rule), 0),
			starts: entry.nameKey.startsWith(query.text) ? 1 : 0,
		});
	}
	ranked.sort(
		(a, b) =>
			b.exact - a.exact ||
			b.score - a.score ||
			b.starts - a.starts ||
			compare(a.entry.nameKey, b.entry.nameKey) ||
			compare(a.entry.code, b.entry.code)
	);
	return ranked.map((r) => r.entry);
}
