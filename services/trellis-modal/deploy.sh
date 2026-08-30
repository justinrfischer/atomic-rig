#!/usr/bin/env bash
# Deploy the TRELLIS.2 Modal.com service
#
# Prerequisites:
#   1. Install Modal: pip install modal
#   2. Authenticate: modal token new
#   3. Create secrets:
#      modal secret create atomicrig-supabase \
#        SUPABASE_URL=https://your-project.supabase.co \
#        SUPABASE_SERVICE_ROLE_KEY=your-service-role-key
#
# Usage:
#   ./deploy.sh         # Deploy to production
#   ./deploy.sh --test  # Run local test

set -euo pipefail

cd "$(dirname "$0")"

if [[ "${1:-}" == "--test" ]]; then
    echo "🧪 Running local test..."
    modal run trellis_app.py
else
    echo "🚀 Deploying TRELLIS.2 service to Modal.com..."
    modal deploy trellis_app.py
    echo ""
    echo "✅ Deployed! The webhook endpoint URL will be shown above."
    echo "   Set MODAL_WEBHOOK_URL in your .env.local to that URL."
fi
