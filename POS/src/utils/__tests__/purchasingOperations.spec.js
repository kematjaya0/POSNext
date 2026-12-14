// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

const mocks = vi.hoisted(() => ({ ensure: vi.fn(), refresh: vi.fn() }))
vi.mock("@/utils/apiWrapper", () => ({ call: vi.fn() }))
vi.mock("@/utils/csrf", () => ({
	ensureCSRFToken: mocks.ensure,
	forceRefreshCSRFToken: mocks.refresh,
}))
vi.mock("@/utils/errorHandler", () => ({
	parseError: (error) => ({ message: error.message || error.exc_type }),
}))
import { newRequestKey, sendOperation } from "@/utils/purchasingOperations"

beforeEach(() => {
	vi.resetAllMocks()
	mocks.ensure.mockResolvedValue(true)
	mocks.refresh.mockResolvedValue(true)
	window.csrf_token = "token"
	vi.stubGlobal("fetch", vi.fn())
})
afterEach(() => vi.unstubAllGlobals())
const response = (message, status = 200, extra = {}) => ({
	ok: status < 400,
	status,
	json: async () => ({ message, ...extra }),
})

describe("Pengiriman operasional", () => {
	it("mengirim MR melalui POST dengan token CSRF dan identitas percobaan", async () => {
		fetch.mockResolvedValue(response({ name: "MR-1" }))
		const key = newRequestKey()
		await expect(
			sendOperation("api.create_request", {
				warehouse: "WH-A",
				items: [{ item_code: "CAT", qty: 6 }],
				request_key: key,
			}),
		).resolves.toEqual({ name: "MR-1" })
		const [url, options] = fetch.mock.calls[0]
		expect(url).toContain("nextend.purchasing.api.create_request")
		expect(options.method).toBe("POST")
		expect(options.cache).toBe("no-store")
		expect(options.headers["X-Frappe-CSRF-Token"]).toBe("token")
		expect(options.body.get("request_key")).toBe(key)
		expect(JSON.parse(options.body.get("items"))).toEqual([
			{ item_code: "CAT", qty: 6 },
		])
	})
	it("memisahkan bukti multipart tiap surat jalan", async () => {
		fetch.mockResolvedValue(response({ name: "CHECK-1" }))
		const first = new File(["a"], "sj-a.pdf"),
			second = new File(["b"], "sj-b.pdf")
		await sendOperation(
			"receiving.submit_check",
			{ request_key: "same-key", deliveries: [{}, {}] },
			[[first], [second]],
		)
		const body = fetch.mock.calls[0][1].body
		expect(body.getAll("photos").map((f) => f.name)).toEqual(["sj-a.pdf"])
		expect(body.getAll("photos_1").map((f) => f.name)).toEqual(["sj-b.pdf"])
	})
	it("memperbarui token CSRF sekali dan mengirim ulang badan yang sama", async () => {
		fetch
			.mockResolvedValueOnce(
				response(null, 403, { exc_type: "CSRFTokenError" }),
			)
			.mockResolvedValueOnce(response({ name: "MR-1" }))
		await sendOperation("api.create_request", { request_key: "same-key" })
		expect(mocks.refresh).toHaveBeenCalledTimes(1)
		expect(fetch).toHaveBeenCalledTimes(2)
		expect(fetch.mock.calls[0][1].body).toBe(fetch.mock.calls[1][1].body)
	})
	it("menandai koneksi putus atau respons rusak sebagai hasil yang belum pasti", async () => {
		fetch.mockRejectedValueOnce(new TypeError("Failed to fetch"))
		await expect(sendOperation("api.create_request", {})).rejects.toMatchObject(
			{ uncertain: true },
		)
		fetch.mockResolvedValueOnce({
			ok: true,
			status: 200,
			json: async () => {
				throw new SyntaxError()
			},
		})
		await expect(sendOperation("api.create_request", {})).rejects.toMatchObject(
			{ uncertain: true },
		)
	})
	it("mempertahankan exception versi PO agar form menawarkan perbarui PO", async () => {
		fetch.mockResolvedValue(
			response(null, 417, { exc_type: "TimestampMismatchError" }),
		)
		await expect(
			sendOperation("receiving.submit_check", {}, [[]]),
		).rejects.toMatchObject({
			exc_type: "TimestampMismatchError",
			uncertain: false,
		})
	})
	it("menghasilkan UUID valid ketika randomUUID tidak tersedia pada alamat HTTP", () => {
		const cryptoFallback = {
			getRandomValues: (array) => {
				array.fill(7)
				return array
			},
		}
		vi.stubGlobal("crypto", cryptoFallback)
		expect(newRequestKey()).toMatch(
			/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/,
		)
	})
})
