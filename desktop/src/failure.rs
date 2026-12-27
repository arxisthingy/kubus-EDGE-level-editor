//! Purpose: errors the page can read, with the codes Node uses.
//! State: none.
//! Public API: Failure.
use std::io::{Error, ErrorKind};

use serde::Serialize;

#[derive(Debug, Serialize)]
pub struct Failure {
    code: &'static str,
    message: String,
}

impl Failure {
    pub fn new(message: impl Into<String>) -> Self {
        Self { code: "", message: message.into() }
    }
}

impl From<Error> for Failure {
    fn from(error: Error) -> Self {
        let code = match error.kind() {
            ErrorKind::NotFound => "ENOENT",
            ErrorKind::AlreadyExists => "EEXIST",
            _ => "",
        };
        Self { code, message: error.to_string() }
    }
}
