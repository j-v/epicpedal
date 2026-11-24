/**
 * localStorage key for user settings, shared by the settings context
 * (client) and the pre-paint theme-init script injected by the root
 * layout (server-rendered). This must stay a plain module with no
 * "use client" so both sides can import it.
 */
export const SETTINGS_STORAGE_KEY = "bike-dashboard-settings";
