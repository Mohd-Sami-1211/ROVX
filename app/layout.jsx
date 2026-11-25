import "./globals.css";

export const metadata = {
  metadataBase: new URL("https://rovx-bhaderwah-26.pink-lynx-7952.chatgpt.site"),
  title: "ROVX–Bhaderwah 26 | Born for the wild. | 13 December 2026",
  description: "ROVX brings off-road car and motorcycle racing to Jai Valley, Bhaderwah, on 13 December 2026. Presented by bagspackgo in collaboration with Bhaderwah Development Authority and Northstar Motorsports.",
  openGraph: { title: "ROVX–Bhaderwah 26", description: "Off-road racing at Jai Valley, Bhaderwah, on 13 December 2026.", images: ["/media/jeep-bike-eclipse.webp"], type: "website" },
  icons: { icon: "/favicon.svg" },
};
export default function RootLayout({ children }) {
  return <html lang="en"><body>{children}</body></html>;
}
