const ctx = require('../ctx');
const { db, save } = require('../db');
const { EPHEMERAL, BRAND, asset, brandEmbed, requireAdmin } = require('../util');

async function announce(interaction) {
  if (!(await requireAdmin(interaction))) return;
  const title = interaction.options.getString('title');
  const message = interaction.options.getString('message').replace(/\\n/g, '\n');
  const target = interaction.options.getChannel('channel') ?? interaction.channel;
  const role = interaction.options.getRole('ping');
  const image = interaction.options.getAttachment('image');

  const embed = brandEmbed().setTitle(title).setDescription(message).setFooter({ text: BRAND }).setTimestamp();
  const payload = { embeds: [embed], files: [] };
  if (image) {
    embed.setImage(image.url);
  } else {
    embed.setImage('attachment://banner_announce.png');
    payload.files.push(asset('banner_announce.png'));
  }
  if (role) {
    payload.content = `<@&${role.id}>`;
    payload.allowedMentions = { roles: [role.id] };
  }

  await target.send(payload);
  (db.announcements ??= []).unshift({ title, message, at: Date.now() });
  db.announcements.length = Math.min(db.announcements.length, 10);
  save();
  ctx.hooks.siteChanged?.();
  await interaction.reply({ content: `Announcement posted in ${target}.`, flags: EPHEMERAL });
}

module.exports = { chat: { announce } };
