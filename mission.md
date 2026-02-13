MISSION: FASCIA PROTOCOL PHASE 2 - PRODUCTION DEPLOYMENT

GOAL: Deploy production-ready circuit breaker to mainnet within 12 hours. Target 95% win probability via real user validation.

---

1. ON-CHAIN PRIMITIVE (programs/fascia/src/lib.rs)

Implement THREE core instructions exactly as specified:

**INSTRUCTION A: register_agent_wallet**
- Function signature: `pub fn register_agent_wallet(ctx: Context<RegisterAgent>, baseline_tx_per_hour: u16, baseline_avg_tx_size: u64, max_deviation_sigma: f64) -> Result<()>`
- Creates CircuitBreakerState PDA keyed by agent_wallet pubkey
- Stores all baseline parameters in PDA
- Sets initial current_threshold = max_deviation_sigma
- Emits RegistrationEvent with wallet address and timestamp
- This proves enrollment for demo video

**INSTRUCTION B: trigger_halt**
- Function signature: `pub fn trigger_halt(ctx: Context<TriggerHalt>, observed_metrics: BehaviorMetrics, reason: String) -> Result<()>`
- CRITICAL VALIDATION: Requires observed_metrics.deviation_sigma >= state.current_threshold (reject if not met)
- Requires ctx.accounts.authority.key() == state.authority (only monitoring agent can call)
- Updates state.status to CircuitBreakerStatus::Halted
- Increments state.total_halts counter
- Adds HaltRecord to state.halt_history (keep last 10 only)
- Emits HaltEvent containing agent_wallet, reason, metrics, timestamp
- DOES NOT EXECUTE SWAPS - that happens off-chain in monitor.ts

**INSTRUCTION C: record_learning_event**
- Function signature: `pub fn record_learning_event(ctx: Context<RecordLearning>, halt_index: u8, counterfactual_pnl: f64, actual_pnl: f64) -> Result<()>`
- Calculates regret = actual_pnl - counterfactual_pnl
- Implements Bayesian threshold update:
  * If regret < 0.0 (good halt, saved money): state.current_threshold *= 0.95
  * If regret > 0.0 (false alarm, missed opportunity): state.current_threshold *= 1.05 AND state.false_positive_count += 1
- Clamps state.current_threshold between 1.5 and 5.0
- Updates halt_history[halt_index].counterfactual_outcome = Some(counterfactual_pnl)
- Sets state.last_learning_update = current_timestamp
- Emits LearningEvent with old_threshold, new_threshold, regret, false_positive_rate
- THIS IS THE "MOST AGENTIC" PROOF FOR JUDGES

**REQUIRED PDA SCHEMA:**
```rust
#[account]
pub struct CircuitBreakerState {
    pub authority: Pubkey,           // Monitoring agent that can trigger halts
    pub agent_wallet: Pubkey,        // Protected wallet address
    pub status: CircuitBreakerStatus, // Active or Halted
    pub baseline_tx_per_hour: u16,   // Normal transaction frequency
    pub baseline_avg_tx_size: u64,   // Normal transaction size in lamports
    pub max_deviation_sigma: f64,    // Initial threshold (e.g., 3.0 for 3-sigma)
    pub current_threshold: f64,      // Learned threshold via Bayesian updates
    pub total_halts: u32,            // Total halt count
    pub false_positive_count: u16,   // False alarm count
    pub halt_history: Vec<HaltRecord>, // Last 10 halt events with counterfactuals
    pub last_learning_update: i64,   // Unix timestamp of last learning event
    pub bump: u8,                    // PDA bump seed
}

#[derive(AnchorSerialize, AnchorDeserialize, Clone, Copy, PartialEq)]
pub enum CircuitBreakerStatus {
    Active,
    Halted,
}

#[derive(AnchorSerialize, AnchorDeserialize, Clone)]
pub struct HaltRecord {
    pub timestamp: i64,
    pub reason: String,
    pub metrics_at_halt: BehaviorMetrics,
    pub counterfactual_outcome: Option<f64>, // Populated by record_learning_event
}

#[derive(AnchorSerialize, AnchorDeserialize, Clone, Copy)]
pub struct BehaviorMetrics {
    pub tx_count_last_hour: u16,
    pub avg_tx_size: u64,
    pub deviation_sigma: f64,
}
```

**CRITICAL RULE:** DO NOT implement Jupiter CPI calls inside any instruction. All token swaps happen OFF-CHAIN via monitor.ts using Jupiter API.

---

2. OFF-CHAIN GOVERNOR (monitor.ts)

Implement THREE autonomous components:

**COMPONENT A: Helius Webhook Listener**
- Set up Enhanced Webhook at https://api.helius.xyz/v0/webhooks
- Monitor all transactions touching FASCIA_PROGRAM_ID
- Parse HaltEvent from transaction.meta.logMessages
- Extract agent_wallet, reason, metrics, timestamp from event
- Trigger Component B when HaltEvent detected

**COMPONENT B: Jupiter v6 Emergency Executor**
- When HaltEvent received, immediately:
  1. Query agent wallet token balance via Helius DAS API
  2. Fetch Jupiter quote: GET https://quote-api.jup.ag/v6/quote?inputMint=SOL&outputMint=USDC&amount={balance}&slippageBps=50
  3. Get swap transaction: POST https://quote-api.jup.ag/v6/swap with quoteResponse
  4. Deserialize VersionedTransaction, sign with agent keypair
  5. Submit to Helius RPC with priority fee
  6. Log transaction signature for demo video
- Recovery vault address: [specify USDC token account]

**COMPONENT C: Counterfactual Simulator**
- After each halt event (wait 30 minutes for market data):
  1. Query Birdeye API for price movement since halt timestamp
  2. Calculate hypothetical PnL if agent continued trading
  3. Compare to actual PnL (zero if halted, or recovery vault balance)
  4. Calculate regret = actual_pnl - counterfactual_pnl
  5. Call record_learning_event instruction with (halt_index, counterfactual_pnl, actual_pnl)
  6. Store result in database for threshold evolution chart

---

3. PARALLEL PARTNERSHIP SEARCH (while coding)

**TASK:** Use browser/search tools to identify 3 Solana DAO/agent projects for live integration.

**TARGET PLATFORMS:**
- Colosseum Discord #openclaw channel
- Twitter search: "OpenClaw agent" OR "ElizaOS Solana" (last 7 days)
- Moltbook.xyz community agents

**DELIVERABLE:** For each of 3 identified projects, draft this pitch:

"We built FASCIA Protocol - an on-chain circuit breaker that autonomously protects agent wallets from behavioral anomalies (tx spikes, volume surges). Can we monitor your [PROJECT NAME] agent for 6 hours on mainnet as a live safety demo for Colosseum hackathon? Zero risk - we just observe and log halt events. Interested?"

---

4. EXECUTION PRIORITIES

**HOUR 1-4:**
- Complete lib.rs implementation (all 3 instructions + PDA schema)
- Show me CircuitBreakerState definition for approval BEFORE continuing
- Run `anchor build` to verify compilation
- Identify 3 partnership targets and draft pitches

**HOUR 5-6:**
- Deploy to MAINNET (not devnet)
- Create program deployment transaction
- Register first test wallet with baseline metrics
- Verify RegistrationEvent on Solscan

**HOUR 7-8:**
- Deploy monitor.ts to production server
- Configure Helius webhook
- Test end-to-end flow with small transaction

**HOUR 9-10:**
- If DAO partnership confirmed: Monitor their wallet
- If no partnership: Deploy $500 personal capital and run stress test
- Capture at least 1 HaltEvent on mainnet
- Execute at least 1 LearningEvent showing threshold update

**HOUR 11-12:**
- Generate threshold evolution chart from learning events
- Record demo video showing real Solscan transactions
- Write integration docs (FASCIA-INTEGRATION.md)
- Submit project to Colosseum

---

EXECUTE NOW. Show me CircuitBreakerState PDA schema implementation first for validation before proceeding to instructions.

REMEMBER: NO Jupiter CPI in Anchor program. ALL swaps happen in TypeScript via API.