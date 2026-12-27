//! Purpose: the Kubus window, and what the page may do on this computer.
//! State: Access holds the folders the page may use, Unsaved whether closing would lose changes.
//! Public API: the commands listed in main, called from app/desktop.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod access;
mod failure;
mod files;
mod programs;

use std::sync::atomic::{AtomicBool, Ordering};

use access::Access;
use rfd::{AsyncMessageDialog, MessageButtons, MessageDialogResult, MessageLevel};
use tauri::{Manager, State, Window, WindowEvent};

#[derive(Default)]
struct Unsaved(AtomicBool);

#[tauri::command]
fn report_unsaved(has_unsaved_changes: bool, unsaved: State<'_, Unsaved>) {
    unsaved.0.store(has_unsaved_changes, Ordering::Relaxed);
}

fn ask_before_closing(window: Window) {
    tauri::async_runtime::spawn(async move {
        let answer = AsyncMessageDialog::new()
            .set_parent(&window)
            .set_title("Kubus")
            .set_description("This level has changes that are not saved. Close Kubus and lose them?")
            .set_level(MessageLevel::Warning)
            .set_buttons(MessageButtons::YesNo)
            .show()
            .await;
        if answer == MessageDialogResult::Yes
            && let Err(error) = window.destroy()
        {
            eprintln!("The window could not be closed: {error}");
        }
    });
}

fn main() {
    tauri::Builder::default()
        .manage(Unsaved::default())
        .setup(|app| {
            app.manage(Access::load(app.handle())?);
            Ok(())
        })
        .on_window_event(|window, event| {
            if let WindowEvent::CloseRequested { api, .. } = event
                && window.state::<Unsaved>().0.load(Ordering::Relaxed)
            {
                api.prevent_close();
                ask_before_closing(window.clone());
            }
        })
        .invoke_handler(tauri::generate_handler![
            report_unsaved,
            access::choose_game,
            access::describe_computer,
            access::get_maps_folder,
            files::copy_file,
            files::exists,
            files::list_names,
            files::make_folder,
            files::move_file,
            files::read_bytes,
            files::remove_file,
            files::save_file,
            files::write_bytes,
            programs::extract_archive,
            programs::list_archive,
            programs::list_programs,
        ])
        .run(tauri::generate_context!())
        .expect("Kubus could not start");
}
