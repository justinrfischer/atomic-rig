import type { Metadata } from "next";
import { Plus_Jakarta_Sans } from "next/font/google";
import { Toaster } from 'sonner'
import { ClerkProvider } from "@clerk/nextjs";
import { ThemeProvider } from "@/components/ui/ThemeProvider";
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

const foucScript = `(function(){try{var t=localStorage.getItem('ar-theme');if(t==='dark'||t==='light'){document.documentElement.dataset.theme=t;}else if(window.matchMedia('(prefers-color-scheme: dark)').matches){document.documentElement.dataset.theme='dark';}}catch(e){}})();`

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const clerkPublishableKey =
    process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY || process.env.CLERK_PUBLISHABLE_KEY
  const hasClerkKey = Boolean(clerkPublishableKey)

  const inner = (
    <html lang="en" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: foucScript }} />
      </head>
      <body
        className={`${plusJakartaSans.variable} antialiased`}
        style={{ fontFamily: 'var(--font-jakarta), "Plus Jakarta Sans", sans-serif' }}
      >
        <ThemeProvider>
          {children}
          <Toaster
            position="bottom-right"
            toastOptions={{
              style: {
                background: 'var(--color-surface)',
                backdropFilter: 'blur(16px)',
                border: '1px solid var(--color-border-default)',
                color: 'var(--color-text-primary)',
                fontFamily: 'var(--font-jakarta), "Plus Jakarta Sans", sans-serif',
                borderRadius: '1rem',
              },
            }}
          />
        </ThemeProvider>
      </body>
    </html>
  )

  if (!hasClerkKey) {
    return inner
  }

  return (
    <ClerkProvider publishableKey={clerkPublishableKey}>
      {inner}
    </ClerkProvider>
  );
}
