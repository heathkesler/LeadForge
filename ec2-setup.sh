#!/usr/bin/env bash
# LeadForge — First-time EC2 setup
# Run once from your local machine to prepare the EC2 instance:
#   bash ec2-setup.sh
#
# After this completes:
#   1. SSH in and fill out /opt/leadforge/.env
#   2. Run: bash deploy.sh

set -euo pipefail

EC2_HOST="ec2-user@54.161.87.248"
KEY="$HOME/.ssh/vg-key.pem"
REMOTE_DIR="/opt/leadforge"

echo "==> Setting up LeadForge on EC2..."

ssh -i "$KEY" "$EC2_HOST" bash <<'REMOTE'
  set -e

  # Docker should already be installed from VHS setup
  command -v docker || (
    echo "Installing Docker..."
    sudo yum update -y
    sudo yum install -y docker
    sudo systemctl enable docker
    sudo systemctl start docker
    sudo usermod -aG docker ec2-user
    echo "Docker installed. Log out and back in if you get permission errors."
  )

  # Create app directory
  sudo mkdir -p /opt/leadforge
  sudo chown ec2-user:ec2-user /opt/leadforge

  # Create empty .env if it doesn't exist (must be filled in before deploy)
  if [ ! -f /opt/leadforge/.env ]; then
    cat > /opt/leadforge/.env <<'ENV'
# Fill in all values before running deploy.sh
# See .env.prod.example for the full list
DB_NAME=leadforge
DB_USER=leadforge
DB_PASSWORD=CHANGE_ME
JWT_SECRET=CHANGE_ME_64_CHARS
ANTHROPIC_API_KEY=
SAM_API_KEY=
STRIPE_SECRET_KEY=
STRIPE_WEBHOOK_SECRET=
STRIPE_PRICE_STARTER_MONTH=
STRIPE_PRICE_GROWTH_MONTH=
STRIPE_PRICE_PROFESSIONAL_MONTH=
STRIPE_PRICE_ENTERPRISE_MONTH=
ENV
    echo "Created /opt/leadforge/.env — edit it before running deploy.sh"
  else
    echo ".env already exists, skipping."
  fi

  echo "EC2 setup done."
REMOTE

echo ""
echo "==> EC2 ready."
echo "    Next: SSH in and fill out /opt/leadforge/.env"
echo "    ssh -i ~/.ssh/vg-key.pem ec2-user@54.161.87.248"
echo "    nano /opt/leadforge/.env"
echo ""
echo "    Then deploy: bash deploy.sh"
echo ""
echo "    AWS Security Group: make sure port 3080 is open (TCP inbound)"
