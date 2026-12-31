#!/bin/bash
set -euo pipefail
cd /opt/flora
git fetch origin
git reset --hard origin/main
docker compose up -d --build
echo "Deploy completed at $(date)"