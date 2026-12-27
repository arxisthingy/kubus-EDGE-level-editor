//! Purpose: decide which files the page may use: the user's maps, and EDGE itself.
//! State: Access owns the maps folder and the game folder the user chose. The choice is kept in settings.json.
//! Public API: Access, choose_game, describe_computer, get_maps_folder.
use std::error::Error;
use std::fs;
use std::path::{Component, Path, PathBuf};
use std::sync::Mutex;

use rfd::AsyncFileDialog;
use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Manager, State};

use crate::failure::Failure;
use crate::programs::read_steam_folder;

const STEAM_APPS: &str = "steamapps";
const LIBRARY_LIST: &str = "libraryfolders.vdf";
const GAME_PATH: [&str; 2] = ["common", "edge"];

#[derive(Default, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
struct Settings {
    game_folder: Option<PathBuf>,
}

pub struct Access {
    maps_folder: PathBuf,
    settings_path: PathBuf,
    settings: Mutex<Settings>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Computer {
    platform: &'static str,
    home: PathBuf,
    steam_folder: Option<String>,
    game_folder: Option<PathBuf>,
}

/// Only EDGE and the list of Steam libraries, no other games.
fn is_game_path(path: &Path) -> bool {
    let names: Vec<String> = path.components().map(|part| part.as_os_str().to_string_lossy().to_lowercase()).collect();
    let Some(apps) = names.iter().position(|name| name == STEAM_APPS) else {
        return false;
    };
    let rest = &names[apps + 1..];
    rest == [LIBRARY_LIST] || rest.starts_with(&GAME_PATH.map(String::from))
}

impl Access {
    pub fn load(app: &AppHandle) -> Result<Self, Box<dyn Error>> {
        let settings_path = app.path().app_config_dir()?.join("settings.json");
        let settings = match fs::read(&settings_path) {
            Ok(bytes) => serde_json::from_slice(&bytes)?,
            Err(_) => Settings::default(),
        };
        Ok(Self {
            maps_folder: app.path().document_dir()?.join("Kubus").join("levels"),
            settings_path,
            settings: Mutex::new(settings),
        })
    }

    pub fn check(&self, path: &str) -> Result<PathBuf, Failure> {
        let path = PathBuf::from(path);
        let leaves_folder = path.components().any(|part| part == Component::ParentDir);
        let is_chosen = self.settings.lock().unwrap().game_folder.as_ref().is_some_and(|folder| path.starts_with(folder));
        if leaves_folder || !(path.starts_with(&self.maps_folder) || is_chosen || is_game_path(&path)) {
            return Err(Failure::new(format!("Kubus may not use {}", path.display())));
        }
        Ok(path)
    }

    fn choose(&self, folder: PathBuf) -> Result<(), Failure> {
        let settings = Settings { game_folder: Some(folder) };
        if let Some(parent) = self.settings_path.parent() {
            fs::create_dir_all(parent)?;
        }
        let text = serde_json::to_vec_pretty(&settings).map_err(|error| Failure::new(error.to_string()))?;
        fs::write(&self.settings_path, text)?;
        *self.settings.lock().unwrap() = settings;
        Ok(())
    }
}

#[tauri::command]
pub fn get_maps_folder(access: State<'_, Access>) -> PathBuf {
    access.maps_folder.clone()
}

#[tauri::command(async)]
pub fn describe_computer(app: AppHandle, access: State<'_, Access>) -> Result<Computer, Failure> {
    let platform = match std::env::consts::OS {
        "windows" => "win32",
        "macos" => "darwin",
        other => other,
    };
    Ok(Computer {
        platform,
        home: app.path().home_dir().map_err(|error| Failure::new(error.to_string()))?,
        steam_folder: read_steam_folder(),
        game_folder: access.settings.lock().unwrap().game_folder.clone(),
    })
}

/// Returns false when the user canceled.
#[tauri::command]
pub async fn choose_game(access: State<'_, Access>) -> Result<bool, Failure> {
    let Some(folder) = AsyncFileDialog::new().set_title("Choose the EDGE folder").pick_folder().await else {
        return Ok(false);
    };
    access.choose(folder.path().to_path_buf())?;
    Ok(true)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn create_access() -> Access {
        Access {
            maps_folder: PathBuf::from("/home/me/Documents/Kubus/levels"),
            settings_path: PathBuf::new(),
            settings: Mutex::new(Settings { game_folder: Some(PathBuf::from("/games/EDGE")) }),
        }
    }

    #[test]
    fn maps_and_the_game_can_be_used() {
        let access = create_access();
        for path in [
            "/home/me/Documents/Kubus/levels/runs/a.json",
            "/games/EDGE/levels/mapping.xml",
            "/drive/SteamLibrary/steamapps/common/EDGE/models",
            "/drive/steamapps/libraryfolders.vdf",
        ] {
            assert!(access.check(path).is_ok(), "{path}");
        }
    }

    #[test]
    fn everything_else_is_refused() {
        let access = create_access();
        for path in [
            "/home/me/.ssh/id",
            "/home/me/Documents/Kubus/levels/../../secret",
            "/games/EDGE2/a",
            "/drive/steamapps/common/Other/a",
            "/drive/steamapps/common/EDGE/../Other/a",
            "maps/a.bin",
        ] {
            assert!(access.check(path).is_err(), "{path}");
        }
    }
}
