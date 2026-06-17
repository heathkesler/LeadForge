terraform {
  required_providers {
    aws = {
      source  = "hashicorp/aws"
      version = "~> 5.0"
    }
  }
}

provider "aws" {
  region = "us-east-1"
}

# ── Security Group ────────────────────────────────────────────────────────────
resource "aws_security_group" "leadforge" {
  name        = "leadforge-sg"
  description = "LeadForge web server"
  vpc_id      = "vpc-0ee711d37632582f5"

  ingress {
    description = "SSH"
    from_port   = 22
    to_port     = 22
    protocol    = "tcp"
    cidr_blocks = ["0.0.0.0/0"]
  }
  ingress {
    description = "HTTP"
    from_port   = 80
    to_port     = 80
    protocol    = "tcp"
    cidr_blocks = ["0.0.0.0/0"]
  }
  ingress {
    description = "HTTPS"
    from_port   = 443
    to_port     = 443
    protocol    = "tcp"
    cidr_blocks = ["0.0.0.0/0"]
  }
  egress {
    from_port   = 0
    to_port     = 0
    protocol    = "-1"
    cidr_blocks = ["0.0.0.0/0"]
  }

  tags = { Name = "leadforge-sg" }
}

# ── EC2 Instance ──────────────────────────────────────────────────────────────
resource "aws_instance" "leadforge" {
  ami                    = "ami-0c1fe732b5494dc14"   # Same AMI as VHS (Amazon Linux 2023)
  instance_type          = "t3.small"
  key_name               = "vg-key"
  subnet_id              = "subnet-08bd2664455585b62"
  vpc_security_group_ids = [aws_security_group.leadforge.id]

  root_block_device {
    volume_size = 20
    volume_type = "gp3"
    encrypted   = true
  }

  user_data = <<-EOF
    #!/bin/bash
    set -e
    yum update -y

    # Docker
    yum install -y docker
    systemctl enable docker
    systemctl start docker
    usermod -aG docker ec2-user

    # Docker Compose plugin
    mkdir -p /usr/local/lib/docker/cli-plugins
    curl -SL "https://github.com/docker/compose/releases/latest/download/docker-compose-linux-x86_64" \
      -o /usr/local/lib/docker/cli-plugins/docker-compose
    chmod +x /usr/local/lib/docker/cli-plugins/docker-compose

    # App directory
    mkdir -p /opt/leadforge
    chown ec2-user:ec2-user /opt/leadforge
  EOF

  tags = { Name = "leadforge" }
}

# ── Elastic IP (stable address across stop/start) ────────────────────────────
resource "aws_eip" "leadforge" {
  instance = aws_instance.leadforge.id
  domain   = "vpc"
  tags     = { Name = "leadforge-eip" }
}

# ── Outputs ───────────────────────────────────────────────────────────────────
output "public_ip" {
  description = "LeadForge server IP — update deploy.sh EC2_HOST with this value"
  value       = aws_eip.leadforge.public_ip
}

output "ssh_command" {
  value = "ssh -i ~/.ssh/vg-key.pem ec2-user@${aws_eip.leadforge.public_ip}"
}
