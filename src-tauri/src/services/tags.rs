use std::collections::HashMap;
use std::path::Path;

const XATTR_KEY: &str = "user.tcmp.tags";
const FALLBACK_FILE: &str = ".tcmp_tags.json";

/// Read the per-directory JSON fallback map (file name -> tags).
fn read_fallback(dir: &Path) -> HashMap<String, Vec<String>> {
    let file = dir.join(FALLBACK_FILE);
    std::fs::read_to_string(&file)
        .ok()
        .and_then(|s| serde_json::from_str(&s).ok())
        .unwrap_or_default()
}

fn write_fallback(dir: &Path, map: &HashMap<String, Vec<String>>) -> Result<(), String> {
    let file = dir.join(FALLBACK_FILE);
    if map.is_empty() {
        let _ = std::fs::remove_file(&file);
        return Ok(());
    }
    let json = serde_json::to_string(map).map_err(|e| format!("serialize tags: {}", e))?;
    std::fs::write(&file, json).map_err(|e| format!("write tags file: {}", e))
}

#[cfg(unix)]
fn xattr_get(path: &Path) -> Option<Vec<String>> {
    match xattr::get(path, XATTR_KEY) {
        Ok(Some(bytes)) => serde_json::from_slice(&bytes).ok(),
        _ => None,
    }
}

#[cfg(unix)]
fn xattr_set(path: &Path, tags: &[String]) -> bool {
    let json = match serde_json::to_vec(tags) {
        Ok(v) => v,
        Err(_) => return false,
    };
    if tags.is_empty() {
        // Best-effort removal; ignore "not present" errors.
        let _ = xattr::remove(path, XATTR_KEY);
        return true;
    }
    xattr::set(path, XATTR_KEY, &json).is_ok()
}

#[cfg(not(unix))]
fn xattr_get(_path: &Path) -> Option<Vec<String>> {
    None
}

#[cfg(not(unix))]
fn xattr_set(_path: &Path, _tags: &[String]) -> bool {
    false
}

/// Tags for a single path. Prefers xattr, falling back to the per-directory
/// JSON map when xattrs are unavailable.
pub fn get_tags(path: &str) -> Vec<String> {
    let p = Path::new(path);
    if let Some(tags) = xattr_get(p) {
        return tags;
    }
    if let (Some(dir), Some(name)) = (p.parent(), p.file_name()) {
        let map = read_fallback(dir);
        if let Some(tags) = map.get(&name.to_string_lossy().to_string()) {
            return tags.clone();
        }
    }
    Vec::new()
}

/// Assign (replace) the tags for a path.
pub fn set_tags(path: &str, tags: Vec<String>) -> Result<(), String> {
    let p = Path::new(path);
    // Normalize: trim, drop empties, dedup.
    let mut clean: Vec<String> = Vec::new();
    for t in tags {
        let t = t.trim().to_string();
        if !t.is_empty() && !clean.contains(&t) {
            clean.push(t);
        }
    }

    if xattr_set(p, &clean) {
        return Ok(());
    }

    // Fallback to JSON map in the containing directory.
    let dir = p.parent().ok_or_else(|| "Invalid path".to_string())?;
    let name = p
        .file_name()
        .ok_or_else(|| "Invalid path".to_string())?
        .to_string_lossy()
        .to_string();
    let mut map = read_fallback(dir);
    if clean.is_empty() {
        map.remove(&name);
    } else {
        map.insert(name, clean);
    }
    write_fallback(dir, &map)
}

/// Tags for every entry in a directory (name -> tags), for batch display.
pub fn list_tags_in_dir(dir: &str) -> Result<HashMap<String, Vec<String>>, String> {
    let dir_path = Path::new(dir);
    let mut out: HashMap<String, Vec<String>> = HashMap::new();

    // Start from the JSON fallback (cheap single read).
    for (name, tags) in read_fallback(dir_path) {
        if !tags.is_empty() {
            out.insert(name, tags);
        }
    }

    // Overlay xattr-based tags (authoritative when present).
    if let Ok(rd) = std::fs::read_dir(dir_path) {
        for entry in rd.flatten() {
            if let Some(tags) = xattr_get(&entry.path()) {
                let name = entry.file_name().to_string_lossy().to_string();
                if tags.is_empty() {
                    out.remove(&name);
                } else {
                    out.insert(name, tags);
                }
            }
        }
    }

    Ok(out)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn roundtrip_tags() {
        let mut dir = std::env::temp_dir();
        dir.push(format!("tcmp_tags_test_{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&dir).unwrap();
        let file = dir.join("a.txt");
        std::fs::write(&file, b"x").unwrap();

        let fp = file.to_str().unwrap();
        assert!(get_tags(fp).is_empty());
        set_tags(fp, vec!["work".into(), "red".into(), "work".into()]).unwrap();
        let tags = get_tags(fp);
        assert_eq!(tags, vec!["work".to_string(), "red".to_string()]);

        let map = list_tags_in_dir(dir.to_str().unwrap()).unwrap();
        assert_eq!(map.get("a.txt").cloned().unwrap_or_default().len(), 2);

        set_tags(fp, vec![]).unwrap();
        assert!(get_tags(fp).is_empty());

        let _ = std::fs::remove_dir_all(&dir);
    }
}
