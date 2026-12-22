require('dotenv').config();
const { REST, Routes } = require('discord.js');
const commands = require('./commands');

if (!process.env.DISCORD_TOKEN || !process.env.DISCORD_CLIENT_ID) {
  throw new Error('Set DISCORD_TOKEN and DISCORD_CLIENT_ID before deploying commands.');
}
const rest = new REST({ version: '10' }).setToken(process.env.DISCORD_TOKEN);
rest.put(Routes.applicationCommands(process.env.DISCORD_CLIENT_ID), { body: commands })
  .then(() => console.log(`Deployed ${commands.length} global commands.`))
  .catch(error => { console.error(error); process.exit(1); });