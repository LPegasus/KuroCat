//! Ori publishes portable ZIP/DMG assets with a fourth, fork-only version field.
//! Do not route these releases through the upstream installer or its mirrors.
use super::{GhRelease, UpdateInfo};

pub(crate) const ENABLED: bool = cfg!(any(windows, target_os = "macos"));
pub(super) const VERSION: &str = concat!(env!("CARGO_PKG_VERSION"), ".3");
pub(crate) const RELEASES: &str = "https://github.com/LPegasus/KuroCat/releases/";
pub(crate) const LATEST: &str = "https://github.com/LPegasus/KuroCat/releases/latest";
const API: &str = "https://api.github.com/repos/LPegasus/KuroCat/releases/latest";

fn version(s: &str) -> Option<[u64; 4]> {
    let mut result = [0; 4];
    let mut parts = s.split('.');
    for item in &mut result {
        let part = parts.next()?;
        if !part.bytes().all(|c| c.is_ascii_digit()) {
            return None;
        }
        *item = part.parse().ok()?;
    }
    parts.next().is_none().then_some(result)
}

fn from_release(rel: &GhRelease, current: &str, kind: &str) -> Result<UpdateInfo, String> {
    let latest = rel
        .tag_name
        .strip_prefix("ori-")
        .ok_or("未找到 Ori 发行版")?;
    let has_update = version(latest).ok_or("Ori 发行版本号无效")?
        > version(current).ok_or("Ori 本地版本号无效")?;
    let page = format!("{RELEASES}tag/{}", rel.tag_name);
    let name = match kind {
        "windows-portable" | "windows-nsis" => "KuroCat-Ori-Windows-x64.zip",
        "macos-app" => "KuroCat-Ori-macOS-Universal.dmg",
        _ => "",
    };
    let url = format!("{RELEASES}download/{}/{name}", rel.tag_name);
    let asset = rel
        .assets
        .iter()
        .find(|a| !name.is_empty() && a.name == name && a.browser_download_url == url);
    let download_url = asset.map(|_| url);
    let notes = super::extract_release_notes(rel.body.as_deref().unwrap_or(""), &rel.highlights);
    Ok(UpdateInfo {
        current_version: current.to_string(),
        latest_version: latest.to_string(),
        has_update,
        release_url: page.clone(),
        changelog_url: page,
        asset_name: asset.map(|a| a.name.clone()),
        download_urls: download_url.iter().cloned().collect(),
        download_url,
        asset_sha256: asset.and_then(|a| super::extract_sha256(&a.digest)),
        asset_size: asset.and_then(|a| a.size),
        install_kind: kind.to_string(),
        notes_summary: super::build_notes_summary(&notes),
        release_notes: notes,
    })
}

pub(super) fn check(background: bool) -> Result<UpdateInfo, String> {
    #[cfg(windows)]
    let json = super::fetch_json_from_url(
        API,
        Some("Accept: application/vnd.github+json\r\nCache-Control: no-cache\r\n"),
        super::winhttp_client::Timeouts {
            resolve_ms: 5000,
            connect_ms: 5000,
            send_ms: 5000,
            receive_ms: if background { 12000 } else { 9000 },
        },
    )?;
    #[cfg(not(windows))]
    let json = super::fetch_json_from_url(
        API,
        "Accept: application/vnd.github+json",
        "5",
        if background { "12" } else { "9" },
        false,
        None,
        None,
    )?;
    let rel = serde_json::from_str(&json).map_err(|e| format!("无法解析 Ori 发行信息 {e}"))?;
    let info = from_release(&rel, VERSION, super::detect_install_kind())?;
    super::store_cached_update_info(&info);
    Ok(info)
}

// Only open the platform asset from a successful native check. The webview's
// copy may be stale and must never select a download host or an installer.
pub(super) fn open_download(app: &super::AppHandle, requested: &UpdateInfo) -> Result<(), String> {
    let checked = super::get_cached_update_info()
        .filter(|i| i.has_update && i.latest_version == requested.latest_version)
        .ok_or("版本信息已变化，请重新检查更新")?;
    super::open_url_in_browser(
        checked
            .download_url
            .as_deref()
            .unwrap_or(&checked.release_url),
    );
    super::emit_progress(
        app,
        "download_opened",
        "已在浏览器打开奥利版下载，请退出后手动替换程序",
        Some(checked),
    );
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn release(tag: &str) -> GhRelease {
        let mut release: GhRelease = serde_json::from_value(serde_json::json!({
            "tag_name": tag, "html_url": "https://example.invalid/",
            "body": "- Improve paw contact",
        }))
        .unwrap();
        for name in [
            "KuroCat-Ori-Windows-x64.zip",
            "KuroCat-Ori-macOS-Universal.dmg",
        ] {
            release.assets.push(super::super::GhAsset {
                name: name.into(),
                browser_download_url: format!("{RELEASES}download/{tag}/{name}"),
                mirror_urls: vec!["https://example.invalid/".into()],
                size: Some(123),
                digest: None,
            });
        }
        release
    }

    #[test]
    fn fork_revision_and_base_version_are_numeric() {
        for (tag, current, newer) in [
            ("ori-5.2.7.10", "5.2.7.9", true),
            ("ori-5.2.7.1", "5.2.7.2", false),
            ("ori-5.2.7.2", "5.2.7.2", false),
            ("ori-5.2.8.1", "5.2.7.99", true),
        ] {
            assert_eq!(
                from_release(&release(tag), current, "macos-app")
                    .unwrap()
                    .has_update,
                newer
            );
        }
        for tag in [
            "v9.0.0",
            "ori-5.2.7",
            "ori-5.2.7.3-rc",
            "ori-5.2.7.3.1",
            "ori-../../bad",
        ] {
            assert!(from_release(&release(tag), VERSION, "macos-app").is_err());
        }
    }

    #[test]
    fn platform_downloads_never_use_mirrors_or_untrusted_urls() {
        let mut r = release("ori-5.2.7.2");
        for (kind, index) in [
            ("windows-portable", 0),
            ("windows-nsis", 0),
            ("macos-app", 1),
        ] {
            let info = from_release(&r, "5.2.7.1", kind).unwrap();
            assert_eq!(
                info.download_urls,
                [r.assets[index].browser_download_url.clone()]
            );
            assert_eq!(info.release_url, format!("{RELEASES}tag/ori-5.2.7.2"));
            assert_eq!(info.release_url, info.changelog_url);
        }
        r.assets[0].browser_download_url = "https://example.invalid/other.zip".into();
        let info = from_release(&r, "5.2.7.1", "windows-portable").unwrap();
        assert!(info.has_update && info.download_url.is_none() && info.download_urls.is_empty());
    }

    #[test]
    #[ignore = "live GitHub API"]
    fn live_check() {
        for bg in [false, true] {
            let info = super::super::check_latest_update_inner(bg).unwrap();
            assert!(info.release_url.starts_with(RELEASES));
            assert_eq!(info.current_version, VERSION);
            assert_eq!(info.download_urls.len(), 1);
            println!(
                "{} -> {} update={} {:?}",
                VERSION, info.latest_version, info.has_update, info.download_url
            );
        }
    }
}
