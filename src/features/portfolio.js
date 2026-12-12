const { ActionRowBuilder, ButtonBuilder, ButtonStyle } = require('discord.js');
const ctx = require('../ctx');
const { db, save } = require('../db');
const { EPHEMERAL, brandEmbed, requireAdmin, validUrl, trunc } = require('../util');

function page(i) {
  const list = db.portfolio;
  const idx = Math.min(Math.max(i, 0), list.length - 1);
  const e = list[idx];
  const embed = brandEmbed().setTitle(e.title).setDescription(e.description)
    .setFooter({ text: `Project ${idx + 1} of ${list.length}` });
  if (e.imageUrl) embed.setImage(e.imageUrl);

  const row = new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId(`pf:${idx - 1}`).setLabel('Previous').setStyle(ButtonStyle.Secondary).setDisabled(idx === 0),
    new ButtonBuilder().setCustomId(`pf:${idx + 1}`).setLabel('Next').setStyle(ButtonStyle.Secondary).setDisabled(idx === list.length - 1)
  );
  if (e.link) row.addComponents(new ButtonBuilder().setLabel('View more').setStyle(ButtonStyle.Link).setURL(e.link));
  return { embeds: [embed], components: [row] };
}

async function showPortfolio(interaction) {
  if (!db.portfolio.length) return interaction.reply({ content: 'Our portfolio is being updated. Check back soon.', flags: EPHEMERAL });
  await interaction.reply(page(0));
}

async function pageButton(interaction) {
  if (!db.portfolio.length) return interaction.update({ content: 'The portfolio is empty.', embeds: [], components: [] });
  await interaction.update(page(Number(interaction.customId.split(':')[1])));
}

async function portfolioAdd(interaction) {
  if (!(await requireAdmin(interaction))) return;
  const imageUrl = interaction.options.getString('image_url')?.trim();
  const link = interaction.options.getString('link')?.trim();
  if (imageUrl && !validUrl(imageUrl)) return interaction.reply({ content: 'Use a permanent https:// image link (for example from Imgur).', flags: EPHEMERAL });
  if (link && !validUrl(link)) return interaction.reply({ content: 'The link must start with https://', flags: EPHEMERAL });

  db.portfolio.push({
    id: Date.now().toString(36),
    title: interaction.options.getString('title').trim(),
    description: interaction.options.getString('description').replace(/\\n/g, '\n'),
    imageUrl: imageUrl || null,
    link: link || null,
    at: Date.now(),
  });
  save();
  ctx.hooks.siteChanged?.();
  await interaction.reply({ content: 'Added to the portfolio. Run /portfolio to see it.', flags: EPHEMERAL });
}

async function portfolioRemove(interaction) {
  if (!(await requireAdmin(interaction))) return;
  const id = interaction.options.getString('title');
  const i = db.portfolio.findIndex(e => e.id === id);
  if (i < 0) return interaction.reply({ content: 'No portfolio entry like that.', flags: EPHEMERAL });
  const [removed] = db.portfolio.splice(i, 1);
  save();
  ctx.hooks.siteChanged?.();
  await interaction.reply({ content: `Removed **${removed.title}**.`, flags: EPHEMERAL });
}

const titleAutocomplete = interaction => {
  const q = interaction.options.getFocused().toLowerCase();
  return interaction.respond(
    db.portfolio.filter(e => e.title.toLowerCase().includes(q)).slice(0, 25)
      .map(e => ({ name: trunc(e.title, 100), value: e.id }))
  );
};

module.exports = {
  chat: { portfolio: showPortfolio, 'portfolio-add': portfolioAdd, 'portfolio-remove': portfolioRemove },
  button: { pf: pageButton },
  autocomplete: { 'portfolio-remove': titleAutocomplete },
};
