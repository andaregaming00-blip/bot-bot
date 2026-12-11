const { ActionRowBuilder, ButtonBuilder, ButtonStyle, Events, PermissionFlagsBits } = require('discord.js');
const { db, save } = require('../db');
const { cfg, BRAND, EPHEMERAL, asset, brandEmbed, channelLink, requireAdmin } = require('../util');

// The role set with /autorole wins over AUTO_ROLE_ID in the settings.
const currentRoleId = () => (db.autoRoleDisabled ? null : db.autoRoleId ?? cfg.autoRole ?? null);

function roleProblem(guild, role) {
  const me = guild.members.me;
  if (role.id === guild.id) return 'That is the @everyone role.';
  if (role.managed) return 'That role belongs to a bot or integration and cannot be given to members.';
  if (!me.permissions.has(PermissionFlagsBits.ManageRoles)) return 'I need the Manage Roles permission.';
  if (role.position >= me.roles.highest.position) {
    return 'My role must be above that role. Drag the bot role higher in Server Settings > Roles.';
  }
  return null;
}

const sleep = ms => new Promise(r => setTimeout(r, ms));

async function autorole(interaction) {
  if (!(await requireAdmin(interaction))) return;
  const { guild } = interaction;
  const sub = interaction.options.getSubcommand();

  if (sub === 'set') {
    const role = interaction.options.getRole('role');
    const problem = roleProblem(guild, role);
    if (problem) return interaction.reply({ content: problem, flags: EPHEMERAL });
    db.autoRoleId = role.id;
    db.autoRoleDisabled = false;
    save();
    return interaction.reply({
      content: `New members will now get <@&${role.id}>. Use /autorole apply to give it to everyone already here.`,
      flags: EPHEMERAL, allowedMentions: { parse: [] },
    });
  }

  if (sub === 'off') {
    db.autoRoleDisabled = true;
    save();
    return interaction.reply({ content: 'Auto role is off.', flags: EPHEMERAL });
  }

  const id = currentRoleId();
  const role = id && guild.roles.cache.get(id);

  if (sub === 'status') {
    if (!role) return interaction.reply({ content: 'No auto role is set. Use /autorole set.', flags: EPHEMERAL });
    const problem = roleProblem(guild, role);
    return interaction.reply({
      content: `Auto role: <@&${role.id}>.` + (problem ? `\nProblem: ${problem}` : '\nEverything looks fine.'),
      flags: EPHEMERAL, allowedMentions: { parse: [] },
    });
  }

  // apply
  if (!role) return interaction.reply({ content: 'No auto role is set. Use /autorole set first.', flags: EPHEMERAL });
  const problem = roleProblem(guild, role);
  if (problem) return interaction.reply({ content: problem, flags: EPHEMERAL });

  await interaction.deferReply({ flags: EPHEMERAL });
  const members = await guild.members.fetch();
  const missing = members.filter(m => !m.user.bot && !m.roles.cache.has(role.id));
  let done = 0;
  for (const m of missing.values()) {
    if (await m.roles.add(role, 'Auto role apply').then(() => true).catch(() => false)) done++;
    await sleep(350); // stay well inside Discord's rate limits
  }
  await interaction.editReply(`Gave <@&${role.id}> to ${done} of ${missing.size} members who were missing it.`);
}

function init(client) {
  client.on(Events.GuildMemberAdd, async member => {
    try {
      const roleId = currentRoleId();
      if (roleId && !member.user.bot) {
        await member.roles.add(roleId, 'Auto role').catch(err => console.error('Auto role failed:', err.message));
      }

      const channel = member.guild.channels.cache.get(cfg.welcomeChannel);
      if (!channel) return;

      const embed = brandEmbed()
        .setTitle(`Welcome to ${BRAND}, ${member.user.username}`)
        .setDescription(
          'We build custom Minecraft plugins, resource packs, server setups, boss arenas and dungeons.\n\n' +
          'Need something made for you? Open a ticket.\n' +
          'Want something ready now? Browse the shop with /shop.'
        )
        .setThumbnail(member.user.displayAvatarURL())
        .setImage('attachment://banner_welcome.png')
        .setFooter({ text: `Member #${member.guild.memberCount}` });

      const row = new ActionRowBuilder();
      if (cfg.ticketsChannel) {
        row.addComponents(new ButtonBuilder().setLabel('Order something custom').setStyle(ButtonStyle.Link)
          .setURL(channelLink(member.guild.id, cfg.ticketsChannel)));
      }
      if (cfg.shopChannel) {
        row.addComponents(new ButtonBuilder().setLabel('Browse the shop').setStyle(ButtonStyle.Link)
          .setURL(channelLink(member.guild.id, cfg.shopChannel)));
      }

      await channel.send({
        content: `<@${member.id}>`,
        embeds: [embed],
        files: [asset('banner_welcome.png')],
        components: row.components.length ? [row] : [],
        allowedMentions: { users: [member.id] },
      });
    } catch (err) {
      console.error('Welcome error:', err);
    }
  });
}

module.exports = { init, chat: { autorole } };
