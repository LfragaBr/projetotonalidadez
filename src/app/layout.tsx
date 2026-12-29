import type { Metadata } from "next";
import { Great_Vibes } from "next/font/google";
import "./globals.css";

const headstockScript = Great_Vibes({
  weight: "400",
  subsets: ["latin"],
  display: "swap",
  variable: "--font-headstock-script"
});

export const metadata: Metadata = {
  title: "TONALIDADEZ — Analisador de tonalidade",
  description: "Identificação de tonalidade musical em tempo real."
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="pt-BR" className={`dark ${headstockScript.variable}`}><body>{children}</body></html>;
}
