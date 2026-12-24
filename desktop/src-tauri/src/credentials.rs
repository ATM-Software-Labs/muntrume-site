//! Windows: token in Credential Manager.
//! Linux: token file in the app config dir with mode 0600.
//! Demo mode keeps the token in memory only.

#[cfg(windows)]
const SERVICE: &str = "MMT Sync";
#[cfg(windows)]
const USER: &str = "desktop-token";

pub fn token_ok(token: &str) -> bool {
    (8..=4096).contains(&token.len())
        && !token.chars().any(|c| c.is_control() || c.is_whitespace())
}

#[cfg(windows)]
pub fn store_token(token: &str) -> Result<(), String> {
    if !token_ok(token) {
        return Err("El token recibido no es válido.".into());
    }
    let entry = keyring::Entry::new(SERVICE, USER).map_err(|err| err.to_string())?;
    entry.set_password(token).map_err(|err| err.to_string())
}

#[cfg(windows)]
pub fn load_token() -> Result<String, String> {
    let entry = keyring::Entry::new(SERVICE, USER).map_err(|err| err.to_string())?;
    let token = entry.get_password().map_err(|_| "Inicia sesión para sincronizar.".to_string())?;
    if !token_ok(&token) {
        return Err("La credencial guardada no es válida.".into());
    }
    Ok(token)
}

#[cfg(windows)]
pub fn clear_token() -> Result<(), String> {
    let entry = keyring::Entry::new(SERVICE, USER).map_err(|err| err.to_string())?;
    match entry.delete_credential() {
        Ok(()) => Ok(()),
        Err(err) => {
            let text = err.to_string().to_ascii_lowercase();
            if text.contains("no entry") || text.contains("not found") || text.contains("no credential") {
                Ok(())
            } else {
                Err(err.to_string())
            }
        }
    }
}

#[cfg(not(windows))]
fn token_path() -> std::path::PathBuf {
    crate::folders::app_data_dir().join("desktop-token")
}

#[cfg(not(windows))]
pub fn store_token(token: &str) -> Result<(), String> {
    if !token_ok(token) {
        return Err("El token recibido no es válido.".into());
    }
    let path = token_path();
    if let Some(parent) = path.parent() {
        std::fs::create_dir_all(parent).map_err(|err| err.to_string())?;
    }
    std::fs::write(&path, token).map_err(|err| err.to_string())?;
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        let _ = std::fs::set_permissions(&path, std::fs::Permissions::from_mode(0o600));
    }
    Ok(())
}

#[cfg(not(windows))]
pub fn load_token() -> Result<String, String> {
    let token = std::fs::read_to_string(token_path()).map_err(|_| "Inicia sesión para sincronizar.".to_string())?;
    let token = token.trim().to_string();
    if !token_ok(&token) {
        return Err("La credencial guardada no es válida.".into());
    }
    Ok(token)
}

#[cfg(not(windows))]
pub fn clear_token() -> Result<(), String> {
    match std::fs::remove_file(token_path()) {
        Ok(()) => Ok(()),
        Err(err) if err.kind() == std::io::ErrorKind::NotFound => Ok(()),
        Err(err) => Err(err.to_string()),
    }
}
