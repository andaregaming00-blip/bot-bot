const { db } = require('../db');
const { EPHEMERAL, brandEmbed, requireStaff, money, stars } = require('../util');
const { parseTicketTopic } = require('../util');
const { isActive } = require('./orders');

async function stats(interaction) {
  if (!(await requireStaff(interaction))) return;
  const orders = Object.values(db.orders);
  const delivered = orders.filter(o => o.status === 'delivered');
  const monthStart = new Date(); monthStart.setDate(1); monthStart.setHours(0, 0, 0, 0);

  const sum = list => list.reduce((s, x) => s + x, 0);
  const total = sum(delivered.map(o => o.price)) + sum(db.sales.map(s => s.amount));
  const month = sum(delivered.filter(o => (o.deliveredAt ?? 0) >= monthStart).map(o => o.price)) +
    sum(db.sales.filter(s => s.at >= monthStart).map(s => s.amount));

  const avg = db.reviews.length ? sum(db.reviews.map(r => r.rating)) / db.reviews.length : null;
  const openTickets = interaction.guild.channels.cache.filter(c => parseTicketTopic(c.topic)).size;
  const runningGiveaways = Object.values(db.giveaways).filter(g => !g.ended).length;

  const embed = brandEmbed().setTitle('Business overview').addFields(
    { name: 'Revenue this month', value: money(month), inline: true },
    { name: 'Revenue all time', value: money(total), inline: true },
    { name: 'Rating', value: avg ? `${stars(Math.round(avg))} ${avg.toFixed(1)} (${db.reviews.length})` : 'No reviews yet', inline: true },
    { name: 'Custom orders', value: `${orders.length} total\n${orders.filter(isActive).length} active\n${delivered.length} delivered`, inline: true },
    { name: 'Shop', value: `${db.shop.length} plugins\n${db.sales.length} sales logged`, inline: true },
    { name: 'Right now', value: `${openTickets} open tickets\n${runningGiveaways} running giveaways`, inline: true },
  ).setFooter({ text: 'Revenue counts delivered orders and sales logged with /deliver, not your payment processor.' });
  await interaction.reply({ embeds: [embed], flags: EPHEMERAL });
}

module.exports = { chat: { stats } };
