import path from "node:path"
import { fileURLToPath } from "node:url"
import vue from "@vitejs/plugin-vue"
import frappeui from "frappe-ui/vite"
import { defineConfig } from "vite"

// Harness keranjang POS dengan beberapa baris satu base: komponen asli, API di-mock dari Playwright.
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..")
export default defineConfig({
	root,
	plugins: [frappeui({ lucideIcons: true, frappeProxy: false, jinjaBootData: false, buildConfig: false }), vue()],
	resolve: {
		alias: [
			{
				find: "@/utils/apiWrapper",
				replacement: path.join(root, "tests/fixtures/operations-api.js"),
			},
			{
				find: /^(\.\.?\/)+utils\/apiWrapper$/,
				replacement: path.join(root, "tests/fixtures/operations-api.js"),
			},
			{ find: "@", replacement: path.join(root, "src") },
		],
	},
	optimizeDeps: { entries: ["tests/fixtures/keranjang.html"], exclude: ["frappe-ui"], include: ["feather-icons", "debug"] },
	server: { host: "127.0.0.1", port: 8192, strictPort: true },
})
