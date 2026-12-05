#!/usr/bin/env bash
set -euo pipefail

# One-command Google Cloud Run deployment for TapCheck (DefectLah)
# Reads defaults from .env (environment variables passed on the command line take precedence).
# Usage:
#   ./deploy-cloudrun.sh
#   PROJECT_ID="your-gcp-project" GEMINI_API_KEY="your-key" ./deploy-cloudrun.sh

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ENV_FILE="${ENV_FILE:-${SCRIPT_DIR}/.env}"

if [[ -f "${ENV_FILE}" ]]; then
  while IFS= read -r line || [[ -n "${line}" ]]; do
    line="${line%$'\r'}"
    line="${line#"${line%%[![:space:]]*}"}"
    [[ -z "${line}" || "${line}" == \#* ]] && continue

    if [[ "${line}" =~ ^export[[:space:]]+ ]]; then
      line="${line#export}"
      line="${line#"${line%%[![:space:]]*}"}"
    fi

    [[ "${line}" == *"="* ]] || continue

    key="${line%%=*}"
    val="${line#*=}"

    key="${key%"${key##*[![:space:]]}"}"
    val="${val#"${val%%[![:space:]]*}"}"
    val="${val%"${val##*[![:space:]]}"}"

    [[ "${key}" =~ ^[A-Za-z_][A-Za-z0-9_]*$ ]] || continue

    if [[ "${val}" == \"*\" && "${#val}" -ge 2 ]]; then
      val="${val:1:${#val}-2}"
    elif [[ "${val}" == \'*\' && "${#val}" -ge 2 ]]; then
      val="${val:1:${#val}-2}"
    fi

    if [[ -z "${!key:-}" ]]; then
      export "${key}=${val}"
    fi
  done < "${ENV_FILE}"
fi

PROJECT_ID="${PROJECT_ID:-$(gcloud config get-value project 2>/dev/null || true)}"
REGION="${REGION:-asia-southeast1}"
SERVICE_NAME="${SERVICE_NAME:-tapcheck-defectlah}"

if [[ -z "${PROJECT_ID}" ]]; then
  echo "Error: Set PROJECT_ID in .env, export it, or run 'gcloud config set project <PROJECT_ID>' first."
  exit 1
fi

if [[ -z "${GEMINI_API_KEY:-}" ]]; then
  echo "Error: Set GEMINI_API_KEY in .env or export it before running deploy-cloudrun.sh (never commit keys!)."
  exit 1
fi

echo "Deploying ${SERVICE_NAME} to Cloud Run (${REGION}) in project ${PROJECT_ID}..."
gcloud run deploy "${SERVICE_NAME}" \
  --project "${PROJECT_ID}" \
  --region "${REGION}" \
  --source "${SCRIPT_DIR}" \
  --allow-unauthenticated \
  --min-instances 1 \
  --max-instances 1 \
  --timeout 3600 \
  --memory 1Gi \
  --cpu 2 \
  --set-env-vars "GEMINI_API_KEY=${GEMINI_API_KEY}"

echo "Deployment complete!"
