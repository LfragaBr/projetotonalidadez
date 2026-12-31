import type { Metadata } from "next";
import "./globals.css";


export const metadata: Metadata = {
  title: "TONALIDADEZ — Analisador de tonalidade",
  description: "Identificação de tonalidade musical em tempo real."
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="pt-BR" className="dark"><body>{children}</body></html>;
}
