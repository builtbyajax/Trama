pub mod agent;
pub mod awake;
pub mod commands;
pub mod diff;
pub mod documents;
pub mod git;
#[cfg(target_os = "macos")]
mod menu;
mod process;
pub mod pull_requests;
#[cfg(target_os = "macos")]
mod relaunch;
pub mod store;
pub mod workspaces;
/// Every UI operation goes through one dispatcher, shared with the browser preview's bridge.
#[tauri::command]
async fn call(command: String, args: serde_json::Value) -> store::Result<serde_json::Value> {
    tauri::async_runtime::spawn_blocking(move || commands::execute(&command, args))
        .await
        .map_err(|e| e.to_string())?
}
/// The native menu follows the language the interface was opened in. Only macOS has one: on
/// Windows a menu would be a bar inside the window, and the interface covers it all.
#[tauri::command]
fn set_menu_language(app: tauri::AppHandle, language: String) -> Result<(), String> {
    #[cfg(target_os = "macos")]
    menu::set(&app, &language).map_err(|e| e.to_string())?;
    #[cfg(not(target_os = "macos"))]
    let _ = (app, language);
    Ok(())
}
/// Restarts the desktop process after the updater has installed a verified package.
#[tauri::command]
fn restart_app(app: tauri::AppHandle) -> Result<(), String> {
    #[cfg(target_os = "macos")]
    {
        relaunch::restart(&app).map_err(|error| {
            eprintln!("Couldn't relaunch Trama after installing the update: {error}");
            "Couldn't restart Trama. Close and reopen the app to use the installed update.".into()
        })
    }
    #[cfg(not(target_os = "macos"))]
    {
        app.restart()
    }
}
#[tauri::command]
fn has_running_agent() -> Result<bool, String> {
    process::agent_is_running()
}
pub fn run() {
    let builder = tauri::Builder::default();
    #[cfg(windows)]
    let builder = builder.on_page_load(|webview, payload| {
        let window = webview.window();
        // WebView2 can paint its default canvas before the startup HTML is ready.
        if payload.event() == tauri::webview::PageLoadEvent::Finished
            && matches!(window.is_visible(), Ok(false))
        {
            if let Err(error) = window.show() {
                eprintln!("Couldn't show the Trama window: {error}");
            }
        }
    });
    builder
        .setup(|app| {
            // Before anything opens a database: workspaces left loose by Trama 0.3.0 move into
            // folders of their own. One that can't move now is tried again next time.
            if let Err(error) = workspaces::organize() {
                eprintln!("Trama: {error}");
            }
            #[cfg(target_os = "macos")]
            menu::install(app)?;
            #[cfg(feature = "diagnostic")]
            {
                use tauri::Manager;
                if let Some(window) = app.get_webview_window("main") {
                    window.open_devtools();
                }
            }
            Ok(())
        })
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_clipboard_manager::init())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .invoke_handler(tauri::generate_handler![
            call,
            has_running_agent,
            restart_app,
            set_menu_language
        ])
        .run(tauri::generate_context!())
        .expect("failed to start Trama");
}
