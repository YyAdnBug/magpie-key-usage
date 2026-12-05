/// <reference types="vite/client" />

// The small bridge the plugin's service serves beside the page (bridge.js):
// Magpie's window keeps posting theme changes to the frame.
interface MagpieTheme {
  dark?: boolean;
  lang?: string;
  tokens?: Record<string, string>;
}

interface Window {
  magpie?: { onTheme?: (fn: (t: MagpieTheme) => void) => void };
}
