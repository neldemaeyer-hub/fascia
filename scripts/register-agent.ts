import * as anchor from "@coral-xyz/anchor";
import { Program } from "@coral-xyz/anchor";
import { PublicKey, Keypair } from "@solana/web3.js";
import { Fascia } from "../target/types/fascia";
import fs from "fs";

async function main() {
    // Set up provider (uses default Solana config)
    const provider = anchor.AnchorProvider.env();
    anchor.setProvider(provider);

    const program = anchor.workspace.Fascia as Program<Fascia>;
    const PROGRAM_ID = program.programId;

    console.log("🚀 FASCIA Protocol - Agent Registration");
    console.log("=".repeat(50));
    console.log("Program ID:", PROGRAM_ID.toString());
    console.log("Authority:", provider.wallet.publicKey.toString());

    // CONFIGURE THIS: Your agent wallet address
    // For demo, you can use your own wallet or create a test wallet
    const agentWalletAddress = process.argv[2] || provider.wallet.publicKey.toString();
    const agentWallet = new PublicKey(agentWalletAddress);

    console.log("\n📊 Agent Wallet:", agentWallet.toString());

    // Baseline parameters - CUSTOMIZE based on your agent's behavior
    const baselineTxPerHour = 10;      // Normal transactions per hour
    const baselineAvgTxSize = new anchor.BN(500_000_000); // 0.5 SOL average
    const maxDeviationSigma = 3.0;     // Trigger at 3-sigma deviation

    console.log("\n⚙️ Configuration:");
    console.log("  Baseline tx/hour:", baselineTxPerHour);
    console.log("  Baseline avg size:", (baselineAvgTxSize.toNumber() / 1e9).toFixed(2), "SOL");
    console.log("  Max deviation:", maxDeviationSigma, "σ");

    // Derive circuit breaker PDA
    const [circuitBreakerPDA, bump] = PublicKey.findProgramAddressSync(
        [Buffer.from("circuit_breaker"), agentWallet.toBuffer()],
        PROGRAM_ID
    );

    console.log("\n🔐 Circuit Breaker PDA:", circuitBreakerPDA.toString());
    console.log("   Bump:", bump);

    // Check if already registered
    try {
        const existingState = await program.account.circuitBreakerState.fetch(circuitBreakerPDA);
        console.log("\n⚠️  This wallet is already registered!");
        console.log("   Status:", existingState.status);
        console.log("   Current threshold:", existingState.currentThreshold, "σ");
        console.log("   Total halts:", existingState.totalHalts);

        const answer = prompt("\nDo you want to continue anyway? This will fail. (y/N): ");
        if (answer?.toLowerCase() !== 'y') {
            console.log("Aborted.");
            process.exit(0);
        }
    } catch (error) {
        console.log("\n✅ Wallet not yet registered. Proceeding...");
    }

    // Register the agent wallet
    console.log("\n📝 Registering agent wallet...");

    try {
        const tx = await program.methods
            .registerAgentWallet(
                baselineTxPerHour,
                baselineAvgTxSize,
                maxDeviationSigma
            )
            .accounts({
                circuitBreakerState: circuitBreakerPDA,
                agentWallet: agentWallet,
                authority: provider.wallet.publicKey,
                systemProgram: anchor.web3.SystemProgram.programId,
            })
            .rpc();

        console.log("\n✅ Registration successful!");
        console.log("=".repeat(50));
        console.log("📋 Transaction:", tx);
        console.log("🔍 View on Solscan: https://solscan.io/tx/" + tx);

        // Fetch and display the created state
        const state = await program.account.circuitBreakerState.fetch(circuitBreakerPDA);

        console.log("\n📊 Circuit Breaker State:");
        console.log("=".repeat(50));
        console.log("Agent Wallet:", state.agentWallet.toString());
        console.log("Authority:", state.authority.toString());
        console.log("Status:", state.status);
        console.log("Baseline tx/hour:", state.baselineTxPerHour);
        console.log("Baseline avg size:", (state.baselineAvgTxSize.toNumber() / 1e9).toFixed(2), "SOL");
        console.log("Max deviation:", state.maxDeviationSigma, "σ");
        console.log("Current threshold:", state.currentThreshold, "σ");
        console.log("Total halts:", state.totalHalts);
        console.log("False positives:", state.falsePositiveCount);
        console.log("Halt history length:", state.haltHistory.length);

        console.log("\n🎉 Your agent is now protected by FASCIA Protocol!");
        console.log("Monitor will detect anomalies and trigger halts automatically.");

    } catch (error) {
        console.error("\n❌ Registration failed!");
        console.error(error);
        process.exit(1);
    }
}

main()
    .then(() => process.exit(0))
    .catch((error) => {
        console.error(error);
        process.exit(1);
    });
