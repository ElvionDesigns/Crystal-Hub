require('dotenv').config();
const { Client, GatewayIntentBits, EmbedBuilder, ActionRowBuilder, ButtonBuilder, ButtonStyle, PermissionFlagsBits } = require('discord.js');
const mongoose = require('mongoose');
const { Guild, Product, Purchase } = require('./models');
const { getGamepass, ownsGamepass, getUserByName } = require('./roblox');

const required = ['DISCORD_TOKEN', 'DISCORD_CLIENT_ID', 'MONGODB_URI'];
for (const key of required) if (!process.env[key]) throw new Error(`Missing environment variable: ${key}`);

const client = new Client({ intents: [GatewayIntentBits.Guilds, GatewayIntentBits.GuildMembers] });
const brand = process.env.BRAND_NAME || 'Crystal Hub';
const ephemeral = { ephemeral: true };

function errorMessage(error) {
  console.error(error);
  return { content: error.message || 'Something went wrong. Please try again.', ...ephemeral };
}

async function getConfig(guildId) {
  return Guild.findOne({ guildId });
}

async function deliver(interaction, product) {
  if (product.type === 'text') {
    await interaction.user.send({ embeds: [new EmbedBuilder().setTitle(product.name).setDescription(product.deliveryText).setColor(0x5865F2)] });
  } else {
    if (!product.attachmentUrl) throw new Error('The product file is missing. Contact the server staff.');
    await interaction.user.send({ content: `Your purchase: **${product.name}**`, files: [product.attachmentUrl] });
  }
}

client.once('ready', () => console.log(`${brand} online as ${client.user.tag}`));

client.on('interactionCreate', async interaction => {
  if (!interaction.isChatInputCommand() || !interaction.guildId) return;
  try {
    const { commandName } = interaction;

    if (commandName === 'setup') {
      const verifiedRole = interaction.options.getRole('verified_role');
      await Guild.findOneAndUpdate({ guildId: interaction.guildId }, {
        guildId: interaction.guildId, ownerId: interaction.guild.ownerId,
        storeChannelId: interaction.options.getChannel('store_channel').id,
        logChannelId: interaction.options.getChannel('log_channel')?.id || '',
        verifiedRoleId: verifiedRole.id
      }, { upsert: true, new: true });
      return interaction.reply({ content: 'Crystal Hub is configured. Make sure Dock assigns the selected role after successful Roblox verification.', ...ephemeral });
    }

    const config = await getConfig(interaction.guildId);
    if (!config && commandName !== 'setup') return interaction.reply({ content: 'An administrator must run /setup first.', ...ephemeral });

    if (commandName === 'product-create') {
      const type = interaction.options.getString('type');
      const gamepassId = interaction.options.getString('gamepass_id');
      const price = interaction.options.getInteger('price');
      const pass = await getGamepass(gamepassId);
      if (!pass.isForSale) throw new Error('That Gamepass is not currently for sale.');
      if (pass.price !== price) throw new Error(`The Gamepass currently costs ${pass.price} Robux. Enter that exact price.`);
      const file = interaction.options.getAttachment('file');
      const text = interaction.options.getString('text') || '';
      const linkUrl = interaction.options.getString('link_url') || '';
      const linkLabel = interaction.options.getString('link_label') || 'More Info';
      if (linkUrl) {
        let parsed;
        try { parsed = new URL(linkUrl); } catch { throw new Error('The extra link must be a valid URL.'); }
        if (parsed.protocol !== 'https:') throw new Error('The extra link must start with https://');
      }
      if (linkLabel.length > 80) throw new Error('The link button label must be 80 characters or fewer.');
      if (type === 'text' && !text) throw new Error('Text products require the text option.');
      if (type !== 'text' && !file) throw new Error('ZIP and picture products require a file attachment.');
      if (type === 'zip' && !file.name.toLowerCase().endsWith('.zip')) throw new Error('ZIP products must use a .zip file.');
      if (type === 'image' && !file.contentType?.startsWith('image/')) throw new Error('Picture products must be an image.');
      const forumChannel = interaction.options.getChannel('forum_channel');
      const product = await Product.create({
        guildId: interaction.guildId, name: interaction.options.getString('name'),
        description: interaction.options.getString('description'), type, gamepassId,
        priceRobux: price, deliveryText: text, attachmentUrl: file?.url || '', linkUrl, linkLabel, createdBy: interaction.user.id
      });
      let forumPostUrl = '';
      if (forumChannel) {
        const postEmbed = new EmbedBuilder()
          .setTitle(product.name)
          .setDescription(`${product.description || 'Digital product'}\n\n**Price:** ${price} Robux\n**Delivery:** After purchasing, run /claim with product ID \`${product.id}\` to receive your item.`)
          .setColor(config.accentColor);
        const postButtons = new ActionRowBuilder().addComponents(
          new ButtonBuilder().setLabel('Buy').setStyle(ButtonStyle.Link).setURL(`https://www.roblox.com/game-pass/${gamepassId}`)
        );
        if (product.linkUrl) postButtons.addComponents(
          new ButtonBuilder().setLabel(product.linkLabel || 'More Info').setStyle(ButtonStyle.Link).setURL(product.linkUrl)
        );
        const thread = await forumChannel.threads.create({
          name: product.name.slice(0, 100),
          message: { embeds: [postEmbed], components: [postButtons] }
        });
        forumPostUrl = thread.url;
      }
      return interaction.reply({ content: `Product created: **${product.name}**\nProduct ID: \`${product.id}\`\nGamepass: ${gamepassId} · ${price} Robux${forumPostUrl ? `\nPosted to forum: ${forumPostUrl}` : ''}`, ...ephemeral });
    }

    if (commandName === 'products') {
      const products = await Product.find({ guildId: interaction.guildId, active: true }).sort({ createdAt: -1 }).limit(20);
      if (!products.length) return interaction.reply({ content: 'There are no products listed yet.', ...ephemeral });
      const embed = new EmbedBuilder().setTitle(config.storeTitle).setDescription(config.storeDescription).setColor(config.accentColor)
        .addFields(products.map(p => ({ name: `${p.name} · ${p.priceRobux} Robux`, value: `${p.description}\nID: \`${p.id}\`\nType: ${p.type.toUpperCase()}` })));
      return interaction.reply({ embeds: [embed], ...ephemeral });
    }

    if (commandName === 'purchase') {
      const product = await Product.findOne({ _id: interaction.options.getString('product_id'), guildId: interaction.guildId, active: true });
      if (!product) throw new Error('Product not found.');
      const member = await interaction.guild.members.fetch(interaction.user.id);
      if (!config.verifiedRoleId || !member.roles.cache.has(config.verifiedRoleId)) {
        throw new Error('Verify your Roblox account through Dock first, then try again.');
      }
      const pass = await getGamepass(product.gamepassId);
      const link = `https://www.roblox.com/game-pass/${product.gamepassId}`;
      const embed = new EmbedBuilder().setTitle(`Purchase ${product.name}`).setDescription(`Price: **${pass.price} Robux**\nAfter purchasing, use /claim with this product ID and your Roblox username.`).setColor(config.accentColor);
      const buttons = new ActionRowBuilder().addComponents(
        new ButtonBuilder().setLabel('Buy').setStyle(ButtonStyle.Link).setURL(link)
      );
      if (product.linkUrl) buttons.addComponents(
        new ButtonBuilder().setLabel(product.linkLabel || 'More Info').setStyle(ButtonStyle.Link).setURL(product.linkUrl)
      );
      await Purchase.create({ guildId: interaction.guildId, discordUserId: interaction.user.id, robloxUserId: 'pending', productId: product.id, gamepassId: product.gamepassId, priceRobux: pass.price, status: 'pending' });
      return interaction.reply({ embeds: [embed], components: [buttons], ...ephemeral });
    }

    if (commandName === 'claim') {
      const productId = interaction.options.getString('product_id');
      const username = interaction.options.getString('roblox_username');
      const member = await interaction.guild.members.fetch(interaction.user.id);
      if (!config.verifiedRoleId || !member.roles.cache.has(config.verifiedRoleId)) throw new Error('Verify through Dock before claiming.');
      const product = await Product.findOne({ _id: productId, guildId: interaction.guildId, active: true });
      if (!product) throw new Error('Product not found.');
      await interaction.deferReply(ephemeral);
      const robloxUser = await getUserByName(username);
      const owns = await ownsGamepass(robloxUser.id, product.gamepassId);
      if (!owns) throw new Error('Roblox does not show ownership of this Gamepass yet. Wait a moment after purchasing and try again.');
      const duplicate = await Purchase.findOne({ guildId: interaction.guildId, discordUserId: interaction.user.id, productId: product.id, status: 'completed' });
      if (duplicate) throw new Error('This product has already been delivered to your account.');
      await deliver(interaction, product);
      await Purchase.create({ guildId: interaction.guildId, discordUserId: interaction.user.id, robloxUserId: String(robloxUser.id), productId: product.id, gamepassId: product.gamepassId, priceRobux: product.priceRobux, status: 'completed', deliveredAt: new Date() });
      await interaction.editReply({ content: 'Ownership verified. Your product has been sent to your Discord DMs.' });
      if (config.logChannelId) {
        const channel = await client.channels.fetch(config.logChannelId).catch(() => null);
        if (channel?.isTextBased()) await channel.send({ embeds: [new EmbedBuilder().setTitle('Purchase delivered').addFields(
          { name: 'Customer', value: `<@${interaction.user.id}>`, inline: true },
          { name: 'Product', value: product.name, inline: true },
          { name: 'Roblox user', value: `${robloxUser.name} (${robloxUser.id})`, inline: true }
        ).setColor(0x57F287)] });
      }
      return;
    }

    if (commandName === 'my-purchases') {
      const rows = await Purchase.find({ guildId: interaction.guildId, discordUserId: interaction.user.id, status: 'completed' }).populate('productId').sort({ createdAt: -1 }).limit(20);
      if (!rows.length) return interaction.reply({ content: 'You have no completed purchases in this server.', ...ephemeral });
      const lines = rows.filter(r => r.productId).map(r => `• **${r.productId.name}** — ${r.priceRobux} Robux`);
      return interaction.reply({ content: lines.join('\n') || 'No purchases found.', ...ephemeral });
    }
  } catch (error) {
    if (interaction.deferred || interaction.replied) return interaction.editReply({ content: error.message || 'Something went wrong.' }).catch(() => {});
    return interaction.reply(errorMessage(error));
  }
});

mongoose.connect(process.env.MONGODB_URI)
  .then(() => client.login(process.env.DISCORD_TOKEN))
  .catch(error => { console.error('Startup failed:', error); process.exit(1); });