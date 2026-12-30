/**
 * The "Ready" filter of the offline item queries, over an in-memory stand-in for Dexie.
 */
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const { tables } = vi.hoisted(() => ({ tables: { items: new Map() } }));

vi.mock("dexie", () => {
	const collection = (rows) => ({
		filter: (test) => collection(rows.filter(test)),
		offset: (n) => collection(rows.slice(n)),
		limit: (n) => collection(rows.slice(0, n)),
		toArray: async () => rows,
		count: async () => rows.length,
		each: async (visit) => rows.forEach(visit),
	});
	const table = (name) => {
		const map = (tables[name] ||= new Map());
		const rows = () => [...map.values()];
		return {
			filter: (test) => collection(rows().filter(test)),
			orderBy: (key) =>
				collection(rows().sort((a, b) => String(a[key]).localeCompare(String(b[key])))),
			where: (key) => ({
				equals: (value) => collection(rows().filter((r) => r[key] === value)),
				above: (value) => collection(rows().filter((r) => r[key] > value)),
			}),
			each: async (visit) => rows().forEach(visit),
			get: async (code) => map.get(code),
			bulkGet: async (codes) => codes.map((code) => map.get(code)),
			put: async (record) => map.set(record.item_code || record.key, record),
			bulkPut: async (records) => records.forEach((r) => map.set(r.item_code, r)),
			count: async () => map.size,
		};
	};
	return {
		default: class {
			tables = [{ name: "items" }];
			async open() {}
			table(name) {
				return table(name);
			}
			transaction(...args) {
				return args.at(-1)();
			}
		},
	};
});

const item = (item_code, actual_qty, over = {}) => ({
	item_code,
	item_name: item_code,
	item_group: "Cat",
	brand: "B",
	is_stock_item: 1,
	actual_qty,
	outside_qty: 0,
	...over,
});

let seq = 0;
const replies = new Map();
const send = async (type, payload = {}) => {
	const id = ++seq;
	await self.onmessage({ data: { type, payload, id } });
	const reply = replies.get(id);
	if (reply.type !== "SUCCESS") throw new Error(reply.payload.message);
	return reply.payload;
};
const codes = (rows) => rows.map((r) => r.item_code);

beforeAll(async () => {
	vi.stubGlobal("self", {
		postMessage: (message) => message.id && replies.set(message.id, message),
	});
	vi.stubGlobal("fetch", vi.fn(async () => ({ ok: false })));
	vi.stubGlobal("setInterval", vi.fn());
	await import("@/workers/offline.worker.js");
});

beforeEach(async () => {
	await send("SET_SHOW_VARIANTS_AS_ITEMS", { value: false });
	tables.items.clear();
	await send("CACHE_ITEMS", {
		items: [
			item("A-KOSONG", 0),
			item("B-ADA", 2),
			item("C-KOSONG", 0),
			item("D-LUAR", 0, { outside_qty: 1 }),
			item("E-JASA", 0, { is_stock_item: 0 }),
			item("F-PAKET-HABIS", 0, { is_stock_item: 0, is_bundle: true }),
			item("G-PAKET", 2, { is_stock_item: 0, is_bundle: true }),
			item("H-TPL-ADA", 0, { has_variants: 1 }),
			item("H-TPL-ADA-1", 3, { variant_of: "H-TPL-ADA" }),
			item("I-TPL-KOSONG", 0, { has_variants: 1 }),
			item("I-TPL-KOSONG-1", 0, { variant_of: "I-TPL-KOSONG" }),
			item("I-TPL-KOSONG-2", 9, { variant_of: "I-TPL-KOSONG", disabled: 1 }),
			item("J-TPL-TANPA-VARIAN", 0, { has_variants: 1 }),
		],
	});
});

const READY = ["B-ADA", "D-LUAR", "E-JASA", "G-PAKET", "H-TPL-ADA", "J-TPL-TANPA-VARIAN"];

describe("offline Ready filter", () => {
	it("filters before paging, so pages have no holes", async () => {
		const pages = [];
		for (const offset of [0, 4, 8]) {
			pages.push(
				codes(await send("SEARCH_ITEMS", { searchTerm: "", limit: 4, offset, ready: true }))
			);
		}
		expect(pages.flat()).toEqual(READY);
		expect(pages.map((p) => p.length)).toEqual([4, 2, 0]);
	});

	it("leaves the list as it was without the option", async () => {
		const rows = await send("SEARCH_ITEMS", { searchTerm: "", limit: 50 });
		expect(codes(rows)).toContain("A-KOSONG");
		expect(codes(rows)).toContain("I-TPL-KOSONG");
	});

	it("filters and counts a group, and keys the query cache by the option", async () => {
		const all = await send("SEARCH_ITEMS_BY_GROUP", { itemGroups: ["Cat"], limit: 50 });
		const ready = await send("SEARCH_ITEMS_BY_GROUP", {
			itemGroups: ["Cat"],
			limit: 50,
			ready: true,
		});
		expect(all.length).toBe(10);
		expect(codes(ready)).toEqual(READY);
		expect(await send("COUNT_ITEMS_BY_GROUP", { itemGroups: ["Cat"], ready: true })).toBe(6);
		expect(await send("COUNT_ITEMS_BY_GROUP", { itemGroups: [], ready: true })).toBe(6);
		expect(await send("COUNT_ITEMS_BY_GROUP", { itemGroups: ["Cat"] })).toBe(10);
	});

	it("filters a brand", async () => {
		const rows = await send("SEARCH_ITEMS_BY_BRAND", { brand: "B", limit: 50, ready: true });
		expect(codes(rows)).toEqual(READY);
	});

	it("filters a search before its limit", async () => {
		const rows = await send("SEARCH_ITEMS", {
			searchTerm: "kosong",
			limit: 50,
			lookup: false,
			ready: true,
		});
		expect(rows).toEqual([]);
		const first = await send("SEARCH_ITEMS", {
			searchTerm: "a",
			limit: 1,
			lookup: false,
			ready: true,
		});
		expect(first.length).toBe(1);
		expect(READY).toContain(first[0].item_code);
	});

	it("judges variants themselves when they are shown as items", async () => {
		await send("SET_SHOW_VARIANTS_AS_ITEMS", { value: true });
		const rows = await send("SEARCH_ITEMS", { searchTerm: "", limit: 50, ready: true });
		expect(codes(rows)).toContain("H-TPL-ADA-1");
		expect(codes(rows)).not.toContain("I-TPL-KOSONG-1");
		expect(codes(rows)).not.toContain("H-TPL-ADA");
	});

	it("does not answer from a stale cached page after a stock update", async () => {
		const query = { itemGroups: ["Cat"], limit: 50, ready: true };
		expect(codes(await send("SEARCH_ITEMS_BY_GROUP", query))).toContain("B-ADA");
		await send("UPDATE_STOCK_QUANTITIES", {
			stockUpdates: [{ item_code: "B-ADA", actual_qty: 0, outside_qty: 0 }],
		});
		expect(codes(await send("SEARCH_ITEMS_BY_GROUP", query))).not.toContain("B-ADA");
	});
});
