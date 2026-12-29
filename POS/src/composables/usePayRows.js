/**
 * The Bayar step as the cashier sees it: one card per nota, one row per payment.
 *
 * The rows are a view over the dialog's own state, so every other flow keeps working:
 * - cash, QRIS, debit and the like are `paymentEntries` (one per mode of payment),
 * - customer credit is the `is_customer_credit` entry,
 * - a transfer is a `transferRows` item (one per physical transfer).
 * Buttons and edits change that state through the dialog's own functions, so the
 * payload sent to the server (payments + `nextend_transfer_per_tujuan`) is unchanged.
 */
import { computed, ref } from "vue";
import { allocate, planRemove, shrinkAfterCredit } from "@/utils/paymentAlloc";
import { modeCompanies } from "@/utils/transfer";
import { newRow, setRowAmount } from "@/utils/transferRows";

const round = (n) => Math.round((Number(n) || 0) * 100) / 100;
const HIDDEN_MODES = /cek|cheque|check|wire|draft/i;
const KIND_LABEL = {
	tunai: "Tunai",
	transfer: "Transfer",
	qris: "QRIS",
	debit: "Kartu debit",
	saldo: "Saldo pelanggan",
};

/** Short company name for sentences: "PT" or "CV" when the name says so. */
export function shortName(name) {
	const match = /(^|[\s,.(])(PT|CV)([\s,.)]|$)/i.exec(name || "");
	return match ? match[2].toUpperCase() : name;
}

/**
 * @param {Object} c what the dialog gives
 * @param {import("vue").Ref<Array>} c.groups saleSplit groups ({company, abbr, amount})
 * @param {() => string} c.company session company
 * @param {() => number} c.grandTotal
 * @param {() => Array|null} c.bills orderedTransferBills (delivery checkout)
 * @param {import("vue").Ref<Object|null>} c.transferSetup
 * @param {import("vue").Ref<Array>} c.transferRows
 * @param {import("vue").Ref<boolean>} c.transferManual
 * @param {import("vue").Ref<Array>} c.paymentEntries
 * @param {import("vue").Ref<Array>} c.paymentMethods
 * @param {import("vue").Ref<Array>} c.customerCredit credit sources
 * @param {import("vue").Ref<boolean>} c.creditEnabled
 * @param {import("vue").Ref<boolean>} c.walkIn
 * @param {import("vue").Ref<boolean>} c.oneModeOnly
 * @param {import("vue").Ref<Array>} c.hiddenModes modes that cannot be used (offline)
 * @param {import("vue").Ref<Array>} c.pkpCompanies companies with PPN
 * @param {import("vue").Ref<string>} c.customerLabel
 * @param {(method: Object) => boolean} c.isCash
 * @param {() => Object} c.rowDefaults
 * @param {() => void} c.applyRowsToPayments
 * @param {(method: Object, amount: number) => void} c.upsertEntry
 * @param {(text: string) => void} c.refuse
 * @param {(n: number) => string} c.money
 */
export function usePayRows(c) {
	const note = ref("");

	// -- notas -------------------------------------------------------------------
	const notas = computed(() => {
		const grand = round(c.grandTotal());
		const bills = c.bills();
		if (bills?.length) {
			const byCompany = new Map();
			for (const bill of bills) {
				byCompany.set(bill.company, round((byCompany.get(bill.company) || 0) + Number(bill.amount || 0)));
			}
			return [...byCompany].map(([company, total]) => nota(company, total));
		}
		const groups = c.groups.value?.length ? c.groups.value : [{ company: c.company(), amount: grand }];
		const net = groups.reduce((sum, g) => sum + g.amount, 0);
		const scale = net > 0 && grand > 0 ? grand / net : 1;
		const totals = groups.map((g) => round(g.amount * scale));
		if (net > 0 && grand > 0) totals[0] = round(grand - totals.slice(1).reduce((s, v) => s + v, 0));
		return groups.map((g, index) => nota(g.company, totals[index], g.is_pkp));
	});

	function nota(company, total, isPkp) {
		const pkp = c.pkpCompanies.value || (isPkp == null ? null : isPkp ? [company] : []);
		return {
			id: company,
			name: company,
			short: shortName(company),
			tag: pkp ? (pkp.includes(company) ? "dengan PPN" : "tanpa PPN") : "",
			total,
		};
	}
	const notaOf = (id) => notas.value.find((n) => n.id === id);

	/** Cash pays the companies the server serves first (the PT last), else the order of the notas. */
	const cashOrder = computed(() => {
		const first = c.transferSetup.value?.cash_priority?.first_companies || [];
		const ids = notas.value.map((n) => n.id);
		return [...ids.filter((id) => first.includes(id)), ...ids.filter((id) => !first.includes(id))];
	});

	// -- the kind of a mode of payment ---------------------------------------------------
	// Real transfers (checked by treasury when flagged) and every other non-cash mode with a
	// company account: both are rows tied to a company and share the same split of paid amount and change.
	// The setup lists every transfer mode in the system; a POS profile only offers its own
	// (e.g. Jember only has "Transfer Bank BCA (JB)", not the generic one).
	const profileModes = computed(
		() => new Set((c.paymentMethods.value || []).map((method) => method.mode_of_payment))
	);
	const availableTransferModes = computed(() =>
		(c.transferSetup.value?.modes || []).filter((mode) => profileModes.value.has(mode))
	);
	const realTransferModes = computed(() => new Set(availableTransferModes.value));
	const transferModes = computed(
		() => new Set([...(c.transferSetup.value?.modes || []), ...(c.transferSetup.value?.rute_modes || [])])
	);
	const routeCompanies = (mode) => modeCompanies(c.transferSetup.value, mode);
	/**
	 * Where money for a nota goes by this method: its own company's account, else the account
	 * of the other company in this sale (approved: the customer sends everything to one
	 * account). Never a company outside the sale.
	 */
	function homeFor(mode, company) {
		const fits = routeCompanies(mode);
		if (fits.includes(company)) return company;
		return notas.value.map((n) => n.id).find((id) => fits.includes(id)) || null;
	}
	function refuseNoAccount(mode) {
		const names = notas.value.map((n) => n.name).join(" dan ");
		c.refuse(
			`${mode} belum punya rekening ${names}. Pilih cara bayar lain, atau minta admin melengkapi rekeningnya.`
		);
	}
	function kindOf(mode) {
		const method = c.paymentMethods.value.find((m) => m.mode_of_payment === mode);
		if (method && c.isCash(method)) return "tunai";
		if (transferModes.value.has(mode)) return "transfer";
		if (/qris/i.test(mode)) return "qris";
		if (/debit|edc/i.test(mode)) return "debit";
		return "other";
	}

	function modeFor(company) {
		const modes = availableTransferModes.value;
		if (c.oneModeOnly.value) {
			const used = c.transferRows.value[0]?.mode || c.paymentEntries.value[0]?.mode_of_payment;
			if (used && modes.includes(used)) return used;
		}
		return (
			modes.find((mode) => routeCompanies(mode).includes(company)) ||
			modes.find((mode) => homeFor(mode, company)) ||
			modes[0] ||
			null
		);
	}
	const accountOf = (mode, company) => c.transferSetup.value?.rekening_mode?.[mode]?.[company] || null;

	// -- the rows ------------------------------------------------------------------------
	const rows = computed(() => {
		const out = [];
		const credit = c.paymentEntries.value.find((e) => e.is_customer_credit);
		if (credit) out.push({ id: "saldo", kind: "saldo", amount: credit.amount || 0, entry: credit });
		for (const entry of c.paymentEntries.value) {
			if (entry.is_customer_credit || transferModes.value.has(entry.mode_of_payment)) continue;
			out.push({
				id: `m:${entry.mode_of_payment}`,
				kind: kindOf(entry.mode_of_payment),
				mode: entry.mode_of_payment,
				amount: entry.amount || 0,
				entry,
			});
		}
		for (const row of c.transferRows.value) {
			out.push({
				id: `t:${row.id}`,
				kind: "transfer",
				mode: row.mode,
				to: row.company,
				amount: row.amount || 0,
				row,
			});
		}
		return out;
	});

	const creditPool = computed(() => {
		const pool = [];
		for (const source of c.customerCredit.value || []) {
			pool.push({ co: source.company || c.company(), amt: Number(source.available_credit || 0) });
		}
		return pool;
	});
	const allocInput = (list = rows.value) => ({
		notas: notas.value,
		rows: list.map(({ id, kind, to, amount }) => ({ id, kind, to, amount })),
		credit: creditPool.value,
		cashOrder: cashOrder.value,
	});
	const alloc = computed(() => allocate(allocInput()));

	// -- buttons ---------------------------------------------------------------------------
	const usable = computed(() =>
		c.paymentMethods.value.filter(
			(m) => !HIDDEN_MODES.test(m.mode_of_payment) && !c.hiddenModes.value.includes(m.mode_of_payment)
		)
	);
	const buttons = computed(() => {
		const list = [];
		const cash = usable.value.find((m) => c.isCash(m));
		if (cash) list.push({ key: "tunai", label: "Tunai", method: cash });
		if (realTransferModes.value.size && !c.hiddenModes.value.some((m) => realTransferModes.value.has(m))) {
			list.push({ key: "transfer", label: "Transfer" });
		}
		const qris = usable.value.find((m) => /qris/i.test(m.mode_of_payment) && !realTransferModes.value.has(m.mode_of_payment));
		if (qris) list.push({ key: "qris", label: "QRIS", method: qris });
		const debit = usable.value.find(
			(m) => /debit|edc/i.test(m.mode_of_payment) && !realTransferModes.value.has(m.mode_of_payment)
		);
		if (debit) list.push({ key: "debit", label: "Kartu debit", method: debit });
		return list;
	});
	const otherMethods = computed(() => {
		const taken = new Set(buttons.value.map((b) => b.method?.mode_of_payment));
		return usable.value.filter(
			(m) => !taken.has(m.mode_of_payment) && !c.isCash(m) && !realTransferModes.value.has(m.mode_of_payment)
		);
	});
	const creditLeft = computed(() => {
		const used = c.paymentEntries.value
			.filter((e) => e.is_customer_credit)
			.reduce((sum, e) => sum + (e.amount || 0), 0);
		const total = (c.customerCredit.value || []).reduce((sum, s) => sum + Number(s.available_credit || 0), 0);
		return Math.max(0, round(total - used));
	});
	const showCredit = computed(
		() =>
			c.creditEnabled.value &&
			!c.walkIn.value &&
			creditLeft.value > 0 &&
			!c.paymentEntries.value.some((e) => e.is_customer_credit)
	);

	// -- actions -----------------------------------------------------------------------------
	function refusedByOneMode(mode) {
		if (!c.oneModeOnly.value) return false;
		const other = c.paymentEntries.value.find((e) => e.mode_of_payment !== mode && (e.amount || 0) > 0);
		if (!other) return false;
		c.refuse(
			`Satu pembayaran Sales Order hanya satu metode bayar. Hapus pembayaran ${other.mode_of_payment} dulu.`
		);
		return true;
	}

	function add(key, method = null) {
		note.value = "";
		const total = alloc.value.totalKurang;
		const button = buttons.value.find((b) => b.key === key);
		const target = method || button?.method;
		if (key === "saldo") return addCredit();
		if (key === "transfer") return addTransfer();
		if (!target) return;
		if (transferModes.value.has(target.mode_of_payment)) return addRouted(target.mode_of_payment);
		if (refusedByOneMode(target.mode_of_payment)) return;
		if (total <= 0 && !c.paymentEntries.value.some((e) => e.mode_of_payment === target.mode_of_payment)) {
			note.value = "Semua nota sudah tertutup. Kecilkan nominal baris lain dulu.";
			return;
		}
		c.upsertEntry(target, total);
	}

	function addTransfer() {
		const owed = notas.value.filter((n) => alloc.value.kurang[n.id] > 0);
		if (!owed.length) {
			note.value = "Semua nota sudah tertutup. Kecilkan nominal baris lain dulu.";
			return;
		}
		const modes = availableTransferModes.value;
		if (!modes.length || refusedByOneMode(modeFor(owed[0].id))) return;
		const add = new Map();
		for (const nota of owed) {
			const mode = modeFor(nota.id);
			if (!mode) return;
			const home = homeFor(mode, nota.id);
			if (!home) return refuseNoAccount(mode);
			const key = JSON.stringify([home, mode]);
			add.set(key, (add.get(key) || 0) + alloc.value.kurang[nota.id]);
		}
		const rows = [...c.transferRows.value];
		for (const [key, amount] of add) {
			const [home, mode] = JSON.parse(key);
			rows.push(newRow(home, mode, round(amount), c.rowDefaults()));
		}
		c.transferRows.value = rows;
		c.transferManual.value = true;
		c.applyRowsToPayments();
	}

	/** A QRIS / debit / other non-cash row tied to a company, like a transfer row. */
	function addRouted(mode) {
		const owed = notas.value.filter((n) => alloc.value.kurang[n.id] > 0);
		if (!owed.length) {
			note.value = "Semua nota sudah tertutup. Kecilkan nominal baris lain dulu.";
			return;
		}
		if (refusedByOneMode(mode)) return;
		const add = {};
		for (const nota of owed) {
			const id = homeFor(mode, nota.id);
			if (!id) return refuseNoAccount(mode);
			add[id] = (add[id] || 0) + alloc.value.kurang[nota.id];
		}
		const rows = [...c.transferRows.value];
		for (const [id, amount] of Object.entries(add)) rows.push(newRow(id, mode, amount, c.rowDefaults()));
		c.transferRows.value = rows;
		c.transferManual.value = true;
		c.applyRowsToPayments();
	}

	function addCredit() {
		if (c.paymentEntries.value.some((e) => e.is_customer_credit)) {
			note.value = "Saldo pelanggan sudah dipakai.";
			return;
		}
		if (c.oneModeOnly.value) {
			c.refuse("Saldo pelanggan tidak bisa dipakai untuk Sales Order.");
			return;
		}
		const total = notas.value.reduce((sum, n) => sum + n.total, 0);
		const amount = Math.min(total, creditLeft.value);
		if (amount <= 0) return;
		c.paymentEntries.value.unshift({
			mode_of_payment: "Customer Credit",
			amount: round(amount),
			type: "Credit",
			is_customer_credit: true,
			credit_details: (c.customerCredit.value || []).map((source) => ({ ...source, credit_to_redeem: 0 })),
		});
		// Credit goes first: what the other rows now pay too much comes off them.
		for (const change of shrinkAfterCredit(allocInput())) writeAmount(change.id, change.amount);
		c.transferRows.value = c.transferRows.value.filter((r) => r.amount > 0);
		c.transferManual.value = c.transferRows.value.length > 0;
		c.applyRowsToPayments();
		dropEmptyEntries();
		note.value = "Saldo dipakai lebih dulu; nominal cara bayar lain dikecilkan.";
	}

	function dropEmptyEntries() {
		c.paymentEntries.value = c.paymentEntries.value.filter(
			(e) => e.is_customer_credit || (e.amount || 0) > 0 || transferModes.value.has(e.mode_of_payment)
		);
	}

	/** Set the amount of a row, whatever state it lives in. */
	function writeAmount(id, amount) {
		const row = rows.value.find((r) => r.id === id);
		if (!row) return;
		const value = Math.max(0, round(amount));
		if (row.kind === "transfer") {
			c.transferManual.value = true;
			c.transferRows.value = setRowAmount(c.transferRows.value, row.row.id, value);
			c.applyRowsToPayments();
		} else if (row.kind === "saldo") {
			row.entry.amount = Math.min(value, round(creditLeft.value + (row.entry.amount || 0)));
		} else {
			row.entry.amount = value;
		}
	}

	function setAmount(id, amount) {
		note.value = "";
		writeAmount(id, amount);
	}

	/** Edit a transfer row's data from the Bayar step (view id such as "t:3"). */
	function setField(id, field, value) {
		if (!["pengirim", "tanggal", "jam"].includes(field)) return;
		const target = rows.value.find((r) => r.id === id);
		if (!target || target.kind !== "transfer" || !target.row) return;
		target.row[field] = value;
	}

	function setJam(id, value) {
		setField(id, "jam", value);
	}

	function remove(id) {
		const row = rows.value.find((r) => r.id === id);
		if (!row) return;
		const plain = allocInput().rows;
		const plan = planRemove(plain, id, alloc.value);
		if (row.kind === "transfer") {
			c.transferRows.value = c.transferRows.value.filter((r) => r.id !== row.row.id);
			c.transferManual.value = c.transferRows.value.length > 0;
			c.applyRowsToPayments();
		} else {
			c.paymentEntries.value = c.paymentEntries.value.filter((e) => e !== row.entry);
		}
		note.value = "";
		for (const step of plan) {
			const target = rows.value.find((r) => r.id === step.id);
			if (!target) continue;
			writeAmount(step.id, (target.amount || 0) + step.add);
			note.value = `${c.money(step.add)} dipindah ke ${KIND_LABEL[target.kind] || target.mode}${
				target.to ? ` ${notaOf(target.to)?.name || ""}` : ""
			}.`;
		}
	}

	/** Cash quick buttons: "pas" = what is owed plus what this row already covers. */
	function quickCash(id, value) {
		const row = rows.value.find((r) => r.id === id);
		if (!row) return;
		if (value === "pas") {
			const covered = Object.values(alloc.value.cashTo).reduce((s, v) => s + v, 0);
			writeAmount(id, alloc.value.totalKurang + Math.min(row.amount, covered));
		} else {
			writeAmount(id, value);
		}
	}

	// -- what each row says --------------------------------------------------------------------
	const rowsView = computed(() => {
		const seen = {};
		return alloc.value.lines.map((line, index) => {
			const source = rows.value[index];
			const kind = source.kind;
			const key = `${kind}|${source.to || source.mode || ""}`;
			seen[key] = (seen[key] || 0) + 1;
			const plain = kind === "transfer" && !realTransferModes.value.has(source.mode);
			const base = kind === "other" || plain ? source.mode : KIND_LABEL[kind];
			const view = {
				id: source.id,
				kind,
				label: seen[key] > 1 ? `${base} ${seen[key]}` : base,
				amount: source.amount,
				to: source.to,
				toName: source.to ? notaOf(source.to)?.name : "",
				plain,
				account: kind === "transfer" ? accountOf(source.mode, source.to) : null,
				notaText:
					kind === "transfer" && notaOf(source.to)
						? `Untuk nota ${[notaOf(source.to).name, notaOf(source.to).tag].filter(Boolean).join(" · ")}`
						: "",
				bukti: source.row?.bukti || "",
				pengirim: source.row?.pengirim || "",
				tanggal: source.row?.tanggal || "",
				jam: source.row?.jam || "",
				uploading: Boolean(source.row?.uploading),
				tags: [],
				text: "",
				subtext: "",
				sources: [],
				quick: kind === "tunai",
				treasury: kind === "transfer" && (c.perluCek?.value || []).includes(source.mode),
			};
						if (kind === "tunai") {
				view.text = cashSentence();
			} else if (kind === "other" || kind === "qris" || kind === "debit") {
				view.text = cashSentence();
			} else if (kind === "saldo") {
				view.toName = c.customerLabel.value;
				view.sources = (c.customerCredit.value || []).map(
					(s) => `Retur ${s.credit_origin || s.name || ""}: ${c.money(Number(s.available_credit || 0))}`
				);
				view.subtext = "Tanpa cek treasury. Tidak bisa jadi kembalian tunai.";
				const parts = notas.value
					.filter((n) => line.used[n.id])
					.map((n) => `nota ${n.name} ${c.money(line.used[n.id])}`);
				if (parts.length) {
					view.tags.push({
						tone: "info",
						text: `Dipakai untuk ${parts.join(" + ")}.${
							line.cross ? ` ${c.money(line.cross)} saldo dari company lain dicatat antar perusahaan.` : ""
						}`,
					});
				}
				if (line.over > 0) {
					view.tags.push({
						tone: "warn",
						text: `Saldo hanya bisa dipakai sebesar tagihan. Kelebihan ${c.money(line.over)} tidak dipakai dan tetap jadi saldo pelanggan.`,
					});
				}
			}
			if (kind === "transfer") {
				if (line.pindah > 0 && line.pindahKe) {
					// One account takes more than its nota: say where all of it goes
					const who = notaOf(source.to);
					const tujuan = notaOf(line.pindahKe);
					const bagian = [
						line.own > 0 ? `nota ${who.short} ${c.money(line.own)}` : "",
						`nota ${tujuan.short} ${c.money(line.other)} dibayar tunai dari laci`,
						line.left > 0 ? `kembalian pelanggan ${c.money(line.left)}` : "",
					].filter(Boolean);
					const kalimat = bagian.join(", ");
					view.tags.push({
						tone: "info",
						text: `${plain ? source.mode : "Transfer"} masuk ke rekening ${who.short} ${c.money(source.amount)}. ${
							kalimat.charAt(0).toUpperCase() + kalimat.slice(1)
						}.`,
					});
				} else if (line.left > 0) {
					const recv = notaOf(line.leftAt || source.to);
					view.tags.push({
						tone: "ok",
						text: `Kembalian ke pelanggan ${c.money(line.left)} (tunai dari laci ${recv?.short || ""}).`,
					});
				}
			}
			return view;
		});
	});

	function cashSentence() {
		const parts = [...cashOrder.value]
			.filter((id) => alloc.value.cashTo[id])
			.map((id) => `${notaOf(id).short} ${c.money(alloc.value.cashTo[id])}`);
		if (!parts.length) return "";
		const order = notas.value.length > 1 ? ` (${notaOf(cashOrder.value[0]).short} lebih dulu)` : "";
		return `Menutup ${parts.join(" + ")}${order}`;
	}

	const notasView = computed(() =>
		notas.value.map((n) => ({
			...n,
			kurang: alloc.value.kurang[n.id],
			via: alloc.value.via[n.id],
			viaName: notas.value.find((o) => o.id !== n.id)?.name || "",
		}))
	);

	const paid = computed(() => round(rows.value.reduce((sum, r) => sum + (r.amount || 0), 0)));

	return {
		notas,
		notasView,
		rowsView,
		alloc,
		buttons,
		otherMethods,
		showCredit,
		creditLeft,
		paid,
		note,
		add,
		setAmount,
		setField,
		setJam,
		remove,
		quickCash,
		modeFor,
	};
}
