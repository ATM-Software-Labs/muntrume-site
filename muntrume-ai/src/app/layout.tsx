import type { ReactNode } from "react";

export const metadata = {
  title: "Muntrume AI",
  description: "Setup Analyzer & Endurance Strategy Engine",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="es">
      <body>{children}</body>
    </html>
  );
}
