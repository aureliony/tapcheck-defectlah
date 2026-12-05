#!/usr/bin/env bash
set -euo pipefail

# One-command Google Cloud Run deployment for TapCheck (DefectLah)
# Usage:
#   PROJECT_ID="your-gcp-project" GEMINI_API_KEY="your-key" ./deploy-cloudrun.sh

PROJECT_ID="${PROJECT_ID:-$(gcloud config get-value project 2>/dev/null || true)}"
REGION="${REGION:-asia-southeast1}"
SERVICE_NAME="${SERVICE_NAME:-tapcheck-defectlah}"

if [[ -z "${PROJECT_ID}" ]]; then
  echo "Error: Set PROJECT_ID or run 'gcloud config set project <PROJECT_ID>' first."
  exit 1
fi

if [[ -z "${GEMINI_API_KEY:-}" ]]; then
  echo "Error: Export GEMINI_API_KEY before running deploy-cloudrun.sh (never commit keys!)."
  exit 1
fi

echo "Deploying ${SERVICE_NAME} to Cloud Run (${REGION}) in project ${PROJECT_ID}..."
gcloud run deploy "${SERVICE_NAME}" \
  --project "${PROJECT_ID}" \
  --region "${REGION}" \
  --source . \
  --allow-unauthenticated \
  --min-instances 1 \
  --max-instances 1 \
  --timeout 3600 \
  --memory 1Gi \
  --cpu 2 \
  --set-env-vars "GEMINI_API_KEY=${GEMINI_API_KEY}"

echo "Deployment complete!"
