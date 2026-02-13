# FASCIA Protocol Integration Guide

> **Autonomous Circuit Breaker for Solana Agents**  
> Protect your agent wallets from behavioral anomalies with Bayesian learning

---

## Overview

FASCIA Protocol is an on-chain circuit breaker that monitors agent wallet behavior and triggers protective halts when anomalies are detected. The system uses Bayesian learning to adapt its sensitivity over time, reducing false positives while maintaining security.

### Key Features

- ✅ **Real-time Anomaly Detection** - Statistical analysis of tx frequency and volume
- ✅ **Adaptive Thresholds** - Bayesian updates based on counterfactual outcomes
- ✅ **Emergency Execution** - Optional Jupiter v6 integration for automatic safe-haven swaps
- ✅ **Full Transparency** - All events logged on-chain

---

## Quick Start (3 Steps)

### 1. Register Your Agent Wallet

```typescript
import * as anchor from "@coral-xyz/anchor";
import { Program } from "@coral-xyz/anchor";
import { Fascia } from "./target/types/fascia";

const program = anchor.workspace.Fascia as Program<Fascia>;
const PROGRAM_ID = new PublicKey("Fg6PaFpoGXkYsidMpWTK6W2BeZ7FEfcYkg476zPFsLnS");

// Define your agent's normal behavior
const baselineTxPerHour = 10;      // e.g., your bot makes ~10 tx/hour
const baselineAvgTxSize = 500_000_000; // e.g., 0.5 SOL per tx
const maxDeviationSigma = 3.0;     // Trigger halt at 3-sigma deviation

// Derive PDA for your agent wallet
const [circuitBreakerPDA] = PublicKey.findProgramAddressSync(
  [Buffer.from("circuit_breaker"), agentWallet.toBuffer()],
  PROGRAM_ID
);

// Register
const tx = await program.methods
  .registerAgentWallet(
    baselineTxPerHour,
    baselineAvgTxSize,
    maxDeviationSigma
  )
  .accounts({
    circuitBreakerState: circuitBreakerPDA,
    agentWallet: agentWallet,
    authority: monitoringAuthority.publicKey, // Your monitoring service
    systemProgram: anchor.web3.SystemProgram.programId,
  })
  .signers([monitoringAuthority])
  .rpc();

console.log("Registered! View on Solscan:", `https://solscan.io/tx/${tx}`);
```

### 2. Set Up Monitoring (Off-Chain)

```typescript
// Use the provided monitor.ts or integrate into your existing infrastructure
import { executeEmergencySwap, runCounterfactualAnalysis } from "./monitor";

// Configure environment variables
process.env.HELIUS_API_KEY = "your_helius_key";
process.env.BIRDEYE_API_KEY = "your_birdeye_key";
process.env.RECOVERY_VAULT_USDC = "your_usdc_token_account";

// Start monitoring service
npm run monitor
```

### 3. Observe and Learn

Once registered, FASCIA will:
- Monitor your agent's transaction patterns via Helius webhooks
- Trigger halts when `deviation_sigma >= current_threshold`
- Execute emergency swaps (if configured)
- Run counterfactual analysis to improve thresholds
- Emit learning events showing threshold evolution

---

## How It Works

### Architecture Diagram

```
┌─────────────────┐
│  Your Agent     │
│  Wallet         │
└────────┬────────┘
         │ Transactions
         ▼
┌─────────────────────────────────────┐
│  Helius Enhanced Webhook            │
│  (monitors all tx on agent wallet)  │
└────────┬────────────────────────────┘
         │ HaltEvent detected
         ▼
┌─────────────────────────────────────┐
│  FASCIA Monitor (monitor.ts)        │
│  ├─ Component A: Webhook Listener   │
│  ├─ Component B: Jupiter Executor   │
│  └─ Component C: Counterfactual AI  │
└────────┬────────────────────────────┘
         │
         ├─ Emergency Swap via Jupiter v6
         ├─ Counterfactual PnL Analysis
         └─ record_learning_event instruction
                   │
                   ▼
         ┌──────────────────┐
         │  FASCIA Program  │
         │  (on-chain)      │
         │  ├─ Update State │
         │  ├─ Adjust σ     │
         │  └─ Emit Event   │
         └──────────────────┘
```

### Statistical Model

**Anomaly Detection:**
```
z-score = (observed_value - baseline_mean) / baseline_std_dev

If z-score >= current_threshold → HALT
```

**Bayesian Threshold Update:**
```
regret = actual_pnl - counterfactual_pnl

If regret < 0 (good halt):
  current_threshold *= 0.95  // More sensitive
  
If regret > 0 (false alarm):
  current_threshold *= 1.05  // Less sensitive
  false_positive_count += 1

Clamp: 1.5 <= current_threshold <= 5.0
```

---

## Events & Monitoring

### Event 1: RegistrationEvent
```rust
pub struct RegistrationEvent {
    pub agent_wallet: Pubkey,
    pub timestamp: i64,
    pub baseline_tx_per_hour: u16,
    pub baseline_avg_tx_size: u64,
    pub max_deviation_sigma: f64,
}
```
**Emitted:** When agent wallet is first registered  
**Use:** Proof of enrollment for demos/audits

### Event 2: HaltEvent
```rust
pub struct HaltEvent {
    pub agent_wallet: Pubkey,
    pub reason: String,
    pub metrics: BehaviorMetrics,
    pub timestamp: i64,
    pub halt_index: u8,
}
```
**Emitted:** When anomaly triggers halt  
**Use:** Real-time alert for emergency response

### Event 3: LearningEvent
```rust
pub struct LearningEvent {
    pub agent_wallet: Pubkey,
    pub halt_index: u8,
    pub old_threshold: f64,
    pub new_threshold: f64,
    pub regret: f64,
    pub counterfactual_pnl: f64,
    pub actual_pnl: f64,
    pub false_positive_rate: f64,
    pub timestamp: i64,
}
```
**Emitted:** After counterfactual analysis completes  
**Use:** Track threshold evolution, measure performance

---

## Configuration Guide

### Choosing Baseline Parameters

**`baseline_tx_per_hour`:**
- Analyze your agent's historical activity
- Take median tx/hour over past 7 days
- Round to nearest integer

**`baseline_avg_tx_size`:**
- Calculate average transaction value in lamports
- Exclude outliers (top/bottom 5%)
- Use 30-day rolling average

**`max_deviation_sigma`:**
- **Conservative:** 2.0 (triggers easily, more false positives)
- **Balanced:** 3.0 (recommended for most agents)
- **Aggressive:** 4.0-5.0 (only extreme anomalies)

### Security Best Practices

1. **Authority Keypair:** Store securely (hardware wallet, KMS)
2. **Recovery Vault:** Use multi-sig for USDC destination
3. **Webhook Endpoint:** Use HTTPS with authentication
4. **Environment Variables:** Never commit `.env` to git
5. **Emergency Contacts:** Set up alerts for HaltEvents

---

## Testing & Validation

### Mainnet Testing Checklist

- [ ] Register wallet with real baseline metrics
- [ ] Verify RegistrationEvent on Solscan
- [ ] Trigger test halt with simulated anomaly
- [ ] Confirm HaltEvent emission
- [ ] Wait 30 min for counterfactual analysis
- [ ] Verify LearningEvent with threshold update
- [ ] Check false positive rate < 20%

### Monitoring Dashboard

Track these metrics in your monitoring system:
- Total halts triggered
- False positive rate
- Threshold evolution over time
- Average regret per halt
- Emergency swap success rate

---

## FAQ

**Q: Does FASCIA control my agent's private keys?**  
A: No. FASCIA only monitors transaction patterns. Emergency swaps require explicit keypair delegation (optional).

**Q: What if I want to change my baseline parameters?**  
A: Call `register_agent_wallet` again with new values. This resets the learning history.

**Q: Can I deregister my wallet?**  
A: Yes. Close the CircuitBreakerState PDA account to stop monitoring.

**Q: What happens during a Solana network outage?**  
A: Helius webhooks queue events. Monitor.ts processes them when network recovers.

**Q: Is the threshold learning permanent?**  
A: Yes, it's stored on-chain in `current_threshold`. Survives program upgrades.

---

## Support & Resources

- **Program ID:** `Fg6PaFpoGXkYsidMpWTK6W2BeZ7FEfcYkg476zPFsLnS`
- **GitHub:** [Your repo link]
- **Discord:** [Your support channel]
- **Docs:** [Full documentation link]

---

## License

MIT License - Free for commercial and non-commercial use
