// Platform facts from the preload bridge.
const bridge = (window as unknown as { ember: { platform: string } }).ember;
export const PLATFORM = bridge.platform as NodeJS.Platform;
export const isMac = PLATFORM === "darwin";
/** Label for the primary modifier: ⌘ on macOS, Ctrl elsewhere. */
export const MOD = isMac ? "⌘" : "Ctrl ";
