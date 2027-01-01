//! Optional Windows shortcuts. Only named Ori launchers participate; the normal
//! KuroCat entry point uses the upstream single-instance and startup code.
use super::*;

const ORI_PRESETS: [(&str, &str); 3] = [
    ("ori-devon-rex-2d", "2d"),
    ("ori-devon-rex-3d", "3d"),
    ("ori-new-year-2d", "2d"),
];

pub(super) fn ori_launcher() -> Option<(&'static str, &'static str)> {
    let exe = std::env::current_exe().ok()?;
    match exe.file_name()?.to_str()?.to_ascii_lowercase().as_str() {
        "ori2d.exe" | "oli2d.exe" => Some(ORI_PRESETS[0]),
        "ori3d.exe" | "oli3d.exe" => Some(ORI_PRESETS[1]),
        "orinewyear.exe" => Some(ORI_PRESETS[2]),
        _ => None,
    }
}

fn ori_available(w: &wardrobe::WardrobeState, id: &str, mode: &str) -> bool {
    w.imported_skins.iter().any(|skin| {
        skin.id == id
            && if mode == "2d" {
                skin.has_sprite_2d
            } else {
                skin.has_glb_3d
            }
    }) && wardrobe::skin_assets_path(id).is_file()
        && cat_exists(id)
}

pub(super) fn signal_preset() -> bool {
    let wake_name = win_single_instance_wake_event_name();
    if let Some((id, _)) = ori_launcher() {
        // The mutex exists before the first process has finished creating its window.
        let switch_name = format!("{wake_name}.{id}");
        for _ in 0..30 {
            if win_signal_named_event(&switch_name) {
                return true;
            }
            std::thread::sleep(Duration::from_millis(100));
        }
    }
    false
}

pub(super) fn start_preset_listener(app: AppHandle) {
    use windows_sys::Win32::Foundation::CloseHandle;
    use windows_sys::Win32::System::Threading::WaitForMultipleObjects;

    const INFINITE: u32 = 0xFFFF_FFFF;

    std::thread::spawn(move || {
        let wake_name = win_single_instance_wake_event_name();
        let ev = win_create_session_event(&wake_name, false);
        if ev.is_null() {
            return;
        }
        // Only the running GUI changes its own wardrobe and settings. Both aliases
        // retain the ordinary KuroCat profile, mutex and user-selected accessories.
        let mut events = vec![ev];
        let mut choices = vec![None];
        if ori_launcher().is_some() {
            for (id, mode) in ORI_PRESETS {
                let switch = win_create_session_event(&format!("{wake_name}.{id}"), false);
                if !switch.is_null() {
                    events.push(switch);
                    choices.push(Some((id, mode)));
                }
            }
        }
        loop {
            let index = unsafe {
                WaitForMultipleObjects(events.len() as u32, events.as_ptr(), 0, INFINITE)
            };
            let Some(&choice) = choices.get(index as usize) else {
                break;
            };
            let handle = app.clone();
            let _ = app.run_on_main_thread(move || {
                if let Some((id, mode)) = choice {
                    let state = handle.state::<AppState>();
                    let id = ori::existing_id(&state.wardrobe.lock().unwrap(), id);
                    let changed = {
                        let s = state.settings.lock().unwrap();
                        s.cat_breed != id || s.render_mode != mode
                    };
                    let available =
                        changed && ori_available(&state.wardrobe.lock().unwrap(), id, mode);
                    if available {
                        apply_breed_and_save(&handle, id);
                    }
                } else {
                    wake_and_recover_pet_window(&handle);
                }
            });
        }
        for event in events {
            unsafe {
                let _ = CloseHandle(event);
            }
        }
    });
}

pub(super) fn prepare_profile(
    initial_settings: &mut config::AppSettings,
    initial_wardrobe: &mut wardrobe::WardrobeState,
    is_first_run: bool,
    select: bool,
    dropin_updated_settings: bool,
) -> bool {
    if let Some((id, mode)) = ori_launcher() {
        if is_first_run {
            // A portable Ori launcher must not take ownership of Windows startup.
            initial_settings.autostart = false;
        }
        let id = ori::existing_id(initial_wardrobe, id);
        let mut changed = is_first_run || dropin_updated_settings;
        if select
            && (initial_settings.cat_breed != id
                || initial_settings.render_mode != mode
                || initial_wardrobe.active_asset_skin_id.as_deref() != Some(id))
            && ori_available(initial_wardrobe, id, mode)
        {
            let mut next = (*initial_wardrobe).clone();
            if wardrobe::apply_skin_loadout(&mut next, id, mode).as_deref() == Some(mode)
                && wardrobe::save_wardrobe_state(&next).is_ok()
            {
                *initial_wardrobe = next;
                initial_settings.cat_breed = id.to_string();
                initial_settings.render_mode = mode.to_string();
                changed = true;
            }
        }
        changed
    } else {
        dropin_updated_settings
    }
}
