require('dotenv').config();
const {
  Client, GatewayIntentBits, EmbedBuilder, ActionRowBuilder, ButtonBuilder,
  ButtonStyle, PermissionFlagsBits, MessageFlags, ChannelType
} = require('discord.js');
const mongoose = require('mongoose');
const { Guild, Product, Purchase } = require('./models');
const { getGamepass, ownsGamepass, getUserByName } = require('./roblox');

const required = ['DISCORD_TOKEN', 'DISCORD_CLIENT_ID', 'MONGODB_URI'];
for (const key of required) if (!process.env[key]) throw new Error(`Missing environment variable: ${key}`);

const client = new Client({ intents: [GatewayIntentBits.Guilds, GatewayIntentBits.GuildMembers] });
const brand = process.env.BRAND_NAME || 'Crystal Hub';
const ephemeral = { flags: MessageFlags.Ephemeral };

function color(config) {
  const value = String(config?.accentColor || '#5865F2').replace('#', '');
  const parsed = Number.parseInt(value, 16);
  return Number.isFinite(parsed) ? parsed : 0x5865F2;
}
function isAdmin(interaction) {
  return interaction.memberPermissions?.has(PermissionFlagsBits.ManageGuild) ||
    interaction.memberPermissions?.has(PermissionFlagsBits.Administrator);
}
function safeText(value, fallback = '—') {
  return String(value || fallback).slice(0, 1024);
}
function productEmbed(product, config) {
  const embed = new EmbedBuilder().setTitle(product.name).setDescription(safeText(product.description, 'Digital product'))
    .setColor(color(config)).addFields(
      { name: 'Price', value: `**${product.priceRobux.toLocaleString()} Robux**`, inline: true },
      { name: 'Category', value: safeText(product.category, 'General'), inline: true },
      { name: 'Delivery', value: product.type.toUpperCase(), inline: true }
    );
  if (product.imageUrl) embed.setImage(product.imageUrl);
  if (product.stock >= 0) embed.addFields({ name: 'Stock', value: String(product.stock), inline: true });
  if (product.featured) embed.setFooter({ text: '★ Featured product' });
  return embed;
}
function productButtons(product) {
  const row = new ActionRowBuilder().addComponents(
    new ButtonBuilder().setLabel('Buy on Roblox').setStyle(ButtonStyle.Link)
      .setURL(`https://www.roblox.com/game-pass/${encodeURIComponent(product.gamepassId)}`)
  );
  if (product.linkUrl) row.addComponents(
    new ButtonBuilder().setLabel(product.linkLabel || 'More Info').setStyle(ButtonStyle.Link).setURL(product.linkUrl)
  );
  return row;
}
async function getConfig(guildId) { return Guild.findOne({ guildId }); }
async function logEvent(config, embed) {
  if (!config?.logChannelId) return;
  const channel = await client.channels.fetch(config.logChannelId).catch(() => null);
  if (channel?.isTextBased()) await channel.send({ embeds: [embed] }).catch(console.error);
}
async function deliver(user, product, config) {
  const embed = new EmbedBuilder().setTitle(`Your order: ${product.name}`)
    .setDescription(config?.welcomeMessage || 'Thanks for your purchase!')
    .setColor(color(config)).addFields({ name: 'Product', value: product.name });
  if (product.type === 'text') {
    if (!product.deliveryText) throw new Error('This product has no delivery text configured.');
    embed.addFields({ name: 'Your delivery', value: product.deliveryText.slice(0, 4000) });
    await user.send({ embeds: [embed] });
    return;
  }
  if (!product.attachmentUrl) throw new Error('The product file is missing. Ask the store staff to re-upload it.');
  await user.send({ embeds: [embed], files: [{ attachment: product.attachmentUrl, name: product.attachmentName || undefined }] });
}
async function findProduct(guildId, id, activeOnly = true) {
  const query = { _id: id, guildId };
  if (activeOnly) query.active = true;
  return Product.findOne(query);
}
async function requireVerified(interaction, config) {
  const member = await interaction.guild.members.fetch(interaction.user.id);
  if (!config?.verifiedRoleId || !member.roles.cache.has(config.verifiedRoleId)) {
    throw new Error('Verify your Roblox account through Dock first, then try again.');
  }
  return member;
}

client.once('ready', () => console.log(`${brand} online as ${client.user.tag}`));

client.on('interactionCreate', async interaction => {
  if (!interaction.isChatInputCommand() || !interaction.guildId) return;
  try {
    const { commandName } = interaction;
    const config = await getConfig(interaction.guildId);

    if (commandName === 'setup') {
      if (!isAdmin(interaction)) throw new Error('Only server administrators can configure the store.');
      const store = interaction.options.getChannel('store_channel');
      const role = interaction.options.getRole('verified_role');
      const logs = interaction.options.getChannel('log_channel');
      if (store.type !== ChannelType.GuildForum) throw new Error('The store channel must be a Discord forum channel.');
      await Guild.findOneAndUpdate({ guildId: interaction.guildId }, {
        guildId: interaction.guildId, ownerId: interaction.guild.ownerId,
        storeChannelId: store.id, logChannelId: logs?.id || '', verifiedRoleId: role.id
      }, { upsert: true, new: true, setDefaultsOnInsert: true });
      return interaction.reply({ content: 'Crystal Hub is configured. Confirm Dock assigns the selected role only after Roblox verification.', ...ephemeral });
    }

    if (!config) return interaction.reply({ content: 'An administrator must run /setup first.', ...ephemeral });
    if (config.maintenanceMode && !isAdmin(interaction) && !['my-purchases'].includes(commandName)) {
      return interaction.reply({ content: 'The store is temporarily in maintenance mode. Please try again later.', ...ephemeral });
    }

    if (commandName === 'product-create') {
      if (!isAdmin(interaction)) throw new Error('You need Manage Server permission.');
      const type = interaction.options.getString('type');
      const gamepassId = interaction.options.getString('gamepass_id');
      const price = interaction.options.getInteger('price');
      const pass = await getGamepass(gamepassId);
      if (!pass.isForSale) throw new Error('That Gamepass is not currently for sale.');
      if (pass.price !== price) throw new Error(`The Gamepass currently costs ${pass.price} Robux. Enter that exact price.`);
      const file = interaction.options.getAttachment('file');
      const text = interaction.options.getString('text') || '';
      if (type === 'text' && !text) throw new Error('Text products require delivery text.');
      if (type !== 'text' && !file) throw new Error('ZIP and image products require an uploaded file.');
      if (type === 'zip' && !file.name.toLowerCase().endsWith('.zip')) throw new Error('ZIP products must use a .zip file.');
      if (type === 'image' && !file.contentType?.startsWith('image/')) throw new Error('Image products must use an image file.');
      const linkUrl = interaction.options.getString('link_url') || '';
      if (linkUrl) {
        let parsed;
        try { parsed = new URL(linkUrl); } catch { throw new Error('The extra link must be a valid URL.'); }
        if (parsed.protocol !== 'https:') throw new Error('The extra link must use HTTPS.');
      }
      const product = await Product.create({
        guildId: interaction.guildId, name: interaction.options.getString('name'),
        description: interaction.options.getString('description'), category: interaction.options.getString('category') || 'General',
        type, gamepassId, priceRobux: price, deliveryText: text,
        attachmentUrl: file?.url || '', attachmentName: file?.name || '',
        imageUrl: type === 'image' ? file?.url || '' : '', linkUrl,
        linkLabel: interaction.options.getString('link_label') || 'More Info',
        stock: interaction.options.getInteger('stock') ?? -1, createdBy: interaction.user.id
      });
      const forum = await client.channels.fetch(config.storeChannelId).catch(() => null);
      if (!forum || forum.type !== ChannelType.GuildForum) {
        throw new Error('Your configured store channel is not a forum. Run /setup again and select a forum channel.');
      }
      const thread = await forum.threads.create({
        name: product.name.slice(0, 100),
        message: { embeds: [productEmbed(product, config)], components: [productButtons(product)] }
      });
      const forumUrl = thread.url;
      await logEvent(config, new EmbedBuilder().setTitle('Product created').setDescription(`${product.name} (${product.id})`).setColor(color(config)));
      return interaction.reply({ content: `Created **${product.name}**\nProduct ID: \`${product.id}\`\nGamepass: ${gamepassId} · ${price} Robux${forumUrl ? `\nForum post: ${forumUrl}` : ''}`, ...ephemeral });
    }

    if (commandName === 'product-toggle') {
      if (!isAdmin(interaction)) throw new Error('You need Manage Server permission.');
      const product = await findProduct(interaction.guildId, interaction.options.getString('product_id'), false);
      if (!product) throw new Error('Product not found.');
      product.active = interaction.options.getBoolean('active');
      product.updatedBy = interaction.user.id;
      await product.save();
      return interaction.reply({ content: `${product.name} is now ${product.active ? 'available' : 'hidden'}.`, ...ephemeral });
    }

    if (commandName === 'product-delete') {
      if (!isAdmin(interaction)) throw new Error('You need Manage Server permission.');
      const product = await findProduct(interaction.guildId, interaction.options.getString('product_id'), false);
      if (!product) throw new Error('Product not found.');
      product.active = false;
      product.updatedBy = interaction.user.id;
      await product.save();
      return interaction.reply({ content: `**${product.name}** has been hidden. Historical orders have been retained.`, ...ephemeral });
    }

    if (commandName === 'products') {
      const filter = { guildId: interaction.guildId, active: true };
      const category = interaction.options.getString('category');
      if (category) filter.category = new RegExp('^' + category.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '$', 'i');
      const products = await Product.find(filter).sort({ featured: -1, createdAt: -1 }).limit(20);
      if (!products.length) return interaction.reply({ content: 'No products were found.', ...ephemeral });
      const embed = new EmbedBuilder().setTitle(config.storeTitle).setDescription(config.storeDescription).setColor(color(config));
      for (const product of products.slice(0, 10)) {
        embed.addFields({ name: `${product.featured ? '★ ' : ''}${product.name} · ${product.priceRobux} Robux`, value: `${safeText(product.description)}\nCategory: ${safeText(product.category)}\nID: \`${product.id}\`` });
      }
      const rows = products.slice(0, 5).map(product => productButtons(product));
      return interaction.reply({ embeds: [embed], components: rows, ...ephemeral });
    }

    if (commandName === 'storefront-publish') {
      if (!isAdmin(interaction)) throw new Error('You need Manage Server permission.');
      await interaction.deferReply(ephemeral);
      const forum = await client.channels.fetch(config.storeChannelId).catch(() => null);
      if (!forum || forum.type !== ChannelType.GuildForum) throw new Error('The configured storefront forum is unavailable. Run /setup again and select a forum channel.');
      const products = await Product.find({ guildId: interaction.guildId, active: true }).sort({ featured: -1, createdAt: -1 }).limit(20);
      if (!products.length) throw new Error('Create at least one active product first.');
      let published = 0;
      for (const product of products) {
        await forum.threads.create({
          name: product.name.slice(0, 100),
          message: { embeds: [productEmbed(product, config)], components: [productButtons(product)] }
        });
        published++;
      }
      return interaction.editReply({ content: `Published ${published} product posts in <#${forum.id}>.` });
    }

    if (commandName === 'purchase') {
      const product = await findProduct(interaction.guildId, interaction.options.getString('product_id'));
      if (!product) throw new Error('Product not found or no longer available.');
      await requireVerified(interaction, config);
      if (product.stock === 0) throw new Error('This product is currently out of stock.');
      const pass = await getGamepass(product.gamepassId);
      if (!pass.isForSale || pass.price !== product.priceRobux) throw new Error('The Gamepass price/listing has changed. Contact the store staff before purchasing.');
      const existing = await Purchase.findOne({
        guildId: interaction.guildId, discordUserId: interaction.user.id,
        productId: product.id, status: { $in: ['pending', 'verifying', 'completed'] }
      }).sort({ createdAt: -1 });
      if (existing?.status === 'completed') throw new Error('You already have a completed order for this product.');
      if (existing?.status === 'verifying') throw new Error('Your order is currently being verified. Please wait.');
      const order = existing || await Purchase.create({
        guildId: interaction.guildId, discordUserId: interaction.user.id,
        robloxUserId: 'unverified', productId: product.id,
        gamepassId: product.gamepassId, priceRobux: product.priceRobux, status: 'pending'
      });
      const embed = new EmbedBuilder().setTitle(`Purchase: ${product.name}`)
        .setDescription(`1. Purchase the Gamepass using the button below.\n2. Return here and run `/claim` with product ID \`${product.id}\` and your Roblox username.\n3. The bot checks ownership before sending your order.\n\n**Price: ${product.priceRobux} Robux**\nOrder ID: \`${order.id}\``)
        .setColor(color(config));
      return interaction.reply({ embeds: [embed], components: [productButtons(product)], ...ephemeral });
    }

    if (commandName === 'claim') {
      await requireVerified(interaction, config);
      const productId = interaction.options.getString('product_id');
      const username = interaction.options.getString('roblox_username');
      const product = await findProduct(interaction.guildId, productId);
      if (!product) throw new Error('Product not found or no longer available.');
      const pending = await Purchase.findOne({
        guildId: interaction.guildId, discordUserId: interaction.user.id,
        productId: product.id, status: 'pending',
        createdAt: { $gte: new Date(Date.now() - 48 * 60 * 60 * 1000) }
      }).sort({ createdAt: -1 });
      if (!pending) {
        const completed = await Purchase.findOne({ guildId: interaction.guildId, discordUserId: interaction.user.id, productId: product.id, status: 'completed' });
        if (completed) throw new Error('This product has already been delivered to you.');
        throw new Error('No recent pending order found. Run /purchase first, then buy the Gamepass.');
      }
      const locked = await Purchase.findOneAndUpdate({ _id: pending.id, status: 'pending' }, {
        $set: { status: 'verifying' }, $inc: { claimAttempts: 1 }
      }, { new: true });
      if (!locked) throw new Error('This order is already being processed. Please wait.');
      await interaction.deferReply(ephemeral);
      let stockReserved = false;
      try {
        const robloxUser = await getUserByName(username);
        const owns = await ownsGamepass(robloxUser.id, product.gamepassId);
        if (!owns) throw new Error('Roblox does not show ownership of this Gamepass yet. Wait a few minutes and retry.');
        locked.robloxUserId = String(robloxUser.id);
        locked.robloxUsername = robloxUser.name || username;
        await locked.save();
        if (product.stock >= 0) {
          const reserved = await Product.findOneAndUpdate(
            { _id: product.id, guildId: interaction.guildId, active: true, stock: { $gt: 0 } },
            { $inc: { stock: -1 } }, { new: true }
          );
          if (!reserved) throw new Error('This product has just sold out. Contact the store staff.');
          stockReserved = true;
        }
        await deliver(interaction.user, product, config);
        locked.status = 'completed';
        locked.deliveredAt = new Date();
        locked.failureReason = '';
        await locked.save();
        await Product.updateOne({ _id: product.id }, { $inc: { salesCount: 1 } });
        await interaction.editReply({ content: 'Ownership verified and delivery sent to your DMs. Thank you for your purchase!' }).catch(console.error);
        await logEvent(config, new EmbedBuilder().setTitle('Order completed').setColor(0x57F287).addFields(
          { name: 'Order', value: locked.id, inline: true },
          { name: 'Customer', value: `<@${interaction.user.id}>`, inline: true },
          { name: 'Product', value: product.name, inline: true },
          { name: 'Roblox account', value: `${locked.robloxUsername} (${locked.robloxUserId})`, inline: true },
          { name: 'Price', value: `${locked.priceRobux} Robux`, inline: true }
        ));
      } catch (error) {
        if (stockReserved) await Product.updateOne({ _id: product.id }, { $inc: { stock: 1 } }).catch(console.error);
        locked.status = 'pending';
        locked.failureReason = String(error.message || 'Verification or delivery failed').slice(0, 300);
        await locked.save().catch(console.error);
        throw error;
      }
      return;
    }

    if (commandName === 'my-purchases') {
      const rows = await Purchase.find({ guildId: interaction.guildId, discordUserId: interaction.user.id, status: 'completed' }).populate('productId').sort({ createdAt: -1 }).limit(20);
      if (!rows.length) return interaction.reply({ content: 'You have no completed purchases in this server.', ...ephemeral });
      const lines = rows.map(row => `• **${row.productId?.name || 'Deleted product'}** — ${row.priceRobux} Robux · \`${row.id}\``);
      return interaction.reply({ content: lines.join('\n').slice(0, 1900), ...ephemeral });
    }

    if (commandName === 'stats') {
      if (!isAdmin(interaction)) throw new Error('You need Manage Server permission.');
      const [totals] = await Purchase.aggregate([
        { $match: { guildId: interaction.guildId, status: 'completed' } },
        { $group: { _id: null, orders: { $sum: 1 }, revenue: { $sum: '$priceRobux' }, customers: { $addToSet: '$discordUserId' } } }
      ]);
      const top = await Purchase.aggregate([
        { $match: { guildId: interaction.guildId, status: 'completed' } },
        { $group: { _id: '$productId', sales: { $sum: 1 }, revenue: { $sum: '$priceRobux' } } },
        { $sort: { sales: -1 } }, { $limit: 5 },
        { $lookup: { from: 'products', localField: '_id', foreignField: '_id', as: 'product' } }
      ]);
      const embed = new EmbedBuilder().setTitle('Marketplace analytics').setColor(color(config)).addFields(
        { name: 'Completed orders', value: String(totals?.orders || 0), inline: true },
        { name: 'Robux revenue', value: String(totals?.revenue || 0), inline: true },
        { name: 'Unique customers', value: String(totals?.customers?.length || 0), inline: true },
        { name: 'Top products', value: top.length ? top.map((item, i) => `${i + 1}. ${item.product[0]?.name || 'Deleted product'} — ${item.sales} sales`).join('\n') : 'No sales yet' }
      );
      return interaction.reply({ embeds: [embed], ...ephemeral });
    }

    if (commandName === 'order-search') {
      if (!isAdmin(interaction)) throw new Error('You need Manage Server permission.');
      const user = interaction.options.getUser('customer');
      const orders = await Purchase.find({ guildId: interaction.guildId, discordUserId: user.id }).sort({ createdAt: -1 }).limit(10).populate('productId');
      if (!orders.length) return interaction.reply({ content: 'No orders found for that customer.', ...ephemeral });
      return interaction.reply({ content: orders.map(o => `\`${o.id}\` · ${o.productId?.name || 'Deleted product'} · ${o.status} · ${o.priceRobux} Robux`).join('\n').slice(0, 1900), ...ephemeral });
    }

    if (commandName === 'redeliver') {
      if (!isAdmin(interaction)) throw new Error('You need Manage Server permission.');
      const order = await Purchase.findOne({ _id: interaction.options.getString('order_id'), guildId: interaction.guildId, status: 'completed' }).populate('productId');
      if (!order?.productId) throw new Error('Completed order not found.');
      const user = await client.users.fetch(order.discordUserId);
      await deliver(user, order.productId, config);
      return interaction.reply({ content: `Re-delivered **${order.productId.name}** to <@${order.discordUserId}>.`, ...ephemeral });
    }
  } catch (error) {
    console.error(`[${interaction.commandName}]`, error);
    const message = error.message || 'Something went wrong. Please try again.';
    if (interaction.deferred || interaction.replied) return interaction.editReply({ content: message }).catch(() => {});
    return interaction.reply({ content: message, ...ephemeral }).catch(() => {});
  }
});

mongoose.connect(process.env.MONGODB_URI, { serverSelectionTimeoutMS: 15000 })
  .then(() => client.login(process.env.DISCORD_TOKEN))
  .catch(error => { console.error('Startup failed:', error); process.exit(1); });

process.on('unhandledRejection', error => console.error('Unhandled promise rejection:', error));
process.on('uncaughtException', error => { console.error('Uncaught exception:', error); process.exit(1); });
