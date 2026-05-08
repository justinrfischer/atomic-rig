import type { Metadata } from "next";
import { Plus_Jakarta_Sans } from "next/font/google";
import { Toaster } from 'sonner'
import { ClerkProvider } from "@clerk/nextjs";
import "./globals.css";

const plusJakartaSans = Plus_Jakarta_Sans({
  variable: "--font-jakarta",
  subsets: ["latin"],
  weight: ["300", "400", "500", "600", "700"],
});

export const metadata: Metadata = {
  title: "Atomic Rig - Avatar Editor",
  description: 'Atomic Rig is a browser-based modular 3D avatar builder. Build, customize, and export 3D avatars — free, in your browser.',
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  // Resolve the publishable key from either env var name.
  // Vercel projects may use CLERK_PUBLISHABLE_KEY (no NEXT_PUBLIC_ prefix) for build-time
  // availability; we forward it explicitly so ClerkProvider can use it even without the
  // NEXT_PUBLIC_ variant being set.
  const clerkPublishableKey =
    process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY || process.env.CLERK_PUBLISHABLE_KEY
  const hasClerkKey = Boolean(clerkPublishableKey)

  const inner = (
    <html lang="en">
      <body
        className={`${plusJakartaSans.variable} antialiased`}
        style={{ fontFamily: 'var(--font-jakarta), "Plus Jakarta Sans", sans-serif' }}
      >
        {children}
        <Toaster
          position="bottom-right"
          toastOptions={{
            style: {
              background: 'rgba(255,255,255,0.85)',
              backdropFilter: 'blur(16px)',
              border: '1px solid rgba(59,130,246,0.3)',
              color: '#1a1f35',
              fontFamily: 'var(--font-jakarta), "Plus Jakarta Sans", sans-serif',
              borderRadius: '1rem',
            },
          }}
        />
      </body>
    </html>
  )

  if (!hasClerkKey) {
    // Render without Clerk provider during static builds where key is missing
    return inner
  }

  return (
    <ClerkProvider publishableKey={clerkPublishableKey}>
      {inner}
    </ClerkProvider>
  );
}
