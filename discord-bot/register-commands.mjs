#!/usr/bin/env node
/**
 * Registra (PUT en bloque) /alta y los comandos de Muntrume Assistant en el servidor (guild) de Muntrume Motorsport.
 *
 *   node discord-bot/register-commands.mjs            # registra (necesita DISCORD_BOT_TOKEN, DISCORD_APPLICATION_ID, DISCORD_GUILD_ID)
 *   node discord-bot/register-commands.mjs --print    # imprime el JSON de los comandos, sin red ni secretos
 *
 * Si faltan variables no falla: lo indica y termina con código 0. Es idempotente (volver a ejecutarlo sustituye la lista de comandos del servidor).
 */
import { ALL_COMMANDS, registerSlashCommand, registerGlobalCommands } from "../scripts/discord-onboarding-bot.mjs";

if (process.argv.includes("--print")) {
  console.log(JSON.stringify(ALL_COMMANDS, null, 2));
} else if (process.argv.includes("--global")) {
  const r = await registerGlobalCommands(process.env);
  if (r.ok) console.log("[register] " + r.count + " comandos registrados globalmente (DM + servidor)");
  else if (r.missing) console.log("[register] nada registrado; faltan variables: " + r.missing.join(", "));
  else {
    console.log("[register] fallo al registrar comandos globales: HTTP " + r.status);
    process.exitCode = 1;
  }
} else {
  const r = await registerSlashCommand(process.env);
  if (r.ok) console.log("[register] " + ALL_COMMANDS.length + " comandos registrados en el servidor");
  else if (r.missing) console.log("[register] nada registrado; faltan variables: " + r.missing.join(", "));
  else {
    console.log("[register] fallo al registrar los comandos: HTTP " + r.status + " (revisa el token, el ID de la aplicación y que el bot esté en el servidor con el scope applications.commands)");
    process.exitCode = 1;
  }
}
