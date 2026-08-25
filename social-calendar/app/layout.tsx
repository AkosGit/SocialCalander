import type { Metadata } from "next";
import "./globals.css";
import { ServiceWorkerRegistrar } from "@/src/shell/ServiceWorkerRegistrar";

export const metadata: Metadata = {
  title: "Social Calendar",
  description: "Keep up with the people you care about.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body>
        {/* Root layout, not (app)'s: the shell is cached for /login and /offline too. */}
        <ServiceWorkerRegistrar />
        {children}
      </body>
    </html>
  );
}
