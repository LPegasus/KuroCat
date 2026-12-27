//! Offline first-launch setup. No network, sidecar folder or webview required.
use crate::{cats, config, wardrobe};
use serde::de::DeserializeOwned;
use std::{fs, io::ErrorKind, path::Path};

struct Pack {
    id: &'static str,
    legacy: &'static str,
    code: &'static str,
    mode: &'static str,
    bytes: &'static [u8],
}

const PACKS: [Pack; 2] = [
    Pack {
        id: "ori-devon-rex-2d",
        legacy: "oli-devon-rex-2d",
        code: "KC2D-ORIREX",
        mode: "2d",
        bytes: include_bytes!("../../ori/skins/Ori-2D.kurocat.json"),
    },
    Pack {
        id: "ori-devon-rex-3d",
        legacy: "oli-devon-rex-3d",
        code: "KC3D-ORIREX",
        mode: "3d",
        bytes: include_bytes!("../../ori/skins/Ori-3D.kurocat.json"),
    },
];

#[cfg(windows)]
pub(super) fn existing_id(w: &wardrobe::WardrobeState, id: &'static str) -> &'static str {
    if let Some(pack) = PACKS.iter().find(|p| p.id == id) {
        let has = |key: &str| w.imported_skins.iter().any(|s| s.id == key);
        if !has(id) && has(pack.legacy) {
            return pack.legacy;
        }
    }
    id
}

// Upstream loaders default to an empty collection on malformed JSON. A failed
// read must never turn that fallback into a replacement for someone's wardrobe.
fn readable<T: DeserializeOwned>(path: &Path) -> bool {
    match fs::read(path) {
        Ok(bytes) => serde_json::from_slice::<T>(&bytes).is_ok(),
        Err(err) => err.kind() == ErrorKind::NotFound,
    }
}

pub(super) fn install_bundled_skins(
    wardrobe: &mut wardrobe::WardrobeState,
    settings: &mut config::AppSettings,
    first_run: bool,
) -> bool {
    let dir = config::app_data_dir();
    let marker = |p: &Pack| dir.join(format!(".ori-{}-installed", p.mode));
    if PACKS.iter().all(|p| marker(p).is_file()) {
        return false;
    }
    let wardrobe_path = wardrobe::wardrobe_path();
    let cats_path = cats::cats_path();
    let pristine = first_run && !wardrobe_path.exists() && !cats_path.exists();
    if !readable::<wardrobe::WardrobeState>(&wardrobe_path)
        || !readable::<Vec<cats::CatSkinConfig>>(&cats_path)
    {
        eprintln!("[Ori] Cannot read profile, leaving existing files alone");
        return false;
    }

    let mut selected = false;
    for pack in &PACKS {
        let done = marker(pack);
        if done.exists() {
            continue;
        }
        // Local imports take precedence, including the previous IDs and any
        // user-defined skin occupying a matching short code.
        let occupied = wardrobe.imported_skins.iter().any(|skin| {
            skin.id == pack.id || skin.id == pack.legacy || skin.short_code == pack.code
        }) || [pack.id, pack.legacy].iter().any(|id| {
            cats::cat_exists(id) || wardrobe::skin_assets_path(id).exists()
        });
        if !occupied {
            let Ok(payload) = serde_json::from_slice::<serde_json::Value>(pack.bytes) else {
                eprintln!("[Ori] Invalid embedded package {}", pack.id);
                continue;
            };
            let equip = pristine && pack.mode == "3d";
            let mut next = wardrobe.clone();
            match wardrobe::import_skin_with_selection(&mut next, payload, equip) {
                Ok(_) => {
                    *wardrobe = next;
                    if equip {
                        settings.cat_breed = pack.id.to_owned();
                        settings.render_mode = pack.mode.to_owned();
                        selected = true;
                    }
                }
                Err(error) => {
                    eprintln!("[Ori] Could not install {}: {error}", pack.id);
                    continue;
                }
            }
        }
        // Separate per-profile markers respect later deletion of either skin.
        if let Err(error) = config::write_file_safely(&done, b"1") {
            eprintln!("[Ori] Cannot mark {} as installed: {error}", pack.id);
        }
    }
    selected
}
