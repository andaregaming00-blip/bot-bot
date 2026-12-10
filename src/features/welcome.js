const { ActionRowBuilder, ButtonBuilder, ButtonStyle, Events } = require('discord.js');
const { cfg, BRAND, asset, brandEmbed, channelLink } = require('../util');

function init(client) {
  client.on(Events.GuildMemberAdd, async member => {
    try {
      if (cfg.autoRole) await member.roles.add(cfg.autoRole).catch(console.error);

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

module.exports = { init };
