import path from "node:path"
import { fileURLToPath } from "node:url"
import vue from "@vitejs/plugin-vue"
import { defineConfig } from "vite"

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..")
export default defineConfig({
	root,
	plugins: [vue()],
	resolve: {
		alias: [
			{
				find: "@/utils/apiWrapper",
				replacement: path.join(root, "tests/fixtures/operations-api.js"),
			},
			{ find: "@", replacement: path.join(root, "src") },
		],
	},
	server: { host: "127.0.0.1", port: 8083, strictPort: true },
})
