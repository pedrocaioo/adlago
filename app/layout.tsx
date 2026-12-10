import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "AD Lago | Uma igreja que ama Deus e pessoas",
  description: "Conheça a Assembleia de Deus Ministério AD Lago. Um lugar para conhecer a Deus, viver em comunidade e transformar vidas.",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="pt-BR"><body>{children}</body></html>;
}
