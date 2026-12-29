import path from "node:path"
import { fileURLToPath } from "node:url"
import vue from "@vitejs/plugin-vue"
import frappeui from "frappe-ui/vite"
import { defineConfig } from "vite"

// Harness alur Sales Order Kepala Toko: komponen asli, API di-mock dari Playwright.
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..")
export default defineConfig({
	root,
	plugins: [frappeui({ lucideIcons: true, frappeProxy: false, jinjaBootData: false, buildConfig: false }), vue()],
	resolve: { alias: { "@": path.join(root, "src") } },
	optimizeDeps: { entries: ["tests/fixtures/so-flow.html"], exclude: ["frappe-ui"], include: ["feather-icons", "debug"] },
	server: { host: "127.0.0.1", port: 8194, strictPort: true },
})
