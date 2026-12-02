use delilah_daemon::{
    api, config::Config, pr_loop, scheduler, specs, state::AppState, store::Store, transcript_watch,
};
use tracing_subscriber::EnvFilter;

#[tokio::main]
async fn main() {
    // To the terminal (or launchd's log file), and to memory for the app's viewer.
    use tracing_subscriber::layer::SubscriberExt;
    use tracing_subscriber::util::SubscriberInitExt;
    tracing_subscriber::registry()
        .with(EnvFilter::try_from_default_env().unwrap_or_else(|_| "info".into()))
        .with(tracing_subscriber::fmt::layer())
        .with(
            tracing_subscriber::fmt::layer()
                .with_ansi(false)
                .with_writer(delilah_daemon::logs::buffer()),
        )
        .init();

    // Read the binary's details now: after an update the file on disk is a new one.
    api::health_init();
    if let Err(e) = run().await {
        tracing::error!("{e}");
        std::process::exit(1);
    }
}

async fn run() -> Result<(), Box<dyn std::error::Error>> {
    let config = Config::from_env()?;
    for note in config.override_notes() {
        tracing::warn!("test-only switch on: {note}");
    }
    match tokio::task::spawn_blocking(delilah_agents::env::init_login_path).await? {
        Some(path) => tracing::info!(%path, "agents get the login shell's PATH"),
        None => tracing::warn!("could not read the login shell's PATH; agents get the daemon's"),
    }
    std::fs::create_dir_all(&config.home)?;
    // Only the user: it holds every hook payload (tool inputs and outputs) and logs.
    {
        use std::os::unix::fs::PermissionsExt;
        std::fs::set_permissions(&config.home, std::fs::Permissions::from_mode(0o700))?;
    }
    if let Err(e) =
        delilah_agents::claude::write_plugin(&config.plugin_dir(), env!("CARGO_PKG_VERSION"))
    {
        tracing::warn!("could not write the Delilah plugin: {e}");
    }
    let version = env!("CARGO_PKG_VERSION");
    delilah_daemon::upgrade::before_open(&config.home, &config.database_path(), version).await;
    let store = Store::open(&config.database_path()).await?;
    if let Err(e) = delilah_daemon::upgrade::after_open(&config.home, version) {
        tracing::warn!("could not record the version: {e}");
    }
    // The pending asks lived in the previous process: their cards cannot be answered.
    match store.withdraw_pending_cards().await {
        Ok(0) => {}
        Ok(n) => tracing::info!(n, "withdrew the cards left pending by the last run"),
        Err(e) => tracing::warn!("could not withdraw the stale cards: {e}"),
    }

    let listener = tokio::net::TcpListener::bind(config.addr).await?;
    tracing::info!(addr = %config.addr, home = %config.home.display(), "delilahd listening");
    let app = AppState::new(store, config);
    app.load_language().await;
    app.load_remote_control().await;
    app.load_agent_permissions().await;
    delilah_daemon::mobile::load(&app).await;
    // An analysis written while the daemon was down is picked up now, not at the first tick.
    scheduler::recover_branches(&app).await;
    // Before anything else acts on tasks: the setups that died with the previous
    // daemon stop as failed.
    if let Err(e) = delilah_daemon::recover_interrupted_setups(&app).await {
        tracing::warn!("cannot recover interrupted setups: {e}");
    }
    // The permissions that were waiting died with the previous daemon: record it.
    if let Err(e) = delilah_daemon::permissions::reconcile_lost(&app).await {
        tracing::warn!("cannot reconcile the lost permissions: {e}");
    }
    scheduler::spawn(app.clone());
    pr_loop::spawn(app.clone());
    specs::spawn(app.clone());
    transcript_watch::spawn(app.clone());
    let shutdown = app.clone();
    let served = axum::serve(listener, api::router(app))
        .with_graceful_shutdown(shutdown_signal())
        .await;
    // Also when serving failed: no preview is left running behind the daemon.
    shutdown.shutdown_runtime().await;
    served?;
    Ok(())
}

/// Ctrl+C in a terminal, or SIGTERM from launchd when the app stops the service.
async fn shutdown_signal() {
    let terminate = async {
        match tokio::signal::unix::signal(tokio::signal::unix::SignalKind::terminate()) {
            Ok(mut term) => {
                term.recv().await;
            }
            Err(_) => std::future::pending().await,
        }
    };
    tokio::select! {
        _ = tokio::signal::ctrl_c() => {}
        _ = terminate => {}
    }
    tracing::info!("shutting down");
}
