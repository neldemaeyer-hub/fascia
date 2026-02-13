# FASCIA Protocol - GitHub Codespaces Deployment Guide

## 🚨 CRITICAL: 10 Hours Remaining

This guide gets FASCIA deployed to mainnet using GitHub Codespaces in **under 30 minutes**.

---

## Step 1: Push to GitHub (5 minutes)

```bash
cd c:\Users\Shadow\Desktop\fascia

# Initialize git if not already done
git init

# Add all files
git add .

# Commit
git commit -m "FASCIA Protocol - Production circuit breaker with Bayesian learning"

# Create GitHub repo (do this manually on GitHub.com or via CLI)
# Name: fascia-protocol

# Add remote
git remote add origin https://github.com/YOUR_USERNAME/fascia-protocol.git

# Push
git push -u origin main
```

**OR use GitHub Desktop:**
1. Open GitHub Desktop
2. Add repository: `c:\Users\Shadow\Desktop\fascia`
3. Commit all changes
4. Publish to GitHub as "fascia-protocol"

---

## Step 2: Launch Codespaces (2 minutes)

1. Go to your GitHub repository: `https://github.com/YOUR_USERNAME/fascia-protocol`
2. Click **Code** button (green button)
3. Click **Codespaces** tab
4. Click **Create codespace on main**

**Codespaces will automatically:**
- Install Solana CLI v1.18.4
- Install Anchor CLI v0.30.1
- Install all Node.js dependencies
- Configure Rust toolchain

Wait for setup script to complete (~5 minutes).

---

## Step 3: Create Deployment Keypair (2 minutes)

```bash
# In Codespaces terminal

# Create new keypair for deployment
solana-keygen new --outfile ~/.config/solana/deployer.json

# Set as default
solana config set --keypair ~/.config/solana/deployer.json

# Get public key
solana address

# IMPORTANT: Save this address and backup the keypair!
```

**For mainnet deployment:**
You need to fund this address with SOL for:
- Program deployment fees (~2-5 SOL)
- Transaction fees for testing

Transfer SOL to the address shown by `solana address`

---

## Step 4: Build Program (3 minutes)

```bash
# Build the smart contract
anchor build

# Verify it compiled successfully
ls -la target/deploy/

# You should see:
# - fascia.so (the compiled program)
# - fascia-keypair.json (program keypair)
```

**If build fails:**
```bash
# Clean and retry
anchor clean
cargo clean
anchor build
```

---

## Step 5: Deploy to Mainnet (5 minutes)

```bash
# Ensure you're on mainnet
solana config set --url mainnet-beta

# Check your balance
solana balance

# Deploy the program
anchor deploy

# SAVE THE PROGRAM ID that's output!
# It should match: Fg6PaFpoGXkYsidMpWTK6W2BeZ7FEfcYkg476zPFsLnS
# (or you can use a new one by updating declare_id! in lib.rs)
```

**Verify deployment:**
```bash
# Check program account
solana program show <PROGRAM_ID>

# View on Solscan
# https://solscan.io/account/<PROGRAM_ID>
```

---

## Step 6: Run Tests (Optional but Recommended) (5 minutes)

```bash
# Run tests on mainnet fork (or use devnet)
anchor test

# Or run specific test
anchor test --skip-local-validator
```

---

## Step 7: Register First Agent Wallet (3 minutes)

Create a test script:

```typescript
// scripts/register-agent.ts
import * as anchor from "@coral-xyz/anchor";
import { Program } from "@coral-xyz/anchor";
import { PublicKey } from "@solana/web3.js";
import { Fascia } from "../target/types/fascia";

async function main() {
  const provider = anchor.AnchorProvider.env();
  anchor.setProvider(provider);
  
  const program = anchor.workspace.Fascia as Program<Fascia>;
  const PROGRAM_ID = program.programId;
  
  // Your agent wallet (use a test wallet for demo)
  const agentWallet = new PublicKey("YOUR_TEST_WALLET_ADDRESS");
  
  // Baseline parameters
  const baselineTxPerHour = 10;
  const baselineAvgTxSize = new anchor.BN(500_000_000); // 0.5 SOL
  const maxDeviationSigma = 3.0;
  
  // Derive PDA
  const [circuitBreakerPDA] = PublicKey.findProgramAddressSync(
    [Buffer.from("circuit_breaker"), agentWallet.toBuffer()],
    PROGRAM_ID
  );
  
  console.log("Registering agent wallet:", agentWallet.toString());
  console.log("Circuit breaker PDA:", circuitBreakerPDA.toString());
  
  const tx = await program.methods
    .registerAgentWallet(baselineTxPerHour, baselineAvgTxSize, maxDeviationSigma)
    .accounts({
      circuitBreakerState: circuitBreakerPDA,
      agentWallet: agentWallet,
      authority: provider.wallet.publicKey,
      systemProgram: anchor.web3.SystemProgram.programId,
    })
    .rpc();
  
  console.log("✅ Registration successful!");
  console.log("Transaction:", tx);
  console.log("View on Solscan: https://solscan.io/tx/" + tx);
}

main().catch(console.error);
```

Run it:
```bash
ts-node scripts/register-agent.ts
```

---

## Step 8: Deploy Monitor Service (5 minutes)

**Option A: Deploy to Railway.app (Recommended)**

1. Go to https://railway.app
2. Click "New Project" → "Deploy from GitHub repo"
3. Select your `fascia-protocol` repository
4. Set environment variables:
   - `HELIUS_API_KEY`: Your Helius API key
   - `BIRDEYE_API_KEY`: Your Birdeye API key
   - `RECOVERY_VAULT_USDC`: USDC token account
   - `AUTHORITY_SECRET_KEY`: Your authority keypair (JSON format)
   - `PORT`: 3000

5. Railway will auto-deploy `monitor.ts`
6. Get the public URL from Railway dashboard

**Option B: Run locally in Codespaces**

```bash
# Set up environment
cp .env.example .env
nano .env  # Edit with your API keys

# Run monitor
npm run monitor

# In separate terminal, expose port
# Codespaces will auto-forward port 3000
```

---

## Step 9: Configure Helius Webhook (3 minutes)

```bash
# Use the Railway URL or Codespaces forwarded URL
curl -X POST https://api.helius.xyz/v0/webhooks \
  -H "Authorization: Bearer YOUR_HELIUS_API_KEY" \
  -H "Content-Type: application/json" \
  -d '{
    "webhookURL": "https://YOUR_MONITOR_URL/webhook/helius",
    "transactionTypes": ["Any"],
    "accountAddresses": ["Fg6PaFpoGXkYsidMpWTK6W2BeZ7FEfcYkg476zPFsLnS"],
    "webhookType": "enhanced"
  }'
```

---

## Step 10: Partnership Outreach (Parallel Task)

While monitor is running, execute partnership strategy:

1. **Moltbook.xyz** - Post in #solana-community:
   ```
   "FASCIA Protocol now LIVE on mainnet! First on-chain circuit breaker
   with Bayesian learning. Looking for 1-2 trading agents to monitor for
   6 hours as live safety demo. Zero risk, just observation. DM if interested!"
   ```

2. **ElizaOS Discord** - Post in #dev-chat:
   ```
   "Just deployed FASCIA - autonomous circuit breaker for Solana agents.
   Live on mainnet. Seeking ElizaOS agents for 6-hour monitored demo.
   Integration takes <15 min. Who wants free wallet protection?"
   ```

3. **Twitter** - Tweet:
   ```
   "🚨 FASCIA Protocol deployed to Solana mainnet!
   
   First circuit breaker with Bayesian learning for autonomous agents.
   
   ✅ Real-time anomaly detection
   ✅ Adaptive thresholds via counterfactual learning
   ✅ Zero-CPI emergency swaps
   
   Looking for live demo partners. DM if you run a trading agent!
   
   @Colosseum_org #SolanaAI"
   ```

---

## Timeline Summary (30 minutes total)

- ✅ **0-5 min**: Push to GitHub
- ✅ **5-7 min**: Launch Codespaces
- ✅ **7-12 min**: Wait for environment setup
- ✅ **12-14 min**: Create deployment keypair
- ✅ **14-17 min**: Build program
- ✅ **17-22 min**: Deploy to mainnet
- ✅ **22-27 min**: Register first agent
- ✅ **27-30 min**: Deploy monitor & configure webhook

**Remaining 9.5 hours:**
- Partnership outreach & live testing
- Capture HaltEvent on mainnet
- Execute LearningEvent
- Record demo video
- Generate threshold evolution chart
- Submit to Colosseum

---

## Troubleshooting

### "Insufficient funds for deployment"
- Transfer 5 SOL to deployment keypair address
- Check balance: `solana balance`

### "Program already deployed at this address"
- Either use existing program ID
- Or generate new keypair: `solana-keygen new --outfile target/deploy/fascia-keypair.json`
- Update `declare_id!` in lib.rs with new address

### "Anchor build fails"
- Run: `cargo update`
- Then: `anchor build --force`

### "Monitor webhook not receiving events"
- Verify webhook URL is publicly accessible
- Check Helius dashboard for webhook status
- Test endpoint: `curl https://YOUR_MONITOR_URL/webhook/helius`

---

## Success Criteria

✅ **Program deployed to mainnet** - Verifiable on Solscan  
✅ **At least 1 agent wallet registered** - RegistrationEvent emitted  
✅ **Monitor service running** - Helius webhook configured  
✅ **Partnership confirmed OR self-funded test** - Live demonstration ready  

**With 10 hours remaining, you'll have plenty of time to capture real events and create demo video!**

---

## Emergency Contacts

If deployment issues arise:
- Solana Discord: #developer-support
- Anchor Discord: #help
- Helius Discord: #dev-support

**GO GO GO! Time is money!** 🚀
