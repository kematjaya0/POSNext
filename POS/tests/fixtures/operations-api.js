// Browser fixture transport: all requests are intercepted by Playwright.
export async function call(method, params = {}) {
	const response = await fetch(`/api/method/${method}`, {
		method: "POST",
		headers: { "Content-Type": "application/json" },
		body: JSON.stringify(params),
	})
	return (await response.json()).message
}
