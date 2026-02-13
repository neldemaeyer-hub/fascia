use anchor_lang::prelude::*;

declare_id!("Fg6PaFpoGXkYsidMpWTK6W2BeZ7FEfcYkg476zPFsLnS");

#[program]
pub mod fascia {
    use super::*;

    /// Register an agent wallet for circuit breaker protection
    pub fn register_agent_wallet(
        ctx: Context<RegisterAgent>,
        baseline_tx_per_hour: u16,
        baseline_avg_tx_size: u64,
        max_deviation_sigma: f64,
    ) -> Result<()> {
        let state = &mut ctx.accounts.circuit_breaker_state;
        
        state.authority = ctx.accounts.authority.key();
        state.agent_wallet = ctx.accounts.agent_wallet.key();
        state.status = CircuitBreakerStatus::Active;
        state.baseline_tx_per_hour = baseline_tx_per_hour;
        state.baseline_avg_tx_size = baseline_avg_tx_size;
        state.max_deviation_sigma = max_deviation_sigma;
        state.current_threshold = max_deviation_sigma;
        state.total_halts = 0;
        state.false_positive_count = 0;
        state.halt_history = Vec::new();
        state.last_learning_update = 0;
        state.bump = ctx.bumps.circuit_breaker_state;

        emit!(RegistrationEvent {
            agent_wallet: state.agent_wallet,
            timestamp: Clock::get()?.unix_timestamp,
            baseline_tx_per_hour,
            baseline_avg_tx_size,
            max_deviation_sigma,
        });

        msg!(
            "Agent wallet registered: {} with threshold {}",
            state.agent_wallet,
            state.current_threshold
        );

        Ok(())
    }

    /// Trigger circuit breaker halt when behavioral anomaly detected
    pub fn trigger_halt(
        ctx: Context<TriggerHalt>,
        observed_metrics: BehaviorMetrics,
        reason: String,
    ) -> Result<()> {
        let state = &mut ctx.accounts.circuit_breaker_state;
        let clock = Clock::get()?;

        // CRITICAL VALIDATION: deviation must exceed current threshold
        require!(
            observed_metrics.deviation_sigma >= state.current_threshold,
            FasciaError::InsufficientDeviation
        );

        // Only monitoring agent can trigger halt
        require!(
            ctx.accounts.authority.key() == state.authority,
            FasciaError::UnauthorizedAuthority
        );

        // Update state
        state.status = CircuitBreakerStatus::Halted;
        state.total_halts += 1;

        // Create halt record
        let halt_record = HaltRecord {
            timestamp: clock.unix_timestamp,
            reason: reason.clone(),
            metrics_at_halt: observed_metrics,
            counterfactual_outcome: None,
        };

        // Add to history (keep last 10 only)
        state.halt_history.push(halt_record);
        if state.halt_history.len() > 10 {
            state.halt_history.remove(0);
        }

        emit!(HaltEvent {
            agent_wallet: state.agent_wallet,
            reason,
            metrics: observed_metrics,
            timestamp: clock.unix_timestamp,
            halt_index: (state.halt_history.len() - 1) as u8,
        });

        msg!(
            "Circuit breaker HALTED for wallet: {} | Deviation: {:.2}σ | Reason: {}",
            state.agent_wallet,
            observed_metrics.deviation_sigma,
            state.halt_history.last().unwrap().reason
        );

        Ok(())
    }

    /// Record learning event and update threshold via Bayesian learning
    pub fn record_learning_event(
        ctx: Context<RecordLearning>,
        halt_index: u8,
        counterfactual_pnl: f64,
        actual_pnl: f64,
    ) -> Result<()> {
        let state = &mut ctx.accounts.circuit_breaker_state;
        let clock = Clock::get()?;

        require!(
            (halt_index as usize) < state.halt_history.len(),
            FasciaError::InvalidHaltIndex
        );

        // Calculate regret
        let regret = actual_pnl - counterfactual_pnl;
        let old_threshold = state.current_threshold;

        // Bayesian threshold update
        if regret < 0.0 {
            // Good halt - saved money, decrease threshold (more sensitive)
            state.current_threshold *= 0.95;
        } else {
            // False alarm - missed opportunity, increase threshold (less sensitive)
            state.current_threshold *= 1.05;
            state.false_positive_count += 1;
        }

        // Clamp threshold between 1.5 and 5.0
        state.current_threshold = state.current_threshold.clamp(1.5, 5.0);

        // Update halt record with counterfactual outcome
        state.halt_history[halt_index as usize].counterfactual_outcome = Some(counterfactual_pnl);
        state.last_learning_update = clock.unix_timestamp;

        // Calculate false positive rate
        let false_positive_rate = if state.total_halts > 0 {
            (state.false_positive_count as f64) / (state.total_halts as f64)
        } else {
            0.0
        };

        emit!(LearningEvent {
            agent_wallet: state.agent_wallet,
            halt_index,
            old_threshold,
            new_threshold: state.current_threshold,
            regret,
            counterfactual_pnl,
            actual_pnl,
            false_positive_rate,
            timestamp: clock.unix_timestamp,
        });

        msg!(
            "Learning update: threshold {:.2}σ → {:.2}σ | Regret: {:.2} | FP rate: {:.1}%",
            old_threshold,
            state.current_threshold,
            regret,
            false_positive_rate * 100.0
        );

        Ok(())
    }
}

// ============================================================================
// ACCOUNT CONTEXTS
// ============================================================================

#[derive(Accounts)]
pub struct RegisterAgent<'info> {
    #[account(
        init,
        payer = authority,
        space = 8 + CircuitBreakerState::MAX_SIZE,
        seeds = [b"circuit_breaker", agent_wallet.key().as_ref()],
        bump
    )]
    pub circuit_breaker_state: Account<'info, CircuitBreakerState>,
    
    /// CHECK: The wallet being protected
    pub agent_wallet: UncheckedAccount<'info>,
    
    #[account(mut)]
    pub authority: Signer<'info>,
    
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct TriggerHalt<'info> {
    #[account(
        mut,
        seeds = [b"circuit_breaker", circuit_breaker_state.agent_wallet.as_ref()],
        bump = circuit_breaker_state.bump
    )]
    pub circuit_breaker_state: Account<'info, CircuitBreakerState>,
    
    pub authority: Signer<'info>,
}

#[derive(Accounts)]
pub struct RecordLearning<'info> {
    #[account(
        mut,
        seeds = [b"circuit_breaker", circuit_breaker_state.agent_wallet.as_ref()],
        bump = circuit_breaker_state.bump
    )]
    pub circuit_breaker_state: Account<'info, CircuitBreakerState>,
    
    pub authority: Signer<'info>,
}

// ============================================================================
// STATE ACCOUNTS
// ============================================================================

#[account]
pub struct CircuitBreakerState {
    /// Monitoring agent that can trigger halts
    pub authority: Pubkey,
    
    /// Protected wallet address
    pub agent_wallet: Pubkey,
    
    /// Current status (Active or Halted)
    pub status: CircuitBreakerStatus,
    
    /// Normal transaction frequency
    pub baseline_tx_per_hour: u16,
    
    /// Normal transaction size in lamports
    pub baseline_avg_tx_size: u64,
    
    /// Initial threshold (e.g., 3.0 for 3-sigma)
    pub max_deviation_sigma: f64,
    
    /// Learned threshold via Bayesian updates
    pub current_threshold: f64,
    
    /// Total halt count
    pub total_halts: u32,
    
    /// False alarm count
    pub false_positive_count: u16,
    
    /// Last 10 halt events with counterfactuals
    pub halt_history: Vec<HaltRecord>,
    
    /// Unix timestamp of last learning event
    pub last_learning_update: i64,
    
    /// PDA bump seed
    pub bump: u8,
}

impl CircuitBreakerState {
    // Calculate max size for account allocation
    // 32 (authority) + 32 (agent_wallet) + 1 (status) + 2 (baseline_tx_per_hour)
    // + 8 (baseline_avg_tx_size) + 8 (max_deviation_sigma) + 8 (current_threshold)
    // + 4 (total_halts) + 2 (false_positive_count) + 8 (last_learning_update) + 1 (bump)
    // + Vec overhead (4 bytes length) + (10 HaltRecords * ~200 bytes each)
    pub const MAX_SIZE: usize = 32 + 32 + 1 + 2 + 8 + 8 + 8 + 4 + 2 + 8 + 1 + 4 + (10 * 200);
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
    /// Populated by record_learning_event
    pub counterfactual_outcome: Option<f64>,
}

#[derive(AnchorSerialize, AnchorDeserialize, Clone, Copy)]
pub struct BehaviorMetrics {
    pub tx_count_last_hour: u16,
    pub avg_tx_size: u64,
    pub deviation_sigma: f64,
}

// ============================================================================
// EVENTS
// ============================================================================

#[event]
pub struct RegistrationEvent {
    pub agent_wallet: Pubkey,
    pub timestamp: i64,
    pub baseline_tx_per_hour: u16,
    pub baseline_avg_tx_size: u64,
    pub max_deviation_sigma: f64,
}

#[event]
pub struct HaltEvent {
    pub agent_wallet: Pubkey,
    pub reason: String,
    pub metrics: BehaviorMetrics,
    pub timestamp: i64,
    pub halt_index: u8,
}

#[event]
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

// ============================================================================
// ERRORS
// ============================================================================

#[error_code]
pub enum FasciaError {
    #[msg("Observed deviation is below current threshold")]
    InsufficientDeviation,
    
    #[msg("Only the registered authority can perform this action")]
    UnauthorizedAuthority,
    
    #[msg("Invalid halt index - out of range")]
    InvalidHaltIndex,
}
