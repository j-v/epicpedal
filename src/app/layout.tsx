import type { Metadata } from "next";
import { Ubuntu, Ubuntu_Mono, VT323, Instrument_Serif, Dancing_Script, IBM_Plex_Mono } from "next/font/google";
import { Providers } from "./providers";
import { SETTINGS_STORAGE_KEY } from "@/lib/settings-storage";
import "./globals.css";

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

// IBM Plex Mono: the mono for small chart chrome (legends, axis labels)
// — properly hinted, so it stays crisp at 10px where VT323's unhinted
// pixel face fuzzes on regular-DPI displays.
const ibmPlexMono = IBM_Plex_Mono({
  weight: ["400", "500"],
  subsets: ["latin"],
  variable: "--font-ibm-plex-mono",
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
// <html data-theme> before any content paints, so manual theme picks
// never flash. This must be a raw inline <script> in <head>: inline
// scripts execute synchronously during parsing, before first paint.
// The settings provider keeps the attribute in sync after hydration
//  (including system-scheme changes while in auto mode).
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
      // Server-side default so the pre-script parse window (and no-JS
      // browsers) get a defined theme; the head script and the settings
      // provider override it. suppressHydrationWarning accepts that the
      // script may have already rewritten the attribute at hydration.
      data-theme="light"
      suppressHydrationWarning
      className={`${ubuntu.variable} ${ubuntuMono.variable} ${vt323.variable} ${instrumentSerif.variable} ${dancingScript.variable} ${ibmPlexMono.variable} h-full antialiased`}
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeInitScript }} />
      </head>
      <body className="min-h-full flex flex-col">
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
