require('dotenv').config();
const express = require('express');
const session = require('express-session');
const MongoStore = require('connect-mongo');
const mongoose = require('mongoose');
const path = require('path');

const required = ['MONGODB_URI', 'DISCORD_CLIENT_ID', 'DISCORD_CLIENT_SECRET', 'DISCORD_REDIRECT_URI', 'DASHBOARD_GUILD_ID', 'SESSION_SECRET'];
for (const key of required) if (!process.env[key]) throw new Error(`Missing environment variable: ${key}`);

const app = express();
const PORT = process.env.PORT || 3000;
const GUILD_ID = process.env.DASHBOARD_GUILD_ID;
const API = 'https://discord.com/api/v10';
const bit = (value, flag) => (BigInt(value || '0') & BigInt(flag)) === BigInt(flag);
const hasAccess = permissions => bit(permissions, '32') || bit(permissions, '8');

const guildSchema = new mongoose.Schema({}, { strict: false, collection: 'guilds' });
const productSchema = new mongoose.Schema({}, { strict: false, collection: 'products' });
const purchaseSchema = new mongoose.Schema({}, { strict: false, collection: 'purchases' });
const Guild = mongoose.model('DashboardGuild', guildSchema);
const Product = mongoose.model('DashboardProduct', productSchema);
const Purchase = mongoose.model('DashboardPurchase', purchaseSchema);

app.set('trust proxy', 1);
app.use(express.json({ limit: '1mb' }));
app.use(session({
  name: 'crystal.sid',
  secret: process.env.SESSION_SECRET,
  resave: false,
  saveUninitialized: false,
  store: MongoStore.create({ mongoUrl: process.env.MONGODB_URI, collectionName: 'dashboard_sessions' }),
  cookie: { httpOnly: true, secure: process.env.NODE_ENV === 'production', sameSite: 'lax', maxAge: 7 * 24 * 60 * 60 * 1000 }
}));

async function discord(pathname, options = {}) {
  const response = await fetch(API + pathname, options);
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.message || 'Discord API request failed');
  return data;
}
function auth(req, res, next) {
  if (!req.session.user) return res.status(401).json({ error: 'Please sign in with Discord.' });
  next();
}
function admin(req, res, next) {
  if (!req.session.user || !hasAccess(req.session.permissions)) return res.status(403).json({ error: 'Manage Server permission is required.' });
  next();
}
function cleanProduct(p) {
  return { id: String(p._id), name: p.name, description: p.description || '', category: p.category || 'General',
    type: p.type, priceRobux: p.priceRobux || 0, active: !!p.active, featured: !!p.featured,
    stock: p.stock ?? -1, salesCount: p.salesCount || 0, gamepassId: p.gamepassId || '',
    createdAt: p.createdAt, updatedAt: p.updatedAt };
}

app.get('/auth/login', (req, res) => {
  const state = require('crypto').randomBytes(24).toString('hex');
  req.session.oauthState = state;
  const url = new URL('https://discord.com/oauth2/authorize');
  url.searchParams.set('client_id', process.env.DISCORD_CLIENT_ID);
  url.searchParams.set('redirect_uri', process.env.DISCORD_REDIRECT_URI);
  url.searchParams.set('response_type', 'code');
  url.searchParams.set('scope', 'identify guilds');
  url.searchParams.set('state', state);
  res.redirect(url.toString());
});
app.get('/auth/callback', async (req, res) => {
  try {
    if (!req.query.code || !req.query.state || req.query.state !== req.session.oauthState) return res.status(400).send('Invalid OAuth state. Please try signing in again.');
    delete req.session.oauthState;
    const body = new URLSearchParams({ client_id: process.env.DISCORD_CLIENT_ID, client_secret: process.env.DISCORD_CLIENT_SECRET,
      grant_type: 'authorization_code', code: req.query.code, redirect_uri: process.env.DISCORD_REDIRECT_URI });
    const token = await discord('/oauth2/token', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body });
    const headers = { Authorization: `Bearer ${token.access_token}` };
    const [user, guilds] = await Promise.all([discord('/users/@me', { headers }), discord('/users/@me/guilds', { headers })]);
    const guild = guilds.find(g => g.id === GUILD_ID);
    if (!guild || !hasAccess(guild.permissions)) return res.status(403).send('You need Manage Server or Administrator access to the configured Discord server.');
    req.session.user = { id: user.id, username: user.username, globalName: user.global_name, avatar: user.avatar };
    req.session.permissions = guild.permissions;
    req.session.guild = { id: guild.id, name: guild.name, icon: guild.icon };
    req.session.save(() => res.redirect('/'));
  } catch (error) { console.error('OAuth callback:', error); res.status(500).send('Discord sign-in failed. Check your OAuth configuration.'); }
});
app.post('/auth/logout', (req, res) => req.session.destroy(() => res.json({ ok: true })));
app.get('/api/me', auth, (req, res) => res.json({ user: req.session.user, guild: req.session.guild }));

app.get('/api/overview', admin, async (req, res) => {
  const guildId = GUILD_ID;
  const [products, orders, revenue, customers, recent, daily, top] = await Promise.all([
    Product.countDocuments({ guildId, active: true }),
    Purchase.countDocuments({ guildId }),
    Purchase.aggregate([{ $match: { guildId, status: 'completed' } }, { $group: { _id: null, total: { $sum: '$priceRobux' }, count: { $sum: 1 } } }]),
    Purchase.distinct('discordUserId', { guildId, status: 'completed' }),
    Purchase.find({ guildId }).sort({ createdAt: -1 }).limit(8).lean(),
    Purchase.aggregate([{ $match: { guildId, status: 'completed', createdAt: { $gte: new Date(Date.now() - 6 * 24 * 60 * 60 * 1000) } } }, { $group: { _id: { $dateToString: { format: '%Y-%m-%d', date: '$createdAt' } }, total: { $sum: '$priceRobux' }, count: { $sum: 1 } } }, { $sort: { _id: 1 } }]),
    Purchase.aggregate([{ $match: { guildId, status: 'completed' } }, { $group: { _id: '$productId', sales: { $sum: 1 }, revenue: { $sum: '$priceRobux' } } }, { $sort: { sales: -1 } }, { $limit: 5 }, { $lookup: { from: 'products', localField: '_id', foreignField: '_id', as: 'product' } }])
  ]);
  const productNames = await Product.find({ guildId, _id: { $in: recent.map(o => o.productId).filter(Boolean) } }).select('_id name').lean();
  const names = new Map(productNames.map(p => [String(p._id), p.name]));
  res.json({ stats: { products, orders, revenue: revenue[0]?.total || 0, completed: revenue[0]?.count || 0, customers: customers.length },
    recent: recent.map(o => ({ id: String(o._id), customer: o.discordUserId, product: names.get(String(o.productId)) || 'Product', amount: o.priceRobux || 0, status: o.status, date: o.createdAt })),
    daily, top: top.map(t => ({ name: t.product[0]?.name || 'Deleted product', sales: t.sales, revenue: t.revenue })) });
});
app.get('/api/products', admin, async (req, res) => {
  const rows = await Product.find({ guildId: GUILD_ID }).sort({ createdAt: -1 }).lean();
  res.json(rows.map(cleanProduct));
});
app.patch('/api/products/:id', admin, async (req, res) => {
  if (typeof req.body.active !== 'boolean' && typeof req.body.featured !== 'boolean') return res.status(400).json({ error: 'No supported change supplied.' });
  const update = {};
  if (typeof req.body.active === 'boolean') update.active = req.body.active;
  if (typeof req.body.featured === 'boolean') update.featured = req.body.featured;
  const product = await Product.findOneAndUpdate({ _id: req.params.id, guildId: GUILD_ID }, { $set: update }, { new: true }).lean();
  if (!product) return res.status(404).json({ error: 'Product not found.' });
  res.json(cleanProduct(product));
});
app.get('/api/orders', admin, async (req, res) => {
  const page = Math.max(1, Math.min(1000, Number(req.query.page) || 1));
  const filter = { guildId: GUILD_ID };
  if (['pending','verifying','completed','failed'].includes(req.query.status)) filter.status = req.query.status;
  const [rows, total] = await Promise.all([Purchase.find(filter).sort({ createdAt: -1 }).skip((page - 1) * 25).limit(25).lean(), Purchase.countDocuments(filter)]);
  const ids = [...new Set(rows.map(o => String(o.productId)))];
  const products = await Product.find({ _id: { $in: ids } }).select('_id name').lean();
  const names = new Map(products.map(p => [String(p._id), p.name]));
  res.json({ total, page, orders: rows.map(o => ({ id: String(o._id), customer: o.discordUserId, roblox: o.robloxUsername || '—', product: names.get(String(o.productId)) || 'Deleted product', amount: o.priceRobux || 0, status: o.status, date: o.createdAt, failure: o.failureReason || '' })) });
});
app.get('/api/settings', admin, async (req, res) => {
  const config = await Guild.findOne({ guildId: GUILD_ID }).lean();
  res.json(config ? { storeTitle: config.storeTitle, storeDescription: config.storeDescription, currencyLabel: config.currencyLabel, accentColor: config.accentColor, maintenanceMode: !!config.maintenanceMode, supportUrl: config.supportUrl || '' } : {});
});
app.patch('/api/settings', admin, async (req, res) => {
  const allowed = ['storeTitle','storeDescription','currencyLabel','accentColor','maintenanceMode','supportUrl'];
  const update = {};
  for (const key of allowed) if (req.body[key] !== undefined) update[key] = req.body[key];
  if (update.accentColor && !/^#[0-9a-fA-F]{6}$/.test(update.accentColor)) return res.status(400).json({ error: 'Accent colour must be a hex colour.' });
  if (update.supportUrl && !/^https:\/\//i.test(update.supportUrl)) return res.status(400).json({ error: 'Support URL must use HTTPS.' });
  const config = await Guild.findOneAndUpdate({ guildId: GUILD_ID }, { $set: update, $setOnInsert: { guildId: GUILD_ID } }, { upsert: true, new: true }).lean();
  res.json({ ok: true, maintenanceMode: !!config.maintenanceMode });
});

app.use(express.static(path.join(__dirname, 'public')));
app.get('*', (req, res) => res.sendFile(path.join(__dirname, 'public', 'index.html')));
mongoose.connect(process.env.MONGODB_URI).then(() => app.listen(PORT, '0.0.0.0', () => console.log(`Crystal Hub Dashboard listening on ${PORT}`)))
  .catch(error => { console.error('Dashboard startup failed:', error); process.exit(1); });
