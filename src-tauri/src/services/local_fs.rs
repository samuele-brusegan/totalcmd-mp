use crate::models::{DriveInfo, FileEntry};
use std::fs;
use std::path::Path;
use std::time::UNIX_EPOCH;
use walkdir::WalkDir;

#[cfg(unix)]
use std::os::unix::fs::PermissionsExt;

pub fn list_directory(path: &str) -> Result<Vec<FileEntry>, String> {
    let dir_path = Path::new(path);
    if !dir_path.exists() {
        return Err(format!("Path does not exist: {}", path));
    }
    if !dir_path.is_dir() {
        return Err(format!("Path is not a directory: {}", path));
    }

    let mut entries = Vec::new();

    let read_dir = fs::read_dir(dir_path).map_err(|e| format!("Failed to read directory: {}", e))?;

    for entry_result in read_dir {
        let entry = match entry_result {
            Ok(e) => e,
            Err(e) => {
                log::warn!("Failed to read entry: {}", e);
                continue;
            }
        };

        let name = entry.file_name().to_string_lossy().to_string();
        let entry_path = entry.path();
        let path_str = entry_path.to_string_lossy().to_string();

        let metadata = match entry.metadata() {
            Ok(m) => m,
            Err(e) => {
                log::warn!("Failed to read metadata for {}: {}", name, e);
                entries.push(FileEntry {
                    name,
                    path: path_str,
                    is_directory: false,
                    is_symlink: false,
                    size: 0,
                    modified: None,
                    created: None,
                    extension: None,
                    permissions: None,
                });
                continue;
            }
        };

        let is_symlink = entry.file_type().map(|ft| ft.is_symlink()).unwrap_or(false);
        let is_directory = metadata.is_dir();
        let size = if is_directory { 0 } else { metadata.len() };

        let modified = metadata
            .modified()
            .ok()
            .and_then(|t| t.duration_since(UNIX_EPOCH).ok())
            .map(|d| {
                chrono::DateTime::from_timestamp(d.as_secs() as i64, d.subsec_nanos())
                    .map(|dt| dt.to_rfc3339())
                    .unwrap_or_default()
            });

        let created = metadata
            .created()
            .ok()
            .and_then(|t| t.duration_since(UNIX_EPOCH).ok())
            .map(|d| {
                chrono::DateTime::from_timestamp(d.as_secs() as i64, d.subsec_nanos())
                    .map(|dt| dt.to_rfc3339())
                    .unwrap_or_default()
            });

        let extension = if is_directory {
            None
        } else {
            entry_path
                .extension()
                .map(|e| e.to_string_lossy().to_string())
        };

        #[cfg(unix)]
        let permissions = Some(format_unix_permissions(metadata.permissions().mode()));
        #[cfg(not(unix))]
        let permissions = None;

        entries.push(FileEntry {
            name,
            path: path_str,
            is_directory,
            is_symlink,
            size,
            modified,
            created,
            extension,
            permissions,
        });
    }

    entries.sort_by(|a, b| {
        if a.is_directory != b.is_directory {
            return b.is_directory.cmp(&a.is_directory);
        }
        a.name.to_lowercase().cmp(&b.name.to_lowercase())
    });

    Ok(entries)
}

/// A user plugin: its file stem (name) and JavaScript source.
#[derive(serde::Serialize, Clone)]
pub struct PluginFile {
    pub name: String,
    pub code: String,
}

/// Read all `*.js` plugins from `~/.config/totalcmd-mp/plugins/`.
pub fn list_plugins() -> Result<Vec<PluginFile>, String> {
    let mut dir = dirs::config_dir().ok_or_else(|| "No config dir".to_string())?;
    dir.push("totalcmd-mp");
    dir.push("plugins");
    if !dir.exists() {
        // Create it so users have a place to drop plugins.
        let _ = fs::create_dir_all(&dir);
        return Ok(Vec::new());
    }
    let mut out = Vec::new();
    for entry in fs::read_dir(&dir).map_err(|e| format!("read plugins dir: {}", e))? {
        let entry = match entry {
            Ok(e) => e,
            Err(_) => continue,
        };
        let path = entry.path();
        if path.extension().and_then(|e| e.to_str()) == Some("js") {
            if let Ok(code) = fs::read_to_string(&path) {
                let name = path
                    .file_stem()
                    .map(|s| s.to_string_lossy().to_string())
                    .unwrap_or_default();
                out.push(PluginFile { name, code });
            }
        }
    }
    out.sort_by(|a, b| a.name.cmp(&b.name));
    Ok(out)
}

pub fn get_home_directory() -> Result<String, String> {
    dirs::home_dir()
        .map(|p| p.to_string_lossy().to_string())
        .ok_or_else(|| "Could not determine home directory".to_string())
}

pub fn create_directory(path: &str) -> Result<(), String> {
    fs::create_dir_all(path).map_err(|e| format!("Failed to create directory: {}", e))
}

pub fn delete_items(paths: Vec<String>) -> Result<(), String> {
    for path_str in &paths {
        let path = Path::new(path_str);
        if path.is_dir() {
            fs::remove_dir_all(path)
                .map_err(|e| format!("Failed to delete directory {}: {}", path_str, e))?;
        } else {
            fs::remove_file(path)
                .map_err(|e| format!("Failed to delete file {}: {}", path_str, e))?;
        }
    }
    Ok(())
}

/// Information about a single item currently sitting in the trash, used to
/// support Undo (restore) of the most recent delete operation.
#[derive(serde::Serialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct TrashedItem {
    pub id: String,
    pub name: String,
    pub original_path: String,
}

/// Move items to trash and return restore handles for each one (in the same
/// order as `paths`). On platforms where listing the trash is unsupported the
/// returned vector may be empty even though the delete succeeded.
#[cfg(all(unix, not(target_os = "macos")))]
pub fn trash_items_with_handles(paths: Vec<String>) -> Result<Vec<TrashedItem>, String> {
    let mut handles = Vec::new();
    for path_str in &paths {
        let original = std::fs::canonicalize(path_str)
            .map(|p| p.to_string_lossy().to_string())
            .unwrap_or_else(|_| path_str.clone());
        trash::delete(path_str)
            .map_err(|e| format!("Failed to move {} to trash: {}", path_str, e))?;
        // Find the freshly-trashed item matching this original path.
        if let Ok(items) = trash::os_limited::list() {
            if let Some(found) = items
                .into_iter()
                .filter(|it| it.original_path().to_string_lossy() == original)
                .max_by_key(|it| it.time_deleted)
            {
                let name = found.name.to_string_lossy().to_string();
                handles.push(TrashedItem {
                    id: name.clone(),
                    name,
                    original_path: original,
                });
            }
        }
    }
    Ok(handles)
}

#[cfg(not(all(unix, not(target_os = "macos"))))]
pub fn trash_items_with_handles(paths: Vec<String>) -> Result<Vec<TrashedItem>, String> {
    for path_str in &paths {
        trash::delete(path_str)
            .map_err(|e| format!("Failed to move {} to trash: {}", path_str, e))?;
    }
    Ok(Vec::new())
}

/// Restore previously trashed items (identified by their in-trash name) back to
/// their original locations. Only supported on Linux/Freedesktop platforms.
#[cfg(all(unix, not(target_os = "macos")))]
pub fn restore_trashed(ids: Vec<String>) -> Result<(), String> {
    let all = trash::os_limited::list().map_err(|e| format!("Failed to list trash: {}", e))?;
    let to_restore: Vec<_> = all
        .into_iter()
        .filter(|it| ids.contains(&it.name.to_string_lossy().to_string()))
        .collect();
    if to_restore.is_empty() {
        return Err("No matching items found in trash".to_string());
    }
    trash::os_limited::restore_all(to_restore)
        .map_err(|e| format!("Failed to restore from trash: {}", e))
}

#[cfg(not(all(unix, not(target_os = "macos"))))]
pub fn restore_trashed(_ids: Vec<String>) -> Result<(), String> {
    Err("Restoring from trash is not supported on this platform".to_string())
}

pub fn rename_item(old_path: &str, new_path: &str) -> Result<(), String> {
    fs::rename(old_path, new_path)
        .map_err(|e| format!("Failed to rename {} to {}: {}", old_path, new_path, e))
}

pub fn copy_items(sources: Vec<String>, dest_dir: &str) -> Result<(), String> {
    let dest_path = Path::new(dest_dir);
    if !dest_path.is_dir() {
        return Err(format!("Destination is not a directory: {}", dest_dir));
    }

    for source_str in &sources {
        let source = Path::new(source_str);
        let file_name = source
            .file_name()
            .ok_or_else(|| format!("Invalid source path: {}", source_str))?;
        let dest = dest_path.join(file_name);

        if source.is_dir() {
            copy_dir_recursive(source, &dest)?;
        } else {
            fs::copy(source, &dest)
                .map_err(|e| format!("Failed to copy {} to {}: {}", source_str, dest.display(), e))?;
        }
    }
    Ok(())
}

pub fn move_items(sources: Vec<String>, dest_dir: &str) -> Result<(), String> {
    let dest_path = Path::new(dest_dir);
    if !dest_path.is_dir() {
        return Err(format!("Destination is not a directory: {}", dest_dir));
    }

    for source_str in &sources {
        let source = Path::new(source_str);
        let file_name = source
            .file_name()
            .ok_or_else(|| format!("Invalid source path: {}", source_str))?;
        let dest = dest_path.join(file_name);

        if fs::rename(source, &dest).is_err() {
            if source.is_dir() {
                copy_dir_recursive(source, &dest)?;
                fs::remove_dir_all(source)
                    .map_err(|e| format!("Failed to remove source after move: {}", e))?;
            } else {
                fs::copy(source, &dest).map_err(|e| format!("Failed to copy for move: {}", e))?;
                fs::remove_file(source)
                    .map_err(|e| format!("Failed to remove source after move: {}", e))?;
            }
        }
    }
    Ok(())
}

/// Copy a single item (file or directory) to an explicit destination path.
/// Used for conflict-resolution "rename" so the target name can differ from
/// the source name.
pub fn copy_item_as(source: &str, dest: &str) -> Result<(), String> {
    let src = Path::new(source);
    let dst = Path::new(dest);
    if src.is_dir() {
        copy_dir_recursive(src, dst)
    } else {
        if let Some(parent) = dst.parent() {
            fs::create_dir_all(parent)
                .map_err(|e| format!("Failed to create parent dir: {}", e))?;
        }
        fs::copy(src, dst)
            .map(|_| ())
            .map_err(|e| format!("Failed to copy {} to {}: {}", source, dest, e))
    }
}

/// Move a single item (file or directory) to an explicit destination path.
pub fn move_item_as(source: &str, dest: &str) -> Result<(), String> {
    let src = Path::new(source);
    let dst = Path::new(dest);
    if fs::rename(src, dst).is_ok() {
        return Ok(());
    }
    // Cross-device or other rename failure: fall back to copy + delete.
    copy_item_as(source, dest)?;
    if src.is_dir() {
        fs::remove_dir_all(src).map_err(|e| format!("Failed to remove source after move: {}", e))
    } else {
        fs::remove_file(src).map_err(|e| format!("Failed to remove source after move: {}", e))
    }
}

fn copy_dir_recursive(src: &Path, dst: &Path) -> Result<(), String> {
    fs::create_dir_all(dst).map_err(|e| format!("Failed to create directory {}: {}", dst.display(), e))?;

    for entry in fs::read_dir(src).map_err(|e| format!("Failed to read directory: {}", e))? {
        let entry = entry.map_err(|e| format!("Failed to read entry: {}", e))?;
        let entry_dst = dst.join(entry.file_name());

        if entry.file_type().map_err(|e| format!("Failed to get type: {}", e))?.is_dir() {
            copy_dir_recursive(&entry.path(), &entry_dst)?;
        } else {
            fs::copy(entry.path(), &entry_dst)
                .map_err(|e| format!("Failed to copy file: {}", e))?;
        }
    }
    Ok(())
}

/// One row of the disk-usage analyzer: a direct child of the scanned dir and
/// its recursively-computed total size.
#[derive(serde::Serialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct UsageEntry {
    pub name: String,
    pub path: String,
    pub size: u64,
    pub is_dir: bool,
}

/// Recursively sum the byte size of everything under `path`.
fn dir_total_size(path: &Path) -> u64 {
    let mut total = 0u64;
    for entry in WalkDir::new(path)
        .min_depth(1)
        .follow_links(false)
        .into_iter()
        .filter_map(|e| e.ok())
    {
        if let Ok(meta) = entry.metadata() {
            if meta.is_file() {
                total += meta.len();
            }
        }
    }
    total
}

/// Compute the size of each immediate child of `path`, parallelizing the
/// recursive walk of subdirectories across worker threads. Returns rows sorted
/// by size descending. Intended to be run off the UI thread.
pub fn disk_usage(path: &str) -> Result<Vec<UsageEntry>, String> {
    let dir = Path::new(path);
    if !dir.is_dir() {
        return Err(format!("Not a directory: {}", path));
    }

    let mut children: Vec<(String, std::path::PathBuf, bool)> = Vec::new();
    for entry in fs::read_dir(dir).map_err(|e| format!("read_dir: {}", e))? {
        let entry = match entry {
            Ok(e) => e,
            Err(_) => continue,
        };
        let name = entry.file_name().to_string_lossy().to_string();
        let p = entry.path();
        let is_dir = p.is_dir();
        children.push((name, p, is_dir));
    }

    // Parallelize the heavy recursive walks across a bounded thread pool.
    use std::sync::{Arc, Mutex};
    let queue = Arc::new(Mutex::new(children.into_iter().collect::<Vec<_>>()));
    let results: Arc<Mutex<Vec<UsageEntry>>> = Arc::new(Mutex::new(Vec::new()));
    let workers = std::thread::available_parallelism()
        .map(|n| n.get())
        .unwrap_or(4)
        .clamp(1, 16);

    let mut handles = Vec::with_capacity(workers);
    for _ in 0..workers {
        let queue = queue.clone();
        let results = results.clone();
        handles.push(std::thread::spawn(move || loop {
            let item = queue.lock().unwrap().pop();
            let (name, p, is_dir) = match item {
                Some(x) => x,
                None => break,
            };
            let size = if is_dir {
                dir_total_size(&p)
            } else {
                fs::metadata(&p).map(|m| m.len()).unwrap_or(0)
            };
            results.lock().unwrap().push(UsageEntry {
                name,
                path: p.to_string_lossy().to_string(),
                size,
                is_dir,
            });
        }));
    }
    for h in handles {
        let _ = h.join();
    }

    let mut out = Arc::try_unwrap(results)
        .map(|m| m.into_inner().unwrap())
        .unwrap_or_default();
    out.sort_by(|a, b| b.size.cmp(&a.size));
    Ok(out)
}

pub fn read_file_text(path: &str, _encoding: Option<String>) -> Result<String, String> {
    fs::read_to_string(path).map_err(|e| format!("Failed to read file: {}", e))
}

pub fn get_drives() -> Result<Vec<DriveInfo>, String> {
    let mut drives = Vec::new();

    #[cfg(target_os = "linux")]
    {
        if let Ok(content) = fs::read_to_string("/proc/mounts") {
            for line in content.lines() {
                let parts: Vec<&str> = line.split_whitespace().collect();
                if parts.len() >= 2 {
                    let mount_point = parts[1];
                    if mount_point == "/"
                        || mount_point.starts_with("/home")
                        || mount_point.starts_with("/media")
                        || mount_point.starts_with("/mnt")
                    {
                        drives.push(DriveInfo {
                            name: parts[0].to_string(),
                            mount_point: mount_point.to_string(),
                            total_space: None,
                            available_space: None,
                        });
                    }
                }
            }
        }
        if drives.is_empty() {
            drives.push(DriveInfo {
                name: "/".to_string(),
                mount_point: "/".to_string(),
                total_space: None,
                available_space: None,
            });
        }
    }

    #[cfg(target_os = "windows")]
    {
        for letter in b'A'..=b'Z' {
            let drive = format!("{}:\\", letter as char);
            if Path::new(&drive).exists() {
                drives.push(DriveInfo {
                    name: format!("{}:", letter as char),
                    mount_point: drive,
                    total_space: None,
                    available_space: None,
                });
            }
        }
    }

    #[cfg(target_os = "macos")]
    {
        drives.push(DriveInfo {
            name: "Macintosh HD".to_string(),
            mount_point: "/".to_string(),
            total_space: None,
            available_space: None,
        });
        if let Ok(volumes) = fs::read_dir("/Volumes") {
            for entry in volumes.flatten() {
                let name = entry.file_name().to_string_lossy().to_string();
                if name != "Macintosh HD" {
                    drives.push(DriveInfo {
                        name,
                        mount_point: entry.path().to_string_lossy().to_string(),
                        total_space: None,
                        available_space: None,
                    });
                }
            }
        }
    }

    Ok(drives)
}

#[cfg(unix)]
fn format_unix_permissions(mode: u32) -> String {
    let mut perms = String::with_capacity(9);
    let flags = [
        (0o400, 'r'), (0o200, 'w'), (0o100, 'x'),
        (0o040, 'r'), (0o020, 'w'), (0o010, 'x'),
        (0o004, 'r'), (0o002, 'w'), (0o001, 'x'),
    ];
    for (mask, ch) in flags {
        perms.push(if mode & mask != 0 { ch } else { '-' });
    }
    perms
}

pub fn search_files(start_path: &str, pattern: &str) -> Result<Vec<FileEntry>, String> {
    let path = Path::new(start_path);
    if !path.exists() {
        return Err(format!("Path does not exist: {}", start_path));
    }

    let pattern_lower = pattern.to_lowercase();
    let is_glob = pattern.contains('*') || pattern.contains('?');
    let mut results = Vec::new();
    const MAX_RESULTS: usize = 500;

    for entry in WalkDir::new(path)
        .min_depth(1)
        .max_depth(10)
        .into_iter()
        .filter_map(|e| e.ok())
    {
        let name = entry.file_name().to_string_lossy().to_lowercase();
        let matches = if is_glob {
            glob_match(&pattern_lower, &name)
        } else {
            name.contains(&pattern_lower)
        };

        if matches {
            let entry_path = entry.path();
            if let Ok(meta) = entry.metadata() {
                let file_entry = build_file_entry_from_path(entry_path, &meta);
                results.push(file_entry);
                if results.len() >= MAX_RESULTS {
                    break;
                }
            }
        }
    }

    Ok(results)
}

fn glob_match(pattern: &str, name: &str) -> bool {
    let pat_chars: Vec<char> = pattern.chars().collect();
    let name_chars: Vec<char> = name.chars().collect();
    glob_match_rec(&pat_chars, 0, &name_chars, 0)
}

fn glob_match_rec(pat: &[char], pi: usize, name: &[char], ni: usize) -> bool {
    if pi == pat.len() {
        return ni == name.len();
    }
    match pat[pi] {
        '*' => {
            for i in ni..=name.len() {
                if glob_match_rec(pat, pi + 1, name, i) {
                    return true;
                }
            }
            false
        }
        '?' => {
            if ni < name.len() {
                glob_match_rec(pat, pi + 1, name, ni + 1)
            } else {
                false
            }
        }
        c => {
            if ni < name.len() && name[ni] == c {
                glob_match_rec(pat, pi + 1, name, ni + 1)
            } else {
                false
            }
        }
    }
}

fn build_file_entry_from_path(path: &Path, meta: &fs::Metadata) -> FileEntry {
    let name = path.file_name().unwrap_or_default().to_string_lossy().to_string();
    let is_directory = meta.is_dir();
    let extension = if is_directory {
        None
    } else {
        path.extension().map(|e| e.to_string_lossy().to_string())
    };
    let size = if is_directory { 0 } else { meta.len() };
    let modified = meta
        .modified()
        .ok()
        .and_then(|t| t.duration_since(UNIX_EPOCH).ok())
        .map(|d| {
            chrono::DateTime::from_timestamp(d.as_secs() as i64, d.subsec_nanos())
                .map(|dt| dt.to_rfc3339())
                .unwrap_or_default()
        });
    let created = meta
        .created()
        .ok()
        .and_then(|t| t.duration_since(UNIX_EPOCH).ok())
        .map(|d| {
            chrono::DateTime::from_timestamp(d.as_secs() as i64, d.subsec_nanos())
                .map(|dt| dt.to_rfc3339())
                .unwrap_or_default()
        });

    #[cfg(unix)]
    let permissions = Some(format_unix_permissions(meta.permissions().mode()));
    #[cfg(not(unix))]
    let permissions = None;

    FileEntry {
        name,
        path: path.to_string_lossy().to_string(),
        is_directory,
        is_symlink: meta.is_symlink(),
        size,
        modified,
        created,
        extension,
        permissions,
    }
}
