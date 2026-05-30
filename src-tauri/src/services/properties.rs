use std::io::Read;
use std::path::Path;

#[cfg(unix)]
fn format_mode(mode: u32) -> String {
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

#[derive(serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Xattr {
    pub key: String,
    pub value: String,
}

#[derive(serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct FileProperties {
    pub name: String,
    pub path: String,
    pub is_dir: bool,
    pub is_symlink: bool,
    pub size: u64,
    pub modified: Option<String>,
    pub created: Option<String>,
    pub accessed: Option<String>,
    pub permissions: Option<String>,
    pub mode_octal: Option<String>,
    pub owner: Option<String>,
    pub group: Option<String>,
    pub xattrs: Vec<Xattr>,
}

fn rfc3339(t: std::io::Result<std::time::SystemTime>) -> Option<String> {
    t.ok()
        .and_then(|st| st.duration_since(std::time::UNIX_EPOCH).ok())
        .and_then(|d| chrono::DateTime::from_timestamp(d.as_secs() as i64, d.subsec_nanos()))
        .map(|dt| dt.to_rfc3339())
}

pub fn file_properties(path: &str) -> Result<FileProperties, String> {
    let p = Path::new(path);
    let meta = std::fs::symlink_metadata(p).map_err(|e| format!("stat: {}", e))?;
    let name = p
        .file_name()
        .map(|s| s.to_string_lossy().to_string())
        .unwrap_or_else(|| path.to_string());

    #[cfg(unix)]
    let (permissions, mode_octal, owner, group) = {
        use std::os::unix::fs::MetadataExt;
        use std::os::unix::fs::PermissionsExt;
        let mode = meta.permissions().mode();
        (
            Some(format_mode(mode)),
            Some(format!("{:o}", mode & 0o7777)),
            Some(meta.uid().to_string()),
            Some(meta.gid().to_string()),
        )
    };
    #[cfg(not(unix))]
    let (permissions, mode_octal, owner, group) = (None, None, None, None);

    // Extended attributes (best-effort; empty on unsupported platforms).
    let mut xattrs = Vec::new();
    #[cfg(unix)]
    {
        if let Ok(names) = xattr::list(p) {
            for name in names {
                let key = name.to_string_lossy().to_string();
                let value = xattr::get(p, &name)
                    .ok()
                    .flatten()
                    .map(|b| String::from_utf8_lossy(&b).chars().take(256).collect())
                    .unwrap_or_default();
                xattrs.push(Xattr { key, value });
            }
        }
    }

    Ok(FileProperties {
        name,
        path: path.to_string(),
        is_dir: meta.is_dir(),
        is_symlink: meta.file_type().is_symlink(),
        size: meta.len(),
        modified: rfc3339(meta.modified()),
        created: rfc3339(meta.created()),
        accessed: rfc3339(meta.accessed()),
        permissions,
        mode_octal,
        owner,
        group,
        xattrs,
    })
}

/// Compute a file hash on demand. `algo` is "sha256" or "md5".
pub fn file_hash(path: &str, algo: &str) -> Result<String, String> {
    let mut file = std::fs::File::open(path).map_err(|e| format!("open: {}", e))?;
    let mut buf = vec![0u8; 65536];

    match algo {
        "sha256" => {
            use sha2::{Digest, Sha256};
            let mut hasher = Sha256::new();
            loop {
                let n = file.read(&mut buf).map_err(|e| format!("read: {}", e))?;
                if n == 0 {
                    break;
                }
                hasher.update(&buf[..n]);
            }
            Ok(format!("{:x}", hasher.finalize()))
        }
        "md5" => {
            use md5::{Digest, Md5};
            let mut hasher = Md5::new();
            loop {
                let n = file.read(&mut buf).map_err(|e| format!("read: {}", e))?;
                if n == 0 {
                    break;
                }
                hasher.update(&buf[..n]);
            }
            Ok(format!("{:x}", hasher.finalize()))
        }
        other => Err(format!("Unsupported hash algorithm: {}", other)),
    }
}
