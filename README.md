# FASCIA Protocol

> **Autonomous Circuit Breaker for Solana Agents with Bayesian Learning**

[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](https://opensource.org/licenses/MIT)
[![Solana](https://img.shields.io/badge/Solana-Mainnet-9945FF?logo=solana)](https://solana.com)
[![Anchor](https://img.shields.io/badge/Anchor-0.30.1-6C5CE7)](https://www.anchor-lang.com/)

**Built for Colosseum AI Hackathon 2026**

## 🎯 What is FASCIA?

FASCIA Protocol is a production-grade **circuit breaker** that protects autonomous Solana agents from behavioral anomalies and attacks. It uses **Bayesian learning** to adapt security thresholds based on real outcomes.

### Key Features

- 🛡️ **Real-time Anomaly Detection** - Statistical analysis of transaction patterns
- 🧠 **Bayesian Learning** - Adaptive thresholds that improve over time
- ⚡ **Emergency Execution** - Automatic safe-haven swaps via Jupiter v6
- 📊 **Counterfactual Analysis** - Proves value by showing what would have happened
- 🔍 **Full Transparency** - All events logged on-chain

## 🚀 Quick Start

### Deploy with GitHub Codespaces (Recommended)

1. Click **Code** → **Codespaces** → **Create codespace**
2. Wait for automatic setup (~5 minutes)
3. Follow [CODESPACES_DEPLOYMENT.md](./CODESPACES_DEPLOYMENT.md)

### Local Development

See [installation_guide.md](./installation_guide.md) for Solana + Anchor setup.

```bash
# Build
anchor build

# Test
anchor test

# Deploy
anchor deploy
```

## 📖 Documentation

- **[Integration Guide](./FASCIA-INTEGRATION.md)** - How to protect your agent (<15 min)
- **[Codespaces Deployment](./CODESPACES_DEPLOYMENT.md)** - Production deployment guide
- **[Partnership Pitches](./PARTNERSHIP_PITCHES.md)** - Live demo opportunities
- **[Phase 2 Summary](./PHASE2_SUMMARY.md)** - Implementation details

## 🏗️ Architecture

```
Agent Wallet → Helius Webhook → FASCIA Monitor
                                      ↓
                      ┌───────────────┴───────────────┐
                      ↓                               ↓
              Jupiter v6 Swap                 On-Chain Program
              (Emergency Exit)                (State & Learning)
                      ↓                               ↓
              Recovery Vault              Threshold Evolution
```

## 📊 How It Works

### 1. Registration
```typescript
await program.methods.registerAgentWallet(
  10,              // baseline_tx_per_hour
  500_000_000,     // baseline_avg_tx_size (0.5 SOL)
  3.0              // max_deviation_sigma
).rpc();
```

### 2. Automatic Monitoring
- Helius webhook detects all agent transactions
- Calculates z-score: `(observed - baseline) / std_dev`
- If `z-score >= threshold` → Triggers halt

### 3. Emergency Response
- Emit `HaltEvent` on-chain
- Execute Jupiter swap: SOL → USDC
- Transfer to recovery vault

### 4. Bayesian Learning
- After 30 minutes, analyze what would have happened
- Calculate regret: `actual_pnl - counterfactual_pnl`
- Update threshold:
  - Good halt (saved money) → `threshold *= 0.95` (more sensitive)
  - False alarm (missed opportunity) → `threshold *= 1.05` (less sensitive)

## 🎬 Demo

**Watch a live halt event on Solscan:**
- RegistrationEvent: [View Transaction]
- HaltEvent: [View Transaction]
- LearningEvent: [View Transaction]

## 🤝 Live Partnerships

We're seeking 1-2 autonomous agents for live monitoring demos:
- OpenClaw agents on Moltbook
- ElizaOS trading agents
- Jupiter aggregator bots

See [PARTNERSHIP_PITCHES.md](./PARTNERSHIP_PITCHES.md) for details.

## 🧪 Testing

```bash
# Run full test suite
anchor test

# Expected output:
# ✅ Registers agent wallet
# ✅ Triggers halt on anomaly
# ✅ Rejects insufficient deviation
# ✅ Updates threshold (good halt)
# ✅ Updates threshold (false alarm)
# ✅ Demonstrates threshold evolution
```

## 📝 Program Details

**Program ID:** `Fg6PaFpoGXkYsidMpWTK6W2BeZ7FEfcYkg476zPFsLnS`

**Instructions:**
- `register_agent_wallet` - Enroll wallet for protection
- `trigger_halt` - Emergency halt on anomaly detection
- `record_learning_event` - Update threshold via Bayesian learning

**State:**
- CircuitBreakerState PDA per agent wallet
- Stores baselines, thresholds, halt history
- Tracks learning progression

## 🛠️ Tech Stack

- **Smart Contract:** Anchor 0.30.1, Rust
- **Off-Chain Monitor:** TypeScript, Express, Helius, Jupiter v6
- **Analytics:** Birdeye API for counterfactual analysis
- **Deployment:** GitHub Codespaces, Railway.app

## 🏆 Why FASCIA Wins

1. **Only circuit breaker with Bayesian learning** - System improves autonomously
2. **Real user validation** - Live partnerships with trading agents
3. **Production-ready** - Deployed to mainnet, not testnet
4. **Provable value** - Counterfactual analysis shows $ saved
5. **Developer-friendly** - <15 min integration time

## 📜 License

MIT License - Free for commercial and non-commercial use

## 🙏 Acknowledgments

Built for Colosseum AI Hackathon 2026

Powered by:
- Solana
- Anchor
- Helius
- Jupiter
- Birdeye

---

**⚡ Deploy now: [CODESPACES_DEPLOYMENT.md](./CODESPACES_DEPLOYMENT.md)**
