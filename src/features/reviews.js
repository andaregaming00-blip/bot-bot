const { ActionRowBuilder, ButtonBuilder, ButtonStyle, ModalBuilder, TextInputBuilder, TextInputStyle } = require('discord.js');
const ctx = require('../ctx');
const { db, save } = require('../db');
const { cfg, EPHEMERAL, brandEmbed, stars, trunc } = require('../util');

// key format: "o<orderId>" for custom orders, "p<productId>" for shop plugins
function reviewRow(key) {
  return new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId(`review_start:${key}`).setLabel('Leave a review').setStyle(ButtonStyle.Success)
  );
}

function subjectFor(key) {
  const id = key.slice(1);
  if (key[0] === 'o') {
    const order = db.orders[id];
    return order ? { subject: order.title, order } : null;
  }
  if (key[0] === 'p') {
    const product = db.shop.find(p => p.id === id);
    return product ? { subject: product.name, product } : null;
  }
  return null;
}

function alreadyReviewed(key, userId) {
  return db.reviews.some(r => r.key === key && r.userId === userId);
}

function ratingFor(key) {
  const list = db.reviews.filter(r => r.key === key);
  if (!list.length) return null;
  const avg = list.reduce((s, r) => s + r.rating, 0) / list.length;
  return { avg, count: list.length };
}

async function reviewStart(interaction) {
  const key = interaction.customId.split(':')[1];
  const info = subjectFor(key);
  if (!info) return interaction.reply({ content: 'I cannot find that purchase any more.', flags: EPHEMERAL });
  if (info.order && info.order.userId !== interaction.user.id) {
    return interaction.reply({ content: 'Only the customer can review this order.', flags: EPHEMERAL });
  }
  if (alreadyReviewed(key, interaction.user.id) || info.order?.reviewed) {
    return interaction.reply({ content: 'You already reviewed this. Thank you!', flags: EPHEMERAL });
  }

  const modal = new ModalBuilder()
    .setCustomId(`review_modal:${key}`)
    .setTitle(trunc(`Review: ${info.subject}`, 45))
    .addComponents(
      new ActionRowBuilder().addComponents(
        new TextInputBuilder().setCustomId('rating').setLabel('Rating from 1 to 5').setStyle(TextInputStyle.Short)
          .setMinLength(1).setMaxLength(1).setRequired(true).setPlaceholder('5')
      ),
      new ActionRowBuilder().addComponents(
        new TextInputBuilder().setCustomId('comment').setLabel('How was it?').setStyle(TextInputStyle.Paragraph)
          .setMinLength(5).setMaxLength(800).setRequired(true)
      )
    );
  await interaction.showModal(modal);
}

async function reviewSubmit(interaction) {
  const key = interaction.customId.split(':')[1];
  const info = subjectFor(key);
  if (!info) return interaction.reply({ content: 'I cannot find that purchase any more.', flags: EPHEMERAL });

  const rating = Number(interaction.fields.getTextInputValue('rating').trim());
  if (!Number.isInteger(rating) || rating < 1 || rating > 5) {
    return interaction.reply({ content: 'The rating must be a whole number from 1 to 5. Press the button to try again.', flags: EPHEMERAL });
  }
  if (alreadyReviewed(key, interaction.user.id) || info.order?.reviewed) {
    return interaction.reply({ content: 'You already reviewed this. Thank you!', flags: EPHEMERAL });
  }

  const comment = interaction.fields.getTextInputValue('comment').trim();
  db.reviews.push({
    id: Date.now().toString(36), key, userId: interaction.user.id, userTag: interaction.user.username,
    subject: info.subject, rating, comment, at: Date.now(),
  });
  if (info.order) info.order.reviewed = true;
  save();
  ctx.hooks.reviewsChanged?.();

  const channel = cfg.reviewsChannel && await ctx.client.channels.fetch(cfg.reviewsChannel).catch(() => null);
  if (channel) {
    await channel.send({
      embeds: [brandEmbed()
        .setTitle(`${stars(rating)}  ${info.subject}`)
        .setDescription(comment)
        .setAuthor({ name: interaction.user.username, iconURL: interaction.user.displayAvatarURL() })
        .setTimestamp()],
    }).catch(console.error);
  }
  await interaction.reply({ content: 'Thank you for your review!', flags: EPHEMERAL });
}

async function reviewsCommand(interaction) {
  if (!db.reviews.length) {
    return interaction.reply({ content: 'No reviews yet.', flags: EPHEMERAL });
  }
  const avg = db.reviews.reduce((s, r) => s + r.rating, 0) / db.reviews.length;
  const recent = [...db.reviews].sort((a, b) => b.at - a.at).slice(0, 5);
  const embed = brandEmbed()
    .setTitle('Customer reviews')
    .setDescription(`**${avg.toFixed(1)} / 5** from ${db.reviews.length} review${db.reviews.length === 1 ? '' : 's'}`)
    .addFields(recent.map(r => ({
      name: `${stars(r.rating)}  ${trunc(r.subject, 60)}`,
      value: `${trunc(r.comment, 300)}\n- ${r.userTag}`,
    })));
  await interaction.reply({ embeds: [embed] });
}

module.exports = {
  reviewRow, ratingFor,
  chat: { reviews: reviewsCommand },
  button: { review_start: reviewStart },
  modal: { review_modal: reviewSubmit },
};
