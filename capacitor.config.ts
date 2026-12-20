import type { CapacitorConfig } from "@capacitor/cli";

const serverUrl = process.env.CAPACITOR_SERVER_URL?.trim();

const config: CapacitorConfig = {
  appId: "com.vitalos.coach",
  appName: "VitalOS",
  webDir: "mobile-shell",
  server: {
    androidScheme: "https",
    allowNavigation: ["*.vercel.app", "*.supabase.co"],
    ...(serverUrl
      ? {
          url: serverUrl,
          cleartext: serverUrl.startsWith("http://"),
        }
      : {}),
  },
  android: {
    backgroundColor: "#09090B",
  },
};

export default config;
