//! Agent adapters (Claude Code first): launch, resume and status detection.

pub mod antigravity;
pub mod branch_name;
pub mod claude;
pub mod env;
pub mod events;
pub mod limits;
pub mod model_suggest;
pub mod oneshot;
pub mod provider;
pub mod pty;
pub mod runtime;
pub mod stream;
pub mod suggest;
pub mod transcript;
pub mod turns;

pub use delilah_core::{AgentKind, PhaseAgents};
pub use events::{AgentEvent, Capabilities, FailureKind, Signal};
pub use provider::capabilities;
