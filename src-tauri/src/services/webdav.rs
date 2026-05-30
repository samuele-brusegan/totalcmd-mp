use crate::models::{Connection, FileEntry};
use reqwest::blocking::Client;
use reqwest::Method;
use std::path::Path;
use std::time::Duration;

/// Minimal WebDAV client built on blocking reqwest. Each operation is an
/// independent HTTP request (WebDAV is stateless), so there is no persistent
/// connection to keep open.
pub struct WebDavClient {
    client: Client,
    base: String, // e.g. https://host:443  (no trailing slash)
    user: String,
    pass: String,
}

fn percent_decode(s: &str) -> String {
    let bytes = s.as_bytes();
    let mut out: Vec<u8> = Vec::with_capacity(bytes.len());
    let mut i = 0;
    while i < bytes.len() {
        if bytes[i] == b'%' && i + 2 < bytes.len() {
            let hi = (bytes[i + 1] as char).to_digit(16);
            let lo = (bytes[i + 2] as char).to_digit(16);
            if let (Some(h), Some(l)) = (hi, lo) {
                out.push((h * 16 + l) as u8);
                i += 3;
                continue;
            }
        }
        out.push(bytes[i]);
        i += 1;
    }
    String::from_utf8_lossy(&out).to_string()
}

/// Find the inner text of the first `<[ns:]localname> ... </[ns:]localname>`.
fn inner_tag(block: &str, localname: &str) -> Option<String> {
    let needle_open = format!("{}>", localname);
    let start_tag = block.find(&needle_open).and_then(|pos| {
        // Ensure the char before localname is '<' or ':'.
        let before = block[..pos].chars().last()?;
        if before == '<' || before == ':' {
            Some(pos + needle_open.len())
        } else {
            None
        }
    })?;
    let rest = &block[start_tag..];
    let close = format!("{}>", localname);
    // Closing tag looks like </ns:localname> — find "</...localname>".
    let end_rel = rest.find("</").and_then(|_| {
        // Find the first occurrence of localname"> after a "</"
        rest.find(&close).map(|p| p)
    })?;
    Some(rest[..end_rel].trim().to_string())
}

impl WebDavClient {
    pub fn connect(conn: &Connection) -> Result<Self, String> {
        let https = conn.use_ftps || conn.port == 443;
        let scheme = if https { "https" } else { "http" };
        let base = format!("{}://{}:{}", scheme, conn.host, conn.port);

        let mut builder = Client::builder().timeout(Duration::from_secs(30));
        if conn.allow_invalid_certs {
            builder = builder.danger_accept_invalid_certs(true);
        }
        let client = builder
            .build()
            .map_err(|e| format!("WebDAV client init failed: {}", e))?;

        Ok(Self {
            client,
            base,
            user: conn.username.clone(),
            pass: conn.password.clone().unwrap_or_default(),
        })
    }

    fn url_for(&self, path: &str) -> String {
        let p = if path.starts_with('/') {
            path.to_string()
        } else {
            format!("/{}", path)
        };
        format!("{}{}", self.base, p)
    }

    fn req(&self, method: Method, url: &str) -> reqwest::blocking::RequestBuilder {
        self.client
            .request(method, url)
            .basic_auth(&self.user, Some(&self.pass))
    }

    pub fn test(&self) -> Result<String, String> {
        let items = self.list_dir("/")?;
        Ok(format!("Connected. {} items at root.", items.len()))
    }

    pub fn list_dir(&self, path: &str) -> Result<Vec<FileEntry>, String> {
        let url = self.url_for(path);
        let method = Method::from_bytes(b"PROPFIND").unwrap();
        let resp = self
            .req(method, &url)
            .header("Depth", "1")
            .header("Content-Type", "application/xml")
            .body(
                r#"<?xml version="1.0"?><d:propfind xmlns:d="DAV:"><d:allprop/></d:propfind>"#,
            )
            .send()
            .map_err(|e| format!("PROPFIND failed: {}", e))?;

        if !resp.status().is_success() {
            return Err(format!("PROPFIND {}: HTTP {}", path, resp.status()));
        }
        let text = resp.text().map_err(|e| format!("read body: {}", e))?;

        // The directory's own path (normalized, no trailing slash) so we skip it.
        let self_path = path.trim_end_matches('/').to_string();

        let mut files = Vec::new();
        // Split into <response> blocks (namespace-agnostic).
        for raw in text.split("response>").skip(1) {
            // `raw` starts right after "<ns:response>"; the block ends before "</ns:".
            let block = raw.split("</").next().unwrap_or(raw);
            let href = match inner_tag(raw, "href") {
                Some(h) => percent_decode(h.trim()),
                None => continue,
            };
            // href may be absolute URL or absolute path; reduce to path.
            let href_path = href
                .strip_prefix(&self.base)
                .unwrap_or(&href)
                .to_string();
            let href_path = if let Some(idx) = href_path.find("://") {
                // strip scheme://host
                match href_path[idx + 3..].find('/') {
                    Some(slash) => href_path[idx + 3 + slash..].to_string(),
                    None => "/".to_string(),
                }
            } else {
                href_path
            };
            let norm = href_path.trim_end_matches('/').to_string();
            if norm == self_path || norm.is_empty() {
                continue; // the collection itself
            }

            let is_directory = block.to_lowercase().contains("collection")
                || href_path.ends_with('/');
            let size = inner_tag(raw, "getcontentlength")
                .and_then(|s| s.trim().parse::<u64>().ok())
                .unwrap_or(0);
            let modified = inner_tag(raw, "getlastmodified").map(|s| s.trim().to_string());
            let name = norm.rsplit('/').next().unwrap_or(&norm).to_string();
            let extension = if is_directory {
                None
            } else {
                Path::new(&name)
                    .extension()
                    .map(|e| e.to_string_lossy().to_string())
            };

            files.push(FileEntry {
                path: norm.clone(),
                name,
                is_directory,
                is_symlink: false,
                size: if is_directory { 0 } else { size },
                modified,
                created: None,
                extension,
                permissions: None,
            });
        }

        files.sort_by(|a, b| {
            if a.is_directory != b.is_directory {
                return b.is_directory.cmp(&a.is_directory);
            }
            a.name.to_lowercase().cmp(&b.name.to_lowercase())
        });
        Ok(files)
    }

    pub fn download_file(&self, remote: &str, local: &str) -> Result<u64, String> {
        let url = self.url_for(remote);
        let resp = self
            .req(Method::GET, &url)
            .send()
            .map_err(|e| format!("GET failed: {}", e))?;
        if !resp.status().is_success() {
            return Err(format!("GET {}: HTTP {}", remote, resp.status()));
        }
        let bytes = resp.bytes().map_err(|e| format!("read body: {}", e))?;
        if let Some(parent) = Path::new(local).parent() {
            std::fs::create_dir_all(parent).map_err(|e| format!("mkdir: {}", e))?;
        }
        std::fs::write(local, &bytes).map_err(|e| format!("write: {}", e))?;
        Ok(bytes.len() as u64)
    }

    pub fn upload_file(&self, local: &str, remote: &str) -> Result<u64, String> {
        let data = std::fs::read(local).map_err(|e| format!("read local: {}", e))?;
        let size = data.len() as u64;
        let url = self.url_for(remote);
        let resp = self
            .req(Method::PUT, &url)
            .body(data)
            .send()
            .map_err(|e| format!("PUT failed: {}", e))?;
        if !resp.status().is_success() {
            return Err(format!("PUT {}: HTTP {}", remote, resp.status()));
        }
        Ok(size)
    }

    pub fn mkdir(&self, path: &str) -> Result<(), String> {
        let url = self.url_for(path);
        let method = Method::from_bytes(b"MKCOL").unwrap();
        let resp = self
            .req(method, &url)
            .send()
            .map_err(|e| format!("MKCOL failed: {}", e))?;
        // 405 = already exists; treat as ok.
        if resp.status().is_success() || resp.status().as_u16() == 405 {
            Ok(())
        } else {
            Err(format!("MKCOL {}: HTTP {}", path, resp.status()))
        }
    }

    pub fn remove(&self, path: &str) -> Result<(), String> {
        let url = self.url_for(path);
        let resp = self
            .req(Method::DELETE, &url)
            .send()
            .map_err(|e| format!("DELETE failed: {}", e))?;
        if resp.status().is_success() || resp.status().as_u16() == 404 {
            Ok(())
        } else {
            Err(format!("DELETE {}: HTTP {}", path, resp.status()))
        }
    }

    pub fn rename(&self, from: &str, to: &str) -> Result<(), String> {
        let url = self.url_for(from);
        let dest = self.url_for(to);
        let method = Method::from_bytes(b"MOVE").unwrap();
        let resp = self
            .req(method, &url)
            .header("Destination", dest)
            .header("Overwrite", "T")
            .send()
            .map_err(|e| format!("MOVE failed: {}", e))?;
        if resp.status().is_success() {
            Ok(())
        } else {
            Err(format!("MOVE {}: HTTP {}", from, resp.status()))
        }
    }

    pub fn size(&self, path: &str) -> Option<u64> {
        let url = self.url_for(path);
        let resp = self.req(Method::HEAD, &url).send().ok()?;
        resp.headers()
            .get(reqwest::header::CONTENT_LENGTH)?
            .to_str()
            .ok()?
            .parse()
            .ok()
    }
}
