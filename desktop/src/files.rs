//! Purpose: read and write the files the page may use.
//! State: none.
//! Public API: the file commands of src/system/computer.ts, read_header, and save_file.
use std::fs;
use std::io::{ErrorKind, Write};

use percent_encoding::percent_decode_str;
use rfd::AsyncFileDialog;
use tauri::State;
use tauri::ipc::{InvokeBody, Request, Response};

use crate::access::Access;
use crate::failure::Failure;

pub fn read_header(request: &Request<'_>, name: &str) -> Result<String, Failure> {
    let value = request.headers().get(name).and_then(|value| value.to_str().ok()).unwrap_or_default();
    percent_decode_str(value).decode_utf8().map(Into::into).map_err(|error| Failure::new(error.to_string()))
}

pub fn read_body<'a>(request: &'a Request<'_>) -> Result<&'a [u8], Failure> {
    match request.body() {
        InvokeBody::Raw(bytes) => Ok(bytes),
        InvokeBody::Json(_) => Err(Failure::new("The file has no content")),
    }
}

#[tauri::command(async)]
pub fn exists(path: String, access: State<'_, Access>) -> Result<bool, Failure> {
    Ok(access.check(&path)?.try_exists()?)
}

#[tauri::command(async)]
pub fn list_names(folder: String, access: State<'_, Access>) -> Result<Vec<String>, Failure> {
    let entries = match fs::read_dir(access.check(&folder)?) {
        Err(error) if error.kind() == ErrorKind::NotFound => return Ok(Vec::new()),
        entries => entries?,
    };
    let mut names = Vec::new();
    for entry in entries {
        names.push(entry?.file_name().to_string_lossy().into_owned());
    }
    Ok(names)
}

#[tauri::command(async)]
pub fn read_bytes(path: String, access: State<'_, Access>) -> Result<Response, Failure> {
    Ok(Response::new(fs::read(access.check(&path)?)?))
}

#[tauri::command]
pub fn write_bytes(request: Request<'_>, access: State<'_, Access>) -> Result<(), Failure> {
    let path = access.check(&read_header(&request, "path")?)?;
    let is_new = read_header(&request, "new")? == "true";
    let mut options = fs::OpenOptions::new();
    options.write(true).create(true).truncate(true);
    if is_new {
        options.create_new(true);
    }
    options.open(path)?.write_all(read_body(&request)?)?;
    Ok(())
}

#[tauri::command(async)]
pub fn make_folder(folder: String, access: State<'_, Access>) -> Result<(), Failure> {
    Ok(fs::create_dir_all(access.check(&folder)?)?)
}

#[tauri::command(async)]
pub fn move_file(from: String, to: String, access: State<'_, Access>) -> Result<(), Failure> {
    Ok(fs::rename(access.check(&from)?, access.check(&to)?)?)
}

#[tauri::command(async)]
pub fn copy_file(from: String, to: String, access: State<'_, Access>) -> Result<(), Failure> {
    fs::copy(access.check(&from)?, access.check(&to)?)?;
    Ok(())
}

#[tauri::command(async)]
pub fn remove_file(path: String, access: State<'_, Access>) -> Result<(), Failure> {
    match fs::remove_file(access.check(&path)?) {
        Err(error) if error.kind() != ErrorKind::NotFound => Err(error.into()),
        _ => Ok(()),
    }
}

/// The user picks the place, so it can be anywhere. Returns false when they canceled.
#[tauri::command]
pub async fn save_file(request: Request<'_>) -> Result<bool, Failure> {
    let name = read_header(&request, "name")?;
    let Some(file) = AsyncFileDialog::new().set_file_name(name).add_filter("Kubus level", &["kubus"]).save_file().await else {
        return Ok(false);
    };
    fs::write(file.path(), read_body(&request)?)?;
    Ok(true)
}
