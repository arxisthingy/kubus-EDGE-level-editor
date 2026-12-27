//! Purpose: run the few system programs Kubus needs, always with fixed options.
//! State: none.
//! Public API: read_steam_folder, list_programs, list_archive, extract_archive.
use std::fs;
use std::io::Read;
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};
use std::sync::atomic::{AtomicU32, Ordering};

use tauri::ipc::{Request, Response};

use crate::failure::Failure;
use crate::files::{read_body, read_header};

const MAX_OUTPUT_BYTES: u64 = 256 * 1024 * 1024;

#[cfg(windows)]
fn create_command(name: &str) -> Command {
    use std::os::windows::process::CommandExt;
    const NO_CONSOLE_WINDOW: u32 = 0x0800_0000;
    let windows = std::env::var_os("SystemRoot").map_or_else(|| PathBuf::from("C:/Windows"), PathBuf::from);
    let mut command = Command::new(windows.join("System32").join(format!("{name}.exe")));
    command.creation_flags(NO_CONSOLE_WINDOW);
    command
}

#[cfg(not(windows))]
fn create_command(name: &str) -> Command {
    Command::new(name)
}

fn run(command: &mut Command) -> Result<Vec<u8>, Failure> {
    let mut child = command.stdin(Stdio::null()).stdout(Stdio::piped()).stderr(Stdio::null()).spawn()?;
    let mut output = Vec::new();
    child.stdout.take().unwrap().take(MAX_OUTPUT_BYTES + 1).read_to_end(&mut output)?;
    if output.len() as u64 > MAX_OUTPUT_BYTES {
        child.kill()?;
        child.wait()?;
        return Err(Failure::new("The package is too large"));
    }
    if !child.wait()?.success() {
        return Err(Failure::new("A system program failed"));
    }
    Ok(output)
}

/// None on other systems, and when Steam was never started here.
pub fn read_steam_folder() -> Option<String> {
    if !cfg!(windows) {
        return None;
    }
    let output = run(create_command("reg").args(["query", r"HKCU\Software\Valve\Steam", "/v", "SteamPath"])).ok()?;
    let text = String::from_utf8_lossy(&output).into_owned();
    text.split_once("REG_SZ").map(|(_, folder)| folder.trim().to_string())
}

#[tauri::command(async)]
pub fn list_programs() -> Result<Vec<String>, Failure> {
    if cfg!(windows) {
        let output = run(create_command("tasklist").args(["/FO", "CSV", "/NH"]))?;
        let text = String::from_utf8_lossy(&output);
        return Ok(text.lines().filter_map(|line| line.split('"').nth(1)).map(String::from).collect());
    }
    let output = run(create_command("ps").args(["-A", "-o", "comm="]))?;
    Ok(String::from_utf8_lossy(&output).lines().map(String::from).collect())
}

/// Windows and macOS come with a tar that also reads 7z and zip. The usual one on Linux does not.
fn get_tar_name() -> &'static str {
    match std::env::consts::OS {
        "windows" => "tar",
        "macos" => "/usr/bin/tar",
        _ => "bsdtar",
    }
}

fn create_temporary_folder() -> Result<PathBuf, Failure> {
    static COUNT: AtomicU32 = AtomicU32::new(0);
    let name = format!("kubus-import-{}-{}", std::process::id(), COUNT.fetch_add(1, Ordering::Relaxed));
    let folder = std::env::temp_dir().join(name);
    fs::create_dir(&folder)?;
    Ok(folder)
}

fn run_tar(archive: &[u8], add_options: impl FnOnce(&mut Command, &Path)) -> Result<Response, Failure> {
    let folder = create_temporary_folder()?;
    let path = folder.join("package");
    let result = fs::write(&path, archive).map_err(Failure::from).and_then(|()| {
        let mut command = create_command(get_tar_name());
        add_options(&mut command, &path);
        run(&mut command)
    });
    fs::remove_dir_all(folder)?;
    result.map(Response::new)
}

#[tauri::command]
pub async fn list_archive(request: Request<'_>) -> Result<Response, Failure> {
    run_tar(read_body(&request)?, |command, path| {
        command.arg("-tf").arg(path);
    })
}

#[tauri::command]
pub async fn extract_archive(request: Request<'_>) -> Result<Response, Failure> {
    let patterns = read_header(&request, "patterns")?;
    run_tar(read_body(&request)?, |command, path| {
        command.args(["-cf", "-", "--format=ustar"]);
        command.args(patterns.split(' ').map(|pattern| format!("--include={pattern}")));
        command.arg(format!("@{}", path.display()));
    })
}
