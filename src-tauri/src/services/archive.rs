use crate::models::FileEntry;
use std::collections::HashMap;
use std::fs::File;
use std::io::{self, Read};
use std::path::{Path, PathBuf};

#[derive(Clone, Copy, PartialEq)]
pub enum ArchiveFormat {
    Zip,
    Tar,
    TarGz,
}

/// Detect a supported archive format from a file name's extension.
pub fn detect_format(path: &str) -> Option<ArchiveFormat> {
    let lower = path.to_lowercase();
    if lower.ends_with(".zip") {
        Some(ArchiveFormat::Zip)
    } else if lower.ends_with(".tar.gz") || lower.ends_with(".tgz") {
        Some(ArchiveFormat::TarGz)
    } else if lower.ends_with(".tar") {
        Some(ArchiveFormat::Tar)
    } else {
        None
    }
}

pub fn is_archive(path: &str) -> bool {
    detect_format(path).is_some()
}

/// (full internal path, is_dir, size)
type RawEntry = (String, bool, u64);

fn gather_entries(archive_path: &str, fmt: ArchiveFormat) -> Result<Vec<RawEntry>, String> {
    match fmt {
        ArchiveFormat::Zip => {
            let file = File::open(archive_path).map_err(|e| format!("open: {}", e))?;
            let mut zip = zip::ZipArchive::new(file).map_err(|e| format!("zip open: {}", e))?;
            let mut out = Vec::new();
            for i in 0..zip.len() {
                let f = zip.by_index(i).map_err(|e| format!("zip entry: {}", e))?;
                out.push((f.name().to_string(), f.is_dir(), f.size()));
            }
            Ok(out)
        }
        ArchiveFormat::Tar | ArchiveFormat::TarGz => {
            let reader = open_tar_reader(archive_path, fmt)?;
            let mut tar = tar::Archive::new(reader);
            let mut out = Vec::new();
            for entry in tar.entries().map_err(|e| format!("tar entries: {}", e))? {
                let entry = entry.map_err(|e| format!("tar entry: {}", e))?;
                let path = entry
                    .path()
                    .map_err(|e| format!("tar path: {}", e))?
                    .to_string_lossy()
                    .to_string();
                let is_dir = entry.header().entry_type().is_dir();
                let size = entry.header().size().unwrap_or(0);
                out.push((path, is_dir, size));
            }
            Ok(out)
        }
    }
}

fn open_tar_reader(
    archive_path: &str,
    fmt: ArchiveFormat,
) -> Result<Box<dyn Read>, String> {
    let file = File::open(archive_path).map_err(|e| format!("open: {}", e))?;
    match fmt {
        ArchiveFormat::TarGz => Ok(Box::new(flate2::read::GzDecoder::new(file))),
        _ => Ok(Box::new(file)),
    }
}

/// List the immediate children of `inner_path` inside the archive (virtual
/// directory listing). `inner_path` uses `/` separators, empty == archive root.
pub fn list(archive_path: &str, inner_path: &str) -> Result<Vec<FileEntry>, String> {
    let fmt = detect_format(archive_path).ok_or_else(|| "Unsupported archive type".to_string())?;
    let entries = gather_entries(archive_path, fmt)?;

    let inner = inner_path.trim_matches('/');
    let prefix = if inner.is_empty() {
        String::new()
    } else {
        format!("{}/", inner)
    };

    let mut children: HashMap<String, (bool, u64)> = HashMap::new();
    for (name, is_dir, size) in entries {
        let n = name.trim_end_matches('/');
        if !n.starts_with(&prefix) {
            continue;
        }
        let rel = &n[prefix.len()..];
        if rel.is_empty() {
            continue;
        }
        match rel.find('/') {
            Some(idx) => {
                let seg = rel[..idx].to_string();
                children.entry(seg).or_insert((true, 0)).0 = true;
            }
            None => {
                let e = children.entry(rel.to_string()).or_insert((is_dir, size));
                if is_dir {
                    e.0 = true;
                } else {
                    e.1 = size;
                }
            }
        }
    }

    let mut files: Vec<FileEntry> = children
        .into_iter()
        .map(|(name, (is_dir, size))| {
            let full = if prefix.is_empty() {
                name.clone()
            } else {
                format!("{}{}", prefix, name)
            };
            let extension = if is_dir {
                None
            } else {
                Path::new(&name)
                    .extension()
                    .map(|e| e.to_string_lossy().to_string())
            };
            FileEntry {
                name,
                path: full,
                is_directory: is_dir,
                is_symlink: false,
                size: if is_dir { 0 } else { size },
                modified: None,
                created: None,
                extension,
                permissions: None,
            }
        })
        .collect();

    files.sort_by(|a, b| {
        if a.is_directory != b.is_directory {
            return b.is_directory.cmp(&a.is_directory);
        }
        a.name.to_lowercase().cmp(&b.name.to_lowercase())
    });

    Ok(files)
}

fn is_selected(name: &str, inner_paths: &[String]) -> bool {
    if inner_paths.is_empty() {
        return true;
    }
    let n = name.trim_end_matches('/');
    inner_paths
        .iter()
        .any(|p| n == p.as_str() || n.starts_with(&format!("{}/", p)))
}

/// Guard against path traversal (`..`) when computing an output path.
fn safe_join(dest_dir: &Path, rel: &str) -> Option<PathBuf> {
    let mut out = dest_dir.to_path_buf();
    for comp in Path::new(rel).components() {
        match comp {
            std::path::Component::Normal(c) => out.push(c),
            std::path::Component::CurDir => {}
            _ => return None, // ParentDir / RootDir / Prefix → reject
        }
    }
    Some(out)
}

/// Extract entries from the archive into `dest_dir`, preserving their internal
/// directory structure. If `inner_paths` is empty, extract everything.
pub fn extract(
    archive_path: &str,
    inner_paths: Vec<String>,
    dest_dir: &str,
) -> Result<usize, String> {
    let fmt = detect_format(archive_path).ok_or_else(|| "Unsupported archive type".to_string())?;
    let dest = Path::new(dest_dir);
    std::fs::create_dir_all(dest).map_err(|e| format!("create dest: {}", e))?;
    let mut count = 0usize;

    match fmt {
        ArchiveFormat::Zip => {
            let file = File::open(archive_path).map_err(|e| format!("open: {}", e))?;
            let mut zip = zip::ZipArchive::new(file).map_err(|e| format!("zip open: {}", e))?;
            for i in 0..zip.len() {
                let mut f = zip.by_index(i).map_err(|e| format!("zip entry: {}", e))?;
                let name = f.name().to_string();
                if !is_selected(&name, &inner_paths) {
                    continue;
                }
                let out = match safe_join(dest, &name) {
                    Some(p) => p,
                    None => continue,
                };
                if f.is_dir() {
                    std::fs::create_dir_all(&out).map_err(|e| format!("mkdir: {}", e))?;
                } else {
                    if let Some(parent) = out.parent() {
                        std::fs::create_dir_all(parent).map_err(|e| format!("mkdir: {}", e))?;
                    }
                    let mut outfile = File::create(&out).map_err(|e| format!("create: {}", e))?;
                    io::copy(&mut f, &mut outfile).map_err(|e| format!("write: {}", e))?;
                    count += 1;
                }
            }
        }
        ArchiveFormat::Tar | ArchiveFormat::TarGz => {
            let reader = open_tar_reader(archive_path, fmt)?;
            let mut tar = tar::Archive::new(reader);
            for entry in tar.entries().map_err(|e| format!("tar entries: {}", e))? {
                let mut entry = entry.map_err(|e| format!("tar entry: {}", e))?;
                let name = entry
                    .path()
                    .map_err(|e| format!("tar path: {}", e))?
                    .to_string_lossy()
                    .to_string();
                if !is_selected(&name, &inner_paths) {
                    continue;
                }
                let out = match safe_join(dest, &name) {
                    Some(p) => p,
                    None => continue,
                };
                if entry.header().entry_type().is_dir() {
                    std::fs::create_dir_all(&out).map_err(|e| format!("mkdir: {}", e))?;
                } else {
                    if let Some(parent) = out.parent() {
                        std::fs::create_dir_all(parent).map_err(|e| format!("mkdir: {}", e))?;
                    }
                    entry.unpack(&out).map_err(|e| format!("unpack: {}", e))?;
                    count += 1;
                }
            }
        }
    }
    Ok(count)
}

/// Create a new archive at `archive_path` from the given absolute source paths.
/// `format` is "zip" or "targz".
pub fn create(sources: Vec<String>, archive_path: &str, format: &str) -> Result<(), String> {
    match format {
        "zip" => create_zip(sources, archive_path),
        "targz" | "tar.gz" | "tgz" => create_targz(sources, archive_path),
        other => Err(format!("Unsupported archive format: {}", other)),
    }
}

fn create_zip(sources: Vec<String>, archive_path: &str) -> Result<(), String> {
    let file = File::create(archive_path).map_err(|e| format!("create: {}", e))?;
    let mut zip = zip::ZipWriter::new(file);
    let options: zip::write::FileOptions<()> =
        zip::write::FileOptions::default().compression_method(zip::CompressionMethod::Deflated);

    for source in &sources {
        let src = Path::new(source);
        let base = src
            .file_name()
            .map(|s| s.to_string_lossy().to_string())
            .ok_or_else(|| format!("bad source: {}", source))?;
        if src.is_dir() {
            for entry in walkdir::WalkDir::new(src).into_iter().filter_map(|e| e.ok()) {
                let path = entry.path();
                let rel = path.strip_prefix(src).unwrap_or(path);
                let name = if rel.as_os_str().is_empty() {
                    base.clone()
                } else {
                    format!("{}/{}", base, rel.to_string_lossy())
                };
                if path.is_dir() {
                    zip.add_directory(format!("{}/", name), options)
                        .map_err(|e| format!("zip dir: {}", e))?;
                } else {
                    zip.start_file(name, options).map_err(|e| format!("zip file: {}", e))?;
                    let mut f = File::open(path).map_err(|e| format!("open: {}", e))?;
                    io::copy(&mut f, &mut zip).map_err(|e| format!("zip write: {}", e))?;
                }
            }
        } else {
            zip.start_file(base, options).map_err(|e| format!("zip file: {}", e))?;
            let mut f = File::open(src).map_err(|e| format!("open: {}", e))?;
            io::copy(&mut f, &mut zip).map_err(|e| format!("zip write: {}", e))?;
        }
    }
    zip.finish().map_err(|e| format!("zip finish: {}", e))?;
    Ok(())
}

fn create_targz(sources: Vec<String>, archive_path: &str) -> Result<(), String> {
    let file = File::create(archive_path).map_err(|e| format!("create: {}", e))?;
    let enc = flate2::write::GzEncoder::new(file, flate2::Compression::default());
    let mut builder = tar::Builder::new(enc);

    for source in &sources {
        let src = Path::new(source);
        let base = src
            .file_name()
            .map(|s| s.to_string_lossy().to_string())
            .ok_or_else(|| format!("bad source: {}", source))?;
        if src.is_dir() {
            builder
                .append_dir_all(&base, src)
                .map_err(|e| format!("tar append dir: {}", e))?;
        } else {
            let mut f = File::open(src).map_err(|e| format!("open: {}", e))?;
            builder
                .append_file(&base, &mut f)
                .map_err(|e| format!("tar append file: {}", e))?;
        }
    }
    let enc = builder.into_inner().map_err(|e| format!("tar finish: {}", e))?;
    enc.finish().map_err(|e| format!("gz finish: {}", e))?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn tmpdir(tag: &str) -> PathBuf {
        let mut d = std::env::temp_dir();
        d.push(format!("tcmp_archive_test_{}_{}", tag, std::process::id()));
        let _ = std::fs::remove_dir_all(&d);
        std::fs::create_dir_all(&d).unwrap();
        d
    }

    fn roundtrip(format: &str, ext: &str) {
        let work = tmpdir(format);
        // Build a source tree: src/a.txt and src/sub/b.txt
        let src = work.join("src");
        std::fs::create_dir_all(src.join("sub")).unwrap();
        std::fs::write(src.join("a.txt"), b"hello").unwrap();
        std::fs::write(src.join("sub/b.txt"), b"world").unwrap();

        let archive = work.join(format!("out.{}", ext));
        create(
            vec![src.to_string_lossy().to_string()],
            archive.to_str().unwrap(),
            format,
        )
        .unwrap();
        assert!(archive.exists());

        // Root listing should contain the "src" dir.
        let root = list(archive.to_str().unwrap(), "").unwrap();
        assert!(root.iter().any(|e| e.name == "src" && e.is_directory));

        // Listing inside src should show a.txt and sub.
        let inside = list(archive.to_str().unwrap(), "src").unwrap();
        assert!(inside.iter().any(|e| e.name == "a.txt" && !e.is_directory));
        assert!(inside.iter().any(|e| e.name == "sub" && e.is_directory));

        // Extract everything and verify content.
        let out = work.join("out");
        extract(archive.to_str().unwrap(), vec![], out.to_str().unwrap()).unwrap();
        assert_eq!(std::fs::read(out.join("src/a.txt")).unwrap(), b"hello");
        assert_eq!(std::fs::read(out.join("src/sub/b.txt")).unwrap(), b"world");

        let _ = std::fs::remove_dir_all(&work);
    }

    #[test]
    fn zip_roundtrip() {
        roundtrip("zip", "zip");
    }

    #[test]
    fn targz_roundtrip() {
        roundtrip("targz", "tar.gz");
    }
}
