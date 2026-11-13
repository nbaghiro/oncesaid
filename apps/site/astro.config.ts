import { defineConfig } from "astro/config";

export default defineConfig({
    site: "https://oncesaid.app",
    output: "static",
    trailingSlash: "always",
    server: { host: "127.0.0.1", port: 8160 },
    devToolbar: { enabled: false },
});
