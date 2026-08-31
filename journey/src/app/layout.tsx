import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Nexus — KI-Nachrichten',
  description: 'Faktenbasierte Nachrichten-Kuratierung aus 7 Quellen.',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="de">
      <body>{children}</body>
    </html>
  );
}
