use crate::models::FileEntry;
use crate::services::archive as svc;

#[tauri::command]
pub fn archive_is_supported(path: String) -> bool {
    svc::is_archive(&path)
}

#[tauri::command]
pub fn archive_list(archive_path: String, inner_path: String) -> Result<Vec<FileEntry>, String> {
    svc::list(&archive_path, &inner_path)
}

#[tauri::command]
pub fn archive_extract(
    archive_path: String,
    inner_paths: Vec<String>,
    dest_dir: String,
) -> Result<usize, String> {
    svc::extract(&archive_path, inner_paths, &dest_dir)
}

#[tauri::command]
pub fn archive_create(
    sources: Vec<String>,
    archive_path: String,
    format: String,
) -> Result<(), String> {
    svc::create(sources, &archive_path, &format)
}
