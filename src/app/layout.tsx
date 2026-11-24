import type { Metadata } from "next";
import Script from "next/script";
import { Ubuntu, Ubuntu_Mono, VT323, Instrument_Serif, Dancing_Script } from "next/font/google";
import { Providers } from "./providers";
import { SETTINGS_STORAGE_KEY } from "@/lib/settings-storage";
import "./globals.css";

// Ubuntu is the UI font everywhere; VT323 (the DEC VT320 terminal face)
// is reserved for heritage chrome (mini title bars, chunky buttons,
// legends, chart axis labels) — never for body copy or stat values.
// Terminal fonts keep digits and letters distinct at small sizes, so
// Z1/Z2/Z8-style labels stay legible.
const ubuntu = Ubuntu({
  weight: ["400", "500", "700"],
  subsets: ["latin"],
  variable: "--font-ubuntu",
});

const ubuntuMono = Ubuntu_Mono({
  weight: ["400", "700"],
  subsets: ["latin"],
  variable: "--font-ubuntu-mono",
});

// Single-weight (400) bitmap-style terminal font.
const vt323 = VT323({
  weight: "400",
  subsets: ["latin"],
  variable: "--font-vt323",
});

// Instrument Serif: the display face for the stacked header title.
// Single-weight (400) — never synthesize bold on it.
const instrumentSerif = Instrument_Serif({
  weight: "400",
  subsets: ["latin"],
  variable: "--font-instrument-serif",
});

// Variable script font — the "Millennium Edition" flourish.
const dancingScript = Dancing_Script({
  subsets: ["latin"],
  variable: "--font-dancing-script",
});

export const metadata: Metadata = {
  title: "EpicPedal: Enterprise Pedaling Intelligence Console",
  description: "Your cycling training stats from intervals.icu",
};

// Pre-paint theme resolution: reads the stored theme mode and sets
// <html data-theme> before any content renders, so manual theme picks
// never flash. The settings provider keeps the attribute in sync after
// hydration (including system-scheme changes while in auto mode).
const themeInitScript = `(function(){try{var m='auto';var s=localStorage.getItem(${JSON.stringify(
  SETTINGS_STORAGE_KEY
)});if(s){var p=JSON.parse(s);if(p&&typeof p.themeMode==='string'){m=p.themeMode;}}var d=m==='dark'||(m==='auto'&&window.matchMedia&&window.matchMedia('(prefers-color-scheme: dark)').matches);document.documentElement.dataset.theme=d?'dark':'light';}catch(e){document.documentElement.dataset.theme='light';}})();`;

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      suppressHydrationWarning
      className={`${ubuntu.variable} ${ubuntuMono.variable} ${vt323.variable} ${instrumentSerif.variable} ${dancingScript.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col">
        <Script
          id="theme-init"
          strategy="beforeInteractive"
          dangerouslySetInnerHTML={{ __html: themeInitScript }}
        />
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
