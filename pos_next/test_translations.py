"""Guards translations/id.csv: a broken row silently shows English text in POS."""

import csv
import re
from pathlib import Path
from unittest import TestCase

PATH = Path(__file__).parent / "translations" / "id.csv"


class TestIndonesianTranslations(TestCase):
	@classmethod
	def setUpClass(cls):
		with PATH.open(encoding="utf-8", newline="") as handle:
			cls.rows = list(csv.reader(handle))

	def test_every_row_has_source_translation_context(self):
		self.assertEqual([row for row in self.rows if len(row) != 3], [])

	def test_no_backslash_quotes_or_stray_letters(self):
		# CSV doubles a quote (""); \" breaks the row. Arabic marks are typing accidents.
		bad = [row for row in self.rows if re.search(r'\\"|[\u0600-\u06ff]', "".join(row))]
		self.assertEqual(bad, [])

	def test_quoted_and_recent_strings_read_as_indonesian(self):
		translated = {row[0]: row[1] for row in self.rows if len(row) == 3}
		source = '"{0}" is not available in warehouse "{1}". Please select another warehouse.'
		self.assertEqual(translated[source], '"{0}" tidak tersedia di gudang "{1}". Silakan pilih gudang lain.')
		for key, value in (
			("View shift history", "Lihat riwayat shift"),
			("Shift History", "Riwayat Shift"),
		):
			self.assertEqual(translated[key], value)
