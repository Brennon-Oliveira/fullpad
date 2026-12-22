//! Núcleo do Fullpad: notas, sessão e persistência. Sem dependência de UI.

pub mod atomic;
pub mod changelog;
pub mod clipboard;
pub mod css;
pub mod csv;
pub mod dbmlinc;
pub mod dbmlx;
pub mod docx;
pub mod epub;
pub mod error;
pub mod disk;
pub mod fileio;
pub mod htmlview;
pub mod images;
pub mod json;
pub mod large;
pub mod model;
pub mod picture;
pub mod reader;
pub mod rename;
pub mod search;
pub mod sheet;
pub mod structured;
pub mod toml;
pub mod yaml;
pub mod store;
pub mod windows;

pub use disk::{DiskStamp, DiskState};
pub use error::{Error, Result};
pub use model::{ClosedTab, Encoding, Eol, Geometry, Language, Session, TabKind, TabState, ViewMode, WindowState, MAIN_WINDOW};
pub use store::Store;
