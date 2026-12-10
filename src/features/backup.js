const { AttachmentBuilder, Events } = require('discord.js');
const ctx = require('../ctx');
const { db, exportJson, replaceAll } = require('../db');
const { cfg, EPHEMERAL, requireAdmin } = require('../util');

const backupFile = () => new AttachmentBuilder(Buffer.from(exportJson(), 'utf8'), {
  name: `pulse-studio-backup-${new Date().toISOString().slice(0, 10)}.json`,
});

async function backupCommand(interaction) {
  if (!(await requireAdmin(interaction))) return;
  await interaction.reply({ content: 'Here is a full backup of the bot data.', files: [backupFile()], flags: EPHEMERAL });
}

async function restoreCommand(interaction) {
  if (!(await requireAdmin(interaction))) return;
  const file = interaction.options.getAttachment('file');
  if (file.size > 8 * 1024 * 1024) return interaction.reply({ content: 'That file is too big to be a backup.', flags: EPHEMERAL });

  await interaction.deferReply({ flags: EPHEMERAL });
  try {
    const res = await fetch(file.url);
    const data = JSON.parse(await res.text());
    if (typeof data !== 'object' || data === null || Array.isArray(data)) throw new Error('not an object');
    if (data.shop && !Array.isArray(data.shop)) throw new Error('bad shop');
    replaceAll(data);
    await interaction.editReply(
      `Restored: ${db.shop.length} plugins, ${Object.keys(db.orders).length} orders, ${db.portfolio.length} portfolio entries. ` +
      'Restart the bot if anything looks off.'
    );
  } catch (err) {
    console.error('Restore error:', err);
    await interaction.editReply('That does not look like a valid backup file. Nothing was changed.');
  }
}

// Post a backup to a private channel every 12 hours (and shortly after each start),
// so a free host wiping its disk does not wipe your business data.
function init(client) {
  client.once(Events.ClientReady, () => {
    const channelId = cfg.backupChannel || cfg.transcriptChannel;
    if (!channelId) return;
    const send = async () => {
      const channel = await ctx.client.channels.fetch(channelId).catch(() => null);
      if (channel) await channel.send({ content: 'Automatic backup', files: [backupFile()] }).catch(console.error);
    };
    setTimeout(send, 30_000);
    setInterval(send, 12 * 3600_000);
  });
}

module.exports = { init, chat: { backup: backupCommand, restore: restoreCommand } };
