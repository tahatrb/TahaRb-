
import { defineConfig } from "astro/config";
import cloudflare from "@astrojs/cloudflare";

export default defineConfig({
  site: "https://taharb.com",
  output: "server",
  build: {
    format: "directory",
  },
  adapter: cloudflare(),
});
