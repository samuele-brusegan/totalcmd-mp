use crate::services::tags as svc;
use std::collections::HashMap;

#[tauri::command]
pub fn get_tags(path: String) -> Vec<String> {
    svc::get_tags(&path)
}

#[tauri::command]
pub fn set_tags(path: String, tags: Vec<String>) -> Result<(), String> {
    svc::set_tags(&path, tags)
}

#[tauri::command]
pub fn list_tags_in_dir(dir: String) -> Result<HashMap<String, Vec<String>>, String> {
    svc::list_tags_in_dir(&dir)
}
