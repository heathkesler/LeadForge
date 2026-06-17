#!/usr/bin/env bash
# LeadForge — Deploy to EC2
# Usage:
#   bash deploy.sh          — sync code + rebuild changed containers
#   bash deploy.sh --full   — force rebuild all containers (slower, clears cache)
#   bash deploy.sh --down   — stop stack and remove containers/volumes

set -euo pipefail

# ── Config — update EC2_HOST after first terraform apply ─────────────────────
KEY="$HOME/.ssh/vg-key.pem"
REMOTE_DIR="/opt/leadforge"
COMPOSE_FILE="docker-compose.prod.yml"

# Read IP from terraform output if available, otherwise require manual set
if [ -f "terraform/terraform.tfstate" ]; then
  EC2_IP=$(terraform -chdir=terraform output -raw public_ip 2>/dev/null || echo "")
else
  EC2_IP=""
fi

if [ -z "$EC2_IP" ]; then
  echo "ERROR: Could not determine EC2 IP."
  echo "  Run: cd terraform && terraform apply"
  echo "  Then re-run this script."
  exit 1
fi

EC2_HOST="ec2-user@$EC2_IP"

FULL_BUILD=false
TAKE_DOWN=false
for arg in "$@"; do
  case $arg in
    --full) FULL_BUILD=true ;;
    --down) TAKE_DOWN=true ;;
  esac
done

echo "==> LeadForge deploy → $EC2_HOST:$REMOTE_DIR"

# ── 1. Sync source (exclude secrets and dev artifacts) ────────────────────────
echo "--> Syncing files..."
rsync -avz --progress \
  -e "ssh -i $KEY -o StrictHostKeyChecking=no" \
  --exclude='.env' \
  --exclude='.env.local' \
  --exclude='node_modules/' \
  --exclude='.git/' \
  --exclude='dist/' \
  --exclude='terraform/.terraform/' \
  --exclude='terraform/terraform.tfstate*' \
  --exclude='*.log' \
  --exclude='.DS_Store' \
  ./ "$EC2_HOST:$REMOTE_DIR/"

if $TAKE_DOWN; then
  echo "--> Stopping stack..."
  ssh -i "$KEY" "$EC2_HOST" "cd $REMOTE_DIR && docker compose -f $COMPOSE_FILE down -v"
  echo "==> Stack stopped."
  exit 0
fi

# ── 2. Rebuild and restart ─────────────────────────────────────────────────────
echo "--> Building and starting containers..."
if $FULL_BUILD; then
  ssh -i "$KEY" "$EC2_HOST" "
    cd $REMOTE_DIR
    docker compose -f $COMPOSE_FILE build --no-cache
    docker compose -f $COMPOSE_FILE up -d
  "
else
  ssh -i "$KEY" "$EC2_HOST" "
    cd $REMOTE_DIR
    docker compose -f $COMPOSE_FILE up -d --build
  "
fi

# ── 3. Health check ───────────────────────────────────────────────────────────
echo "--> Waiting for startup..."
sleep 10
ssh -i "$KEY" "$EC2_HOST" \
  "curl -sf http://localhost/health && echo ' — healthy' || echo ' — health check failed, check logs'"

echo ""
echo "==> Deploy complete."
echo "    LeadForge: http://$EC2_IP"
echo ""
echo "    View logs:"
echo "    ssh -i ~/.ssh/vg-key.pem $EC2_HOST"
echo "    docker compose -f $REMOTE_DIR/$COMPOSE_FILE logs -f"
