import { defineConfig } from "wxt";
import tailwindcss from "@tailwindcss/vite";

// See https://wxt.dev/api/config.html
export default defineConfig({
  manifest: ({ browser }) => {
    // Names/descriptions sourced from src/locales/<lang>.yml so the Chrome,
    // Edge, and Firefox store listings render in each user's language.
    const localized = {
      name: "__MSG_extName__",
      description: "__MSG_extDescription__",
      short_name: "__MSG_extShortName__",
      default_locale: "en",
    } as const;

    // Handle permissions differently for Chrome/Edge (MV3) vs Firefox (MV2)
    if (browser === "chrome" || browser === "edge") {
      return {
        ...localized,
        // "idle" tells when the screen is locked.
        // "scripting" draws the overlay. Neither shows a permission warning.
        permissions: ["storage", "tabs", "windows", "idle", "scripting"],
        // The default ("spanning") cannot show extension pages in incognito tabs,
        // so the block screen failed with ERR_BLOCKED_BY_CLIENT there.
        incognito: "split" as const,
        optional_host_permissions: [
          "https://api.groundedmomentum.com/*",
          // Only asked for when the overlay is turned on.
          "*://*/*"
        ],
      };
    } else {
      // Firefox MV2
      return {
        ...localized,
        permissions: ["storage", "tabs", "scripting"],
        optional_permissions: [
          "https://api.groundedmomentum.com/*",
          "*://*/*"
        ],
        
        browser_specific_settings: {
          gecko_android: {},
        },
      };
    }
  },
  extensionApi: "chrome",
  modules: ["@wxt-dev/module-react", "@wxt-dev/i18n/module"],
  srcDir: "src",
  // wxt 0.20 moved the default publicDir to <root>/public
  publicDir: "src/public",
  outDir: "dist",
  vite: () => ({
    plugins: [tailwindcss()],
  }),
});
