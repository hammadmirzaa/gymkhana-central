import type { Metadata } from 'next';
import './globals.css';
import { AuthProvider } from '@/lib/auth';
import { ToastProvider } from '@/components/ui';
import { BRAND } from '@/lib/brand';

export const metadata: Metadata = {
  title: { default: BRAND.systemName, template: `%s | ${BRAND.systemName}` },
  description: `${BRAND.systemName} - management software for ${BRAND.club}`,
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>
        <AuthProvider>
          <ToastProvider>{children}</ToastProvider>
        </AuthProvider>
      </body>
    </html>
  );
}
