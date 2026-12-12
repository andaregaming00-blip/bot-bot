const { ActionRowBuilder, StringSelectMenuBuilder } = require('discord.js');
const content = require('../content');
const { EPHEMERAL, brandEmbed, money, trunc } = require('../util');

function faqPayload(selected) {
  const embed = brandEmbed().setTitle('Frequently asked questions');
  if (selected != null && content.faq[selected]) {
    embed.setDescription(`**${content.faq[selected].q}**\n\n${content.faq[selected].a}`);
  } else {
    embed.setDescription('Pick a question below.');
  }
  const menu = new StringSelectMenuBuilder().setCustomId('faq_select').setPlaceholder('Choose a question')
    .addOptions(content.faq.slice(0, 25).map((f, i) => ({ label: trunc(f.q, 100), value: String(i) })));
  return { embeds: [embed], components: [new ActionRowBuilder().addComponents(menu)] };
}

const faq = interaction => interaction.reply({ ...faqPayload(), flags: EPHEMERAL });
const faqSelect = interaction => interaction.update(faqPayload(Number(interaction.values[0])));

function pricing(interaction) {
  const lines = content.pricing.map(p =>
    `**${p.name}** - ${p.from ? `from ${money(p.from)}` : 'custom quote'}\n${p.note}`);
  return interaction.reply({
    embeds: [brandEmbed().setTitle('Pricing').setDescription(`${content.pricingIntro}\n\n${lines.join('\n\n')}`)],
  });
}

function help(interaction) {
  const embed = brandEmbed().setTitle('Pulse Studio bot commands').addFields(
    { name: 'Everyone', value:
      '/shop - browse ready-made plugins\n/orders - see your orders and their status\n/portfolio - our past work\n' +
      '/reviews - what customers say\n/pricing - what things cost\n/faq - common questions' },
    { name: 'Staff', value:
      '/quote - send a price quote in a ticket\n/sneakpeek - share a progress preview (shown on the website too)\n/order-status - update an order\n/deliver - send a file or plugin to a customer\n' +
      '/ticket-add, /ticket-remove - manage who sees a ticket\n/stats - business overview' },
    { name: 'Admins', value:
      '/ticket-panel, /shop-post - post the order and shop panels\n/shop-add, /shop-remove, /shop-sale, /shop-update - manage the shop\n' +
      '/portfolio-add, /portfolio-remove - manage the portfolio\n/giveaway-start, /giveaway-end, /giveaway-reroll\n' +
      '/announce - post an announcement\n/autorole - give new members a role automatically\n/backup, /restore - save and restore bot data\n/website-sync - check the website connection' },
  );
  return interaction.reply({ embeds: [embed], flags: EPHEMERAL });
}

module.exports = {
  chat: { faq, pricing, help },
  select: { faq_select: faqSelect },
};
