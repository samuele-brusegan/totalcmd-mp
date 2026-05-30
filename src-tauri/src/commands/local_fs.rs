use crate::models::{DriveInfo, FileEntry};
use crate::services::diff as diff_service;
use crate::services::local_fs as fs_service;

#[tauri::command]
pub fn file_diff(path_a: String, path_b: String) -> Result<diff_service::DiffResult, String> {
    diff_service::diff_files(&path_a, &path_b)
}

#[tauri::command]
pub fn file_properties(
    path: String,
) -> Result<crate::services::properties::FileProperties, String> {
    crate::services::properties::file_properties(&path)
}

#[tauri::command]
pub async fn file_hash(path: String, algo: String) -> Result<String, String> {
    tauri::async_runtime::spawn_blocking(move || {
        crate::services::properties::file_hash(&path, &algo)
    })
    .await
    .map_err(|e| format!("hash task failed: {}", e))?
}

#[tauri::command]
pub fn list_local_dir(path: String) -> Result<Vec<FileEntry>, String> {
    fs_service::list_directory(&path)
}

#[tauri::command]
pub fn get_home_dir() -> Result<String, String> {
    fs_service::get_home_directory()
}

#[tauri::command]
pub fn list_plugins() -> Result<Vec<fs_service::PluginFile>, String> {
    fs_service::list_plugins()
}

#[tauri::command]
pub fn create_dir(path: String) -> Result<(), String> {
    fs_service::create_directory(&path)
}

#[tauri::command]
pub fn delete_items(paths: Vec<String>) -> Result<(), String> {
    fs_service::delete_items(paths)
}

#[tauri::command]
pub fn trash_items(paths: Vec<String>) -> Result<Vec<fs_service::TrashedItem>, String> {
    fs_service::trash_items_with_handles(paths)
}

#[tauri::command]
pub fn restore_trashed(ids: Vec<String>) -> Result<(), String> {
    fs_service::restore_trashed(ids)
}

#[tauri::command]
pub fn rename_item(old_path: String, new_path: String) -> Result<(), String> {
    fs_service::rename_item(&old_path, &new_path)
}

#[tauri::command]
pub fn copy_items(sources: Vec<String>, dest_dir: String) -> Result<(), String> {
    fs_service::copy_items(sources, &dest_dir)
}

#[tauri::command]
pub fn move_items(sources: Vec<String>, dest_dir: String) -> Result<(), String> {
    fs_service::move_items(sources, &dest_dir)
}

#[tauri::command]
pub fn copy_item_as(source: String, dest: String) -> Result<(), String> {
    fs_service::copy_item_as(&source, &dest)
}

#[tauri::command]
pub fn move_item_as(source: String, dest: String) -> Result<(), String> {
    fs_service::move_item_as(&source, &dest)
}

#[tauri::command]
pub fn get_drives() -> Result<Vec<DriveInfo>, String> {
    fs_service::get_drives()
}

#[tauri::command]
pub fn read_file_text(path: String, encoding: Option<String>) -> Result<String, String> {
    fs_service::read_file_text(&path, encoding)
}

#[tauri::command]
pub fn write_file_text(path: String, content: String) -> Result<(), String> {
    std::fs::write(&path, content.as_bytes())
        .map_err(|e| format!("Failed to write file: {}", e))
}

#[tauri::command]
pub fn search_files(start_path: String, pattern: String) -> Result<Vec<FileEntry>, String> {
    fs_service::search_files(&start_path, &pattern)
}

/// Disk-usage analysis runs the heavy recursive walk on a blocking worker so
/// the UI stays responsive while scanning large trees.
#[tauri::command]
pub async fn disk_usage(path: String) -> Result<Vec<fs_service::UsageEntry>, String> {
    tauri::async_runtime::spawn_blocking(move || fs_service::disk_usage(&path))
        .await
        .map_err(|e| format!("disk_usage task failed: {}", e))?
}

#[cfg(unix)]
#[tauri::command]
pub fn chmod_local(path: String, mode: u32) -> Result<(), String> {
    use std::os::unix::fs::PermissionsExt;
    let perm = std::fs::Permissions::from_mode(mode);
    std::fs::set_permissions(&path, perm)
        .map_err(|e| format!("chmod failed: {}", e))
}

#[cfg(not(unix))]
#[tauri::command]
pub fn chmod_local(_path: String, _mode: u32) -> Result<(), String> {
    Err("chmod is only supported on Unix systems".to_string())
}
