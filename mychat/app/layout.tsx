import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'MyChat',
  description: 'Bring-your-own-key chat with document creation and auto context management.',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
