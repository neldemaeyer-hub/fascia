#!/bin/bash
set -e

echo "🚀 Setting up FASCIA Protocol development environment..."

# Install Solana CLI
echo "📦 Installing Solana CLI..."
sh -c "$(curl -sSfL https://release.solana.com/v1.18.4/install)"
export PATH="/home/vscode/.local/share/solana/install/active_release/bin:$PATH"

# Configure Solana for mainnet
solana config set --url mainnet-beta

# Install Anchor
echo "⚓ Installing Anchor CLI..."
cargo install --git https://github.com/coral-xyz/anchor avm --locked --force
avm install 0.30.1
avm use 0.30.1

# Install Node dependencies
echo "📦 Installing Node.js dependencies..."
npm install

# Verify installations
echo "✅ Verifying installations..."
solana --version
anchor --version
node --version
npm --version

echo "✨ FASCIA Protocol environment ready!"
echo "🔥 Next steps:"
echo "   1. Set up Solana keypair: solana-keygen new"
echo "   2. Request airdrop (devnet): solana airdrop 2"
echo "   3. Build program: anchor build"
echo "   4. Deploy: anchor deploy"
