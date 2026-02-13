import * as anchor from "@coral-xyz/anchor";
import { Program } from "@coral-xyz/anchor";
import { Connection, PublicKey, Keypair } from "@solana/web3.js";
import express from "express";
import axios from "axios";
import { Fascia } from "../target/types/fascia";

// ============================================================================
// CONFIGURATION
// ============================================================================

const HELIUS_API_KEY = process.env.HELIUS_API_KEY || "";
const HELIUS_RPC_URL = `https://mainnet.helius-rpc.com/?api-key=${HELIUS_API_KEY}`;
const HELIUS_WEBHOOK_URL = "https://api.helius.xyz/v0/webhooks";
const JUPITER_QUOTE_API = "https://quote-api.jup.ag/v6";
const BIRDEYE_API_KEY = process.env.BIRDEYE_API_KEY || "";

const FASCIA_PROGRAM_ID = new PublicKey("Fg6PaFpoGXkYsidMpWTK6W2BeZ7FEfcYkg476zPFsLnS");
const SOL_MINT = "So11111111111111111111111111111111111111112";
const USDC_MINT = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";

// Recovery vault USDC token account (configure this)
const RECOVERY_VAULT_USDC = process.env.RECOVERY_VAULT_USDC || "";

// ============================================================================
// COMPONENT A: HELIUS WEBHOOK LISTENER
// ============================================================================

const app = express();
app.use(express.json());

interface HaltEventData {
    agentWallet: PublicKey;
    reason: string;
    metrics: {
        txCountLastHour: number;
        avgTxSize: number;
        deviationSigma: number;
    };
    timestamp: number;
    haltIndex: number;
}

// Store halt events for counterfactual analysis
const haltEvents: Map<string, HaltEventData> = new Map();

app.post("/webhook/helius", async (req, res) => {
    try {
        console.log("Received webhook:", JSON.stringify(req.body, null, 2));

        // Parse transaction for HaltEvent
        const transactions = req.body;

        for (const tx of transactions) {
            if (!tx.meta?.logMessages) continue;

            // Search for HaltEvent in logs
            const haltEventLog = tx.meta.logMessages.find((log: string) =>
                log.includes("HaltEvent")
            );

            if (haltEventLog) {
                console.log("🚨 HALT EVENT DETECTED:", haltEventLog);

                // Parse event data from logs
                const haltEvent = parseHaltEvent(tx.meta.logMessages);

                if (haltEvent) {
                    const eventKey = `${haltEvent.agentWallet.toString()}-${haltEvent.timestamp}`;
                    haltEvents.set(eventKey, haltEvent);

                    // Trigger emergency executor
                    await executeEmergencySwap(haltEvent);

                    // Schedule counterfactual analysis (30 minutes later)
                    setTimeout(
                        () => runCounterfactualAnalysis(eventKey, haltEvent),
                        30 * 60 * 1000
                    );
                }
            }
        }

        res.status(200).json({ status: "processed" });
    } catch (error) {
        console.error("Webhook error:", error);
        res.status(500).json({ error: "Internal server error" });
    }
});

function parseHaltEvent(logs: string[]): HaltEventData | null {
    try {
        // Extract event data from Anchor event logs
        // Format: "Program log: HaltEvent { agent_wallet: ..., reason: ..., ... }"
        const eventLog = logs.find((log) => log.includes("HaltEvent"));
        if (!eventLog) return null;

        // Parse the event (simplified - in production use proper IDL parsing)
        // This is a placeholder - actual implementation would deserialize the event properly
        return {
            agentWallet: PublicKey.default, // Parse from event
            reason: "Anomalous behavior detected",
            metrics: {
                txCountLastHour: 0,
                avgTxSize: 0,
                deviationSigma: 0,
            },
            timestamp: Date.now(),
            haltIndex: 0,
        };
    } catch (error) {
        console.error("Failed to parse halt event:", error);
        return null;
    }
}

// ============================================================================
// COMPONENT B: JUPITER V6 EMERGENCY EXECUTOR
// ============================================================================

async function executeEmergencySwap(haltEvent: HaltEventData) {
    try {
        console.log("🔄 Executing emergency swap for:", haltEvent.agentWallet.toString());

        const connection = new Connection(HELIUS_RPC_URL, "confirmed");

        // 1. Query agent wallet SOL balance via Helius DAS API
        const balance = await connection.getBalance(haltEvent.agentWallet);
        console.log(`Agent wallet balance: ${balance / 1e9} SOL`);

        if (balance === 0) {
            console.log("No balance to swap");
            return;
        }

        // 2. Fetch Jupiter quote
        const quoteResponse = await axios.get(`${JUPITER_QUOTE_API}/quote`, {
            params: {
                inputMint: SOL_MINT,
                outputMint: USDC_MINT,
                amount: balance,
                slippageBps: 50, // 0.5% slippage
            },
        });

        const quote = quoteResponse.data;
        console.log("Jupiter quote:", quote);

        // 3. Get swap transaction
        const swapResponse = await axios.post(`${JUPITER_QUOTE_API}/swap`, {
            quoteResponse: quote,
            userPublicKey: haltEvent.agentWallet.toString(),
            wrapAndUnwrapSol: true,
            destinationTokenAccount: RECOVERY_VAULT_USDC,
        });

        const { swapTransaction } = swapResponse.data;

        // 4. Deserialize and sign transaction
        // Note: This requires the agent's keypair - in production, this would be
        // managed securely (e.g., via a secure enclave or MPC)
        const agentKeypair = loadAgentKeypair(haltEvent.agentWallet);
        const transactionBuffer = Buffer.from(swapTransaction, "base64");
        const transaction = anchor.web3.VersionedTransaction.deserialize(transactionBuffer);

        transaction.sign([agentKeypair]);

        // 5. Submit to Helius RPC with priority fee
        const signature = await connection.sendRawTransaction(transaction.serialize(), {
            skipPreflight: false,
            maxRetries: 3,
        });

        await connection.confirmTransaction(signature, "confirmed");

        console.log("✅ Emergency swap executed:", signature);
        console.log(`View on Solscan: https://solscan.io/tx/${signature}`);

        return signature;
    } catch (error) {
        console.error("Emergency swap failed:", error);
        throw error;
    }
}

function loadAgentKeypair(agentWallet: PublicKey): Keypair {
    // In production, implement secure keypair management
    // This is a placeholder - NEVER store private keys in code
    const secretKey = process.env[`AGENT_SECRET_${agentWallet.toString()}`];
    if (!secretKey) {
        throw new Error("Agent keypair not found");
    }
    return Keypair.fromSecretKey(Buffer.from(JSON.parse(secretKey)));
}

// ============================================================================
// COMPONENT C: COUNTERFACTUAL SIMULATOR
// ============================================================================

async function runCounterfactualAnalysis(
    eventKey: string,
    haltEvent: HaltEventData
) {
    try {
        console.log("📊 Running counterfactual analysis for:", eventKey);

        const connection = new Connection(HELIUS_RPC_URL, "confirmed");
        const provider = new anchor.AnchorProvider(
            connection,
            new anchor.Wallet(Keypair.generate()), // Placeholder wallet
            { commitment: "confirmed" }
        );

        const program = anchor.workspace.Fascia as Program<Fascia>;

        // 1. Query Birdeye API for price movement since halt
        const priceData = await fetchPriceMovement(
            SOL_MINT,
            USDC_MINT,
            haltEvent.timestamp
        );

        console.log("Price movement:", priceData);

        // 2. Calculate hypothetical PnL if agent continued trading
        // This is simplified - actual implementation would model agent's trading strategy
        const hypotheticalPnl = calculateHypotheticalPnl(
            haltEvent.metrics,
            priceData
        );

        // 3. Get actual PnL (recovery vault balance or zero)
        const actualPnl = await getActualPnl(haltEvent.agentWallet);

        console.log(`Hypothetical PnL: ${hypotheticalPnl}`);
        console.log(`Actual PnL: ${actualPnl}`);

        // 4. Calculate regret
        const regret = actualPnl - hypotheticalPnl;
        console.log(`Regret: ${regret}`);

        // 5. Call record_learning_event instruction
        const [circuitBreakerPDA] = PublicKey.findProgramAddressSync(
            [Buffer.from("circuit_breaker"), haltEvent.agentWallet.toBuffer()],
            FASCIA_PROGRAM_ID
        );

        const authorityKeypair = loadAuthorityKeypair();

        const tx = await program.methods
            .recordLearningEvent(
                haltEvent.haltIndex,
                hypotheticalPnl,
                actualPnl
            )
            .accounts({
                circuitBreakerState: circuitBreakerPDA,
                authority: authorityKeypair.publicKey,
            })
            .signers([authorityKeypair])
            .rpc();

        console.log("✅ Learning event recorded:", tx);
        console.log(`View on Solscan: https://solscan.io/tx/${tx}`);

        // 6. Store result in database for threshold evolution chart
        await storeThresholdEvolution({
            timestamp: Date.now(),
            haltIndex: haltEvent.haltIndex,
            regret,
            counterfactualPnl: hypotheticalPnl,
            actualPnl,
            transactionSignature: tx,
        });

        return { regret, hypotheticalPnl, actualPnl, tx };
    } catch (error) {
        console.error("Counterfactual analysis failed:", error);
        throw error;
    }
}

async function fetchPriceMovement(
    baseMint: string,
    quoteMint: string,
    sinceTimestamp: number
): Promise<any> {
    try {
        const response = await axios.get(
            `https://public-api.birdeye.so/defi/history_price`,
            {
                params: {
                    address: baseMint,
                    address_type: "token",
                    type: "1m",
                    time_from: Math.floor(sinceTimestamp / 1000),
                    time_to: Math.floor(Date.now() / 1000),
                },
                headers: {
                    "X-API-KEY": BIRDEYE_API_KEY,
                },
            }
        );

        return response.data;
    } catch (error) {
        console.error("Birdeye API error:", error);
        return null;
    }
}

function calculateHypotheticalPnl(
    metrics: any,
    priceData: any
): number {
    // Simplified calculation - in production, model the agent's actual trading strategy
    // This would involve analyzing historical behavior patterns
    return 0; // Placeholder
}

async function getActualPnl(agentWallet: PublicKey): number {
    // Query recovery vault or calculate based on halt action
    // In this case, if we successfully swapped to USDC, PnL is 0 (preserved capital)
    return 0; // Placeholder
}

function loadAuthorityKeypair(): Keypair {
    const secretKey = process.env.AUTHORITY_SECRET_KEY;
    if (!secretKey) {
        throw new Error("Authority keypair not found");
    }
    return Keypair.fromSecretKey(Buffer.from(JSON.parse(secretKey)));
}

async function storeThresholdEvolution(data: any) {
    // Store in database (PostgreSQL, MongoDB, etc.)
    // This data is used to generate the threshold evolution chart
    console.log("Storing threshold evolution data:", data);
    // TODO: Implement database storage
}

// ============================================================================
// SETUP AND START SERVER
// ============================================================================

async function setupHeliusWebhook() {
    try {
        // Create Enhanced Webhook for FASCIA_PROGRAM_ID
        const response = await axios.post(
            HELIUS_WEBHOOK_URL,
            {
                webhookURL: process.env.WEBHOOK_CALLBACK_URL || "https://your-server.com/webhook/helius",
                transactionTypes: ["Any"],
                accountAddresses: [FASCIA_PROGRAM_ID.toString()],
                webhookType: "enhanced",
            },
            {
                headers: {
                    Authorization: `Bearer ${HELIUS_API_KEY}`,
                },
            }
        );

        console.log("✅ Helius webhook created:", response.data);
    } catch (error) {
        console.error("Failed to create webhook:", error);
    }
}

const PORT = process.env.PORT || 3000;

app.listen(PORT, async () => {
    console.log(`🚀 Fascia Monitor running on port ${PORT}`);

    // Setup webhook on startup
    await setupHeliusWebhook();

    console.log("📡 Monitoring for circuit breaker events...");
});

export { app, executeEmergencySwap, runCounterfactualAnalysis };
