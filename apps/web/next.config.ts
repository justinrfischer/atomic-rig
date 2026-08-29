import type { NextConfig } from "next";
import { withSentryConfig } from "@sentry/nextjs";

const nextConfig: NextConfig = {
  reactCompiler: true,
  reactStrictMode: false, // Disabled to prevent WebGL context loss from double-mounting

  images: {
    remotePatterns: [
      {
        protocol: 'https',
        hostname: 'lnxxybtbqvpiugcamoqp.supabase.co',
        pathname: '/storage/v1/object/public/**',
      },
    ],
  },

  // Handle large file uploads (GLB files can be several MB)
  experimental: {
    serverActions: {
      bodySizeLimit: '10mb',
    },
  },
};

export default withSentryConfig(nextConfig, {
  // For all available options, see:
  // https://github.com/getsentry/sentry-webpack-plugin#options

  org: "robomill",
  project: "javascript-nextjs",

  // Only print logs for uploading source maps in CI
  silent: !process.env.CI,

  // For all available options, see:
  // https://docs.sentry.io/platforms/javascript/guides/nextjs/manual-setup/

  // Automatically annotate React components to show their full name in breadcrumbs and session replay
  reactComponentAnnotation: {
    enabled: true,
  },

  // Route browser requests to Sentry through a Next.js rewrite to circumvent ad-blockers.
  // This can increase your server load as well as your hosting bill.
  // Note: Check that the configured route will not match with your Next.js middleware, otherwise reporting of client-
  // side errors will fail.
  tunnelRoute: "/monitoring",

  // Controls source map generation for Sentry
  sourcemaps: { disable: true },

  // Source maps are disabled above, so there is nothing to attach a release to.
  // Skipping release creation avoids a build-time sentry-cli call that requires a
  // SENTRY_AUTH_TOKEN with `project:releases` scope (it was 403-ing on deploy).
  release: { create: false },

  // Automatically tree-shake Sentry logger statements to reduce bundle size
  disableLogger: true,

  // Enables automatic instrumentation of Vercel Cron Monitors. (Does not yet work with App Router route handlers.)
  // See the following for more information:
  // https://docs.sentry.io/product/crons/
  // https://vercel.com/docs/cron-jobs
  automaticVercelMonitors: true,
});
