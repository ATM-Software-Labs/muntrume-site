#!/usr/bin/env node
/**
 * Registra el comando slash /alta en el servidor (guild) de Muntrume Motorsport.
 *
 *   node discord-bot/register-commands.mjs            # registra (necesita DISCORD_BOT_TOKEN, DISCORD_APPLICATION_ID, DISCORD_GUILD_ID)
 *   node discord-bot/register-commands.mjs --print    # imprime el JSON del comando, sin red ni secretos
 *
 * Si faltan variables no falla: lo indica y termina con código 0. Es idempotente (volver a ejecutarlo actualiza el comando).
 */
import { ALTA_SLASH_COMMAND, registerSlashCommand } from "../scripts/discord-onboarding-bot.mjs";

if (process.argv.includes("--print")) {
  console.log(JSON.stringify(ALTA_SLASH_COMMAND, null, 2));
} else {
  const r = await registerSlashCommand(process.env);
  if (r.ok) console.log("[register] /alta registrado en el servidor");
  else if (r.missing) console.log("[register] nada registrado; faltan variables: " + r.missing.join(", "));
  else {
    console.log("[register] fallo al registrar /alta: HTTP " + r.status + " (revisa el token, el ID de la aplicación y que el bot esté en el servidor con el scope applications.commands)");
    process.exitCode = 1;
  }
}
