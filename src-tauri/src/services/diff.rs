use similar::TextDiff;
use std::path::Path;

const MAX_BYTES: u64 = 8 * 1024 * 1024; // 8 MB cap to keep diffs responsive

#[derive(serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DiffResult {
    /// "text" or "binary"
    pub kind: String,
    /// Unified-diff style text (binary diffs compare hexdumps).
    pub diff: String,
    pub identical: bool,
    pub left_name: String,
    pub right_name: String,
}

fn is_binary(bytes: &[u8]) -> bool {
    let sample = &bytes[..bytes.len().min(8192)];
    sample.contains(&0)
}

fn hexdump(bytes: &[u8]) -> String {
    let mut out = String::new();
    for (i, chunk) in bytes.chunks(16).enumerate() {
        let offset = i * 16;
        let hex: Vec<String> = chunk.iter().map(|b| format!("{:02x}", b)).collect();
        let ascii: String = chunk
            .iter()
            .map(|&b| if (0x20..0x7f).contains(&b) { b as char } else { '.' })
            .collect();
        out.push_str(&format!("{:08x}  {:<47}  {}\n", offset, hex.join(" "), ascii));
    }
    out
}

fn base_name(path: &str) -> String {
    Path::new(path)
        .file_name()
        .map(|s| s.to_string_lossy().to_string())
        .unwrap_or_else(|| path.to_string())
}

pub fn diff_files(path_a: &str, path_b: &str) -> Result<DiffResult, String> {
    for p in [path_a, path_b] {
        let meta = std::fs::metadata(p).map_err(|e| format!("stat {}: {}", p, e))?;
        if meta.len() > MAX_BYTES {
            return Err(format!("File too large to diff (> {} MB): {}", MAX_BYTES / 1024 / 1024, p));
        }
    }

    let a = std::fs::read(path_a).map_err(|e| format!("read {}: {}", path_a, e))?;
    let b = std::fs::read(path_b).map_err(|e| format!("read {}: {}", path_b, e))?;

    let identical = a == b;
    let binary = is_binary(&a) || is_binary(&b);
    let left_name = base_name(path_a);
    let right_name = base_name(path_b);

    let (kind, left_text, right_text) = if binary {
        ("binary", hexdump(&a), hexdump(&b))
    } else {
        (
            "text",
            String::from_utf8_lossy(&a).to_string(),
            String::from_utf8_lossy(&b).to_string(),
        )
    };

    let diff = if identical {
        String::new()
    } else {
        TextDiff::from_lines(&left_text, &right_text)
            .unified_diff()
            .header(&left_name, &right_name)
            .to_string()
    };

    Ok(DiffResult {
        kind: kind.to_string(),
        diff,
        identical,
        left_name,
        right_name,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn text_diff_works() {
        let mut dir = std::env::temp_dir();
        dir.push(format!("tcmp_diff_test_{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&dir).unwrap();
        let a = dir.join("a.txt");
        let b = dir.join("b.txt");
        std::fs::write(&a, "line1\nline2\nline3\n").unwrap();
        std::fs::write(&b, "line1\nCHANGED\nline3\n").unwrap();
        let res = diff_files(a.to_str().unwrap(), b.to_str().unwrap()).unwrap();
        assert_eq!(res.kind, "text");
        assert!(!res.identical);
        assert!(res.diff.contains("-line2"));
        assert!(res.diff.contains("+CHANGED"));
        let _ = std::fs::remove_dir_all(&dir);
    }
}
