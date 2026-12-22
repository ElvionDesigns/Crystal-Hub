require('dotenv').config();
const express = require('express');
const session = require('express-session');
const MongoStore = require('connect-mongo');
const mongoose = require('mongoose');
const path = require('path');
const crypto = require('crypto');
const fs = require('fs');
const multer = require('multer');

const required = ['MONGODB_URI','DISCORD_CLIENT_ID','DISCORD_CLIENT_SECRET','DISCORD_REDIRECT_URI','DASHBOARD_GUILD_ID','SESSION_SECRET'];
for (const key of required) if (!process.env[key]) throw new Error(`Missing environment variable: ${key}`);
const app = express();
const PORT = process.env.PORT || 3000;
const GUILD_ID = process.env.DASHBOARD_GUILD_ID;
const BOT_TOKEN = process.env.DISCORD_TOKEN || process.env.DISCORD_BOT_TOKEN;
const UPLOAD_DIR = process.env.UPLOAD_DIR || path.join(__dirname,'storage');
fs.mkdirSync(UPLOAD_DIR,{recursive:true});
const upload = multer({storage:multer.diskStorage({destination:(req,file,cb)=>cb(null,UPLOAD_DIR),filename:(req,file,cb)=>{const ext=path.extname(file.originalname).toLowerCase();cb(null,crypto.randomUUID()+ext);}}),limits:{fileSize:24*1024*1024},fileFilter:(req,file,cb)=>{const ext=path.extname(file.originalname).toLowerCase();const allowed=['.zip','.png','.jpg','.jpeg','.webp','.gif'];cb(allowed.includes(ext)?null:new Error('Only ZIP files and common image formats are allowed.'),allowed.includes(ext));}});
const API = 'https://discord.com/api/v10';
const bit = (value, flag) => (BigInt(value || '0') & BigInt(flag)) === BigInt(flag);
const hasAccess = permissions => bit(permissions,'32') || bit(permissions,'8');

const guildSchema = new mongoose.Schema({}, {strict:false,collection:'guilds'});
const productSchema = new mongoose.Schema({}, {strict:false,collection:'products'});
const purchaseSchema = new mongoose.Schema({}, {strict:false,collection:'purchases'});
const auditSchema = new mongoose.Schema({guildId:String,actorId:String,action:String,targetId:String,details:String},{timestamps:true,collection:'dashboard_audit_logs'});
const Guild = mongoose.model('DashboardGuild',guildSchema);
const Product = mongoose.model('DashboardProduct',productSchema);
const Purchase = mongoose.model('DashboardPurchase',purchaseSchema);
const Audit = mongoose.model('DashboardAudit',auditSchema);

app.set('trust proxy',1);
app.use(express.json({limit:'1mb'}));
app.use(session({name:'crystal.sid',secret:process.env.SESSION_SECRET,resave:false,saveUninitialized:false,
 store:MongoStore.create({mongoUrl:process.env.MONGODB_URI,collectionName:'dashboard_sessions'}),
 cookie:{httpOnly:true,secure:process.env.NODE_ENV==='production',sameSite:'lax',maxAge:7*24*60*60*1000}}));

async function discord(pathname,options={}) {
 const response=await fetch(API+pathname,options);
 const data=await response.json().catch(()=>({}));
 if(!response.ok) throw new Error(data.message||'Discord API request failed');
 return data;
}
function auth(req,res,next){if(!req.session.user)return res.status(401).json({error:'Please sign in with Discord.'});next();}
function admin(req,res,next){if(!req.session.user||!hasAccess(req.session.permissions))return res.status(403).json({error:'Manage Server permission is required.'});next();}
function cleanProduct(p){return {id:String(p._id),name:p.name,description:p.description||'',category:p.category||'General',type:p.type,
 gamepassId:p.gamepassId||'',priceRobux:p.priceRobux||0,deliveryText:p.deliveryText||'',attachmentUrl:p.attachmentUrl||'',
 attachmentName:p.attachmentName||'',imageUrl:p.imageUrl||'',linkUrl:p.linkUrl||'',linkLabel:p.linkLabel||'More Info',
 active:!!p.active,featured:!!p.featured,stock:p.stock??-1,salesCount:p.salesCount||0,createdAt:p.createdAt,updatedAt:p.updatedAt};}
function validHttps(value){if(!value)return true;try{return new URL(value).protocol==='https:';}catch{return false;}}
async function audit(req,action,targetId,details){await Audit.create({guildId:GUILD_ID,actorId:req.session.user.id,action,targetId:String(targetId||''),details:String(details||'').slice(0,500)}).catch(e=>console.error('Audit log:',e));}
async function getRobloxGamepass(id){
 const response=await fetch('https://apis.roblox.com/game-passes/v1/game-passes/'+encodeURIComponent(id)+'/',{headers:{'User-Agent':'CrystalHubDashboard/1.0'}});
 if(!response.ok)throw new Error(response.status===404?'Roblox could not find that Gamepass.':response.status===429?'Roblox is rate-limiting requests. Try again shortly.':'Roblox Gamepass lookup failed. Try again shortly.');
 const data=await response.json();return {name:data.name||'Roblox Gamepass',price:Number(data.price||0),isForSale:Boolean(data.isForSale)};
}
function rangeStart(range){const days=({7:7,30:30,90:90,365:365})[range]||30;return new Date(Date.now()-days*86400000);}

app.get('/auth/login',(req,res)=>{const state=crypto.randomBytes(24).toString('hex');req.session.oauthState=state;
 const url=new URL('https://discord.com/oauth2/authorize');url.searchParams.set('client_id',process.env.DISCORD_CLIENT_ID);
 url.searchParams.set('redirect_uri',process.env.DISCORD_REDIRECT_URI);url.searchParams.set('response_type','code');
 url.searchParams.set('scope','identify guilds');url.searchParams.set('state',state);res.redirect(url.toString());});
app.get('/auth/callback',async(req,res)=>{try{
 if(!req.query.code||!req.query.state||req.query.state!==req.session.oauthState)return res.status(400).send('Invalid OAuth state. Please sign in again.');
 delete req.session.oauthState;const body=new URLSearchParams({client_id:process.env.DISCORD_CLIENT_ID,client_secret:process.env.DISCORD_CLIENT_SECRET,
 grant_type:'authorization_code',code:req.query.code,redirect_uri:process.env.DISCORD_REDIRECT_URI});
 const token=await discord('/oauth2/token',{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},body});
 const headers={Authorization:`Bearer ${token.access_token}`};
 const [user,guilds]=await Promise.all([discord('/users/@me',{headers}),discord('/users/@me/guilds',{headers})]);
 const guild=guilds.find(g=>g.id===GUILD_ID);if(!guild||!hasAccess(guild.permissions))return res.status(403).send('You need Manage Server or Administrator access to this Discord server.');
 req.session.user={id:user.id,username:user.username,globalName:user.global_name,avatar:user.avatar};
 req.session.permissions=guild.permissions;req.session.guild={id:guild.id,name:guild.name,icon:guild.icon};
 req.session.save(()=>res.redirect('/'));
 }catch(error){console.error('OAuth callback:',error);res.status(500).send('Discord sign-in failed. Check your OAuth configuration.');}});
app.post('/auth/logout',(req,res)=>req.session.destroy(()=>res.json({ok:true})));
app.get('/api/me',auth,(req,res)=>res.json({user:req.session.user,guild:req.session.guild}));

app.get('/api/overview',admin,async(req,res)=>{
 const guildId=GUILD_ID;const start=rangeStart(String(req.query.range||30));
 const [activeProducts,totalProducts,featuredProducts,totalOrders,allRevenue,periodRevenue,completedCount,customers,recent,daily,top,statuses]=await Promise.all([
 Product.countDocuments({guildId,active:true}),Product.countDocuments({guildId}),Product.countDocuments({guildId,active:true,featured:true}),Purchase.countDocuments({guildId}),
 Purchase.aggregate([{$match:{guildId,status:'completed'}},{$group:{_id:null,total:{$sum:'$priceRobux'}}}]),
 Purchase.aggregate([{$match:{guildId,status:'completed',createdAt:{$gte:start}}},{$group:{_id:null,total:{$sum:'$priceRobux'},count:{$sum:1},avg:{$avg:'$priceRobux'}}}]),
 Purchase.countDocuments({guildId,status:'completed'}),Purchase.distinct('discordUserId',{guildId,status:'completed'}),
 Purchase.find({guildId}).sort({createdAt:-1}).limit(8).lean(),
 Purchase.aggregate([{$match:{guildId,status:'completed',createdAt:{$gte:start}}},{$group:{_id:{$dateToString:{format:'%Y-%m-%d',date:'$createdAt'}},total:{$sum:'$priceRobux'},count:{$sum:1}}},{$sort:{_id:1}}]),
 Purchase.aggregate([{$match:{guildId,status:'completed'}},{$group:{_id:'$productId',sales:{$sum:1},revenue:{$sum:'$priceRobux'}}},{$sort:{sales:-1}},{$limit:5},{$lookup:{from:'products',localField:'_id',foreignField:'_id',as:'product'}}]),
 Purchase.aggregate([{$match:{guildId}},{$group:{_id:'$status',count:{$sum:1}}}])
 ]);
 const names=await Product.find({guildId,_id:{$in:recent.map(o=>o.productId).filter(Boolean)}}).select('_id name').lean();
 const nameMap=new Map(names.map(p=>[String(p._id),p.name]));
 const period=periodRevenue[0]||{total:0,count:0,avg:0};
 res.json({range:Number(req.query.range)||30,stats:{activeProducts,totalProducts,featuredProducts,totalOrders,revenue:allRevenue[0]?.total||0,
 periodRevenue:period.total||0,periodOrders:period.count||0,averageOrder:Math.round(period.avg||0),completed:completedCount,customers:customers.length},
 recent:recent.map(o=>({id:String(o._id),customer:o.discordUserId,product:nameMap.get(String(o.productId))||'Removed product',amount:o.priceRobux||0,status:o.status,date:o.createdAt})),
 daily,top:top.map(t=>({name:t.product[0]?.name||'Removed product',sales:t.sales,revenue:t.revenue})),
 statuses:statuses.reduce((a,x)=>(a[x._id]=x.count,a),{})});
});
app.get('/api/analytics',admin,async(req,res)=>{
 const start=rangeStart(String(req.query.range||30));const match={guildId:GUILD_ID,status:'completed',createdAt:{$gte:start}};
 const [daily,products,customerStats,ordersByDay]=await Promise.all([
 Purchase.aggregate([{$match:match},{$group:{_id:{$dateToString:{format:'%Y-%m-%d',date:'$createdAt'}},revenue:{$sum:'$priceRobux'},orders:{$sum:1},buyers:{$addToSet:'$discordUserId'}}},{$sort:{_id:1}}]),
 Purchase.aggregate([{$match:match},{$group:{_id:'$productId',sales:{$sum:1},revenue:{$sum:'$priceRobux'}}},{$sort:{revenue:-1}},{$limit:10},{$lookup:{from:'products',localField:'_id',foreignField:'_id',as:'product'}}]),
 Purchase.aggregate([{$match:match},{$group:{_id:'$discordUserId',orders:{$sum:1},spent:{$sum:'$priceRobux'}}},{$group:{_id:null,repeatBuyers:{$sum:{$cond:[{$gt:['$orders',1]},1,0]}},buyers:{$sum:1},spend:{$sum:'$spent'}}}]),
 Purchase.aggregate([{$match:{guildId:GUILD_ID,createdAt:{$gte:start}}},{$group:{_id:'$status',count:{$sum:1}}}])
 ]);
 res.json({daily,products:products.map(x=>({name:x.product[0]?.name||'Removed product',sales:x.sales,revenue:x.revenue})),
 customers:customerStats[0]||{repeatBuyers:0,buyers:0,spend:0},statuses:ordersByDay.reduce((a,x)=>(a[x._id]=x.count,a),{})});
});
app.post('/api/uploads',admin,(req,res)=>upload.single('file')(req,res,error=>{if(error)return res.status(400).json({error:error.message||'Upload failed.'});if(!req.file)return res.status(400).json({error:'Choose a file to upload.'});const base=process.env.PUBLIC_BASE_URL||req.protocol+'://'+req.get('host');res.status(201).json({url:base+'/uploads/'+req.file.filename,name:req.file.originalname,size:req.file.size});}));
app.get('/api/products',admin,async(req,res)=>{const rows=await Product.find({guildId:GUILD_ID}).sort({createdAt:-1}).lean();res.json(rows.map(cleanProduct));});
app.post('/api/products',admin,async(req,res)=>{
 const b=req.body||{};const name=String(b.name||'').trim(),description=String(b.description||'').trim();
 const type=String(b.type||'');const gamepassId=String(b.gamepassId||'').trim();const priceRobux=Number(b.priceRobux);
 if(!name||name.length>100)return res.status(400).json({error:'Product name is required (maximum 100 characters).'});
 if(!['zip','image','text'].includes(type))return res.status(400).json({error:'Choose ZIP, image or text delivery.'});
 if(!/^\d{1,24}$/.test(gamepassId))return res.status(400).json({error:'Enter a valid numeric Roblox Gamepass ID.'});
 if(!Number.isInteger(priceRobux)||priceRobux<1)return res.status(400).json({error:'Robux price must be a whole number above zero.'});
 if(type==='text'&&!String(b.deliveryText||'').trim())return res.status(400).json({error:'Text delivery needs delivery content.'});
 if(type!=='text'&&!validHttps(b.attachmentUrl))return res.status(400).json({error:'File URL must use HTTPS.'});
 if(type!=='text'&&!b.attachmentUrl)return res.status(400).json({error:'Add a hosted HTTPS file URL for ZIP/image delivery.'});
 if(!validHttps(b.imageUrl)||!validHttps(b.linkUrl))return res.status(400).json({error:'Image and extra links must use HTTPS.'});
 try{const pass=await getRobloxGamepass(gamepassId);if(!pass.isForSale)return res.status(400).json({error:'That Roblox Gamepass is not currently for sale.'});if(pass.price!==priceRobux)return res.status(400).json({error:'Gamepass price is '+pass.price+' Robux on Roblox. Match that price before saving.'});}
 catch(error){return res.status(502).json({error:error.message});}
 const product=await Product.create({guildId:GUILD_ID,name,description,category:String(b.category||'General').slice(0,60),type,gamepassId,priceRobux,
 deliveryText:String(b.deliveryText||'').slice(0,4000),attachmentUrl:String(b.attachmentUrl||''),attachmentName:String(b.attachmentName||''),
 imageUrl:String(b.imageUrl||(type==='image'?b.attachmentUrl:'')),linkUrl:String(b.linkUrl||''),linkLabel:String(b.linkLabel||'More Info').slice(0,80),
 stock:Number.isInteger(Number(b.stock))&&Number(b.stock)>=0?Number(b.stock):-1,active:b.active!==false,featured:!!b.featured,createdBy:req.session.user.id});
 await audit(req,'product.created',product.id,product.name);res.status(201).json(cleanProduct(product.toObject()));
});
app.patch('/api/products/:id',admin,async(req,res)=>{
 const allowed=['name','description','category','type','gamepassId','priceRobux','deliveryText','attachmentUrl','attachmentName','imageUrl','linkUrl','linkLabel','stock','active','featured'];
 const update={};for(const key of allowed)if(req.body[key]!==undefined)update[key]=req.body[key];
 if(update.name!==undefined&&(!String(update.name).trim()||String(update.name).length>100))return res.status(400).json({error:'Product name must be 1–100 characters.'});
 if(update.type!==undefined&&!['zip','image','text'].includes(update.type))return res.status(400).json({error:'Invalid delivery type.'});
 if(update.gamepassId!==undefined&&!/^\d{1,24}$/.test(String(update.gamepassId)))return res.status(400).json({error:'Gamepass ID must be numeric.'});
 if(update.priceRobux!==undefined&&(!Number.isInteger(Number(update.priceRobux))||Number(update.priceRobux)<1))return res.status(400).json({error:'Price must be a whole number above zero.'});
 if(update.attachmentUrl!==undefined&&!validHttps(update.attachmentUrl))return res.status(400).json({error:'File URL must use HTTPS.'});
 if(update.imageUrl!==undefined&&!validHttps(update.imageUrl))return res.status(400).json({error:'Image URL must use HTTPS.'});
 if(update.linkUrl!==undefined&&!validHttps(update.linkUrl))return res.status(400).json({error:'Extra link must use HTTPS.'});
 if(update.stock!==undefined&&(!Number.isInteger(Number(update.stock))||Number(update.stock)<-1))return res.status(400).json({error:'Stock must be a whole number of zero or higher, or -1 for unlimited.'});
 if(update.active!==undefined&&typeof update.active!=='boolean')return res.status(400).json({error:'Active must be true or false.'});
 if(update.featured!==undefined&&typeof update.featured!=='boolean')return res.status(400).json({error:'Featured must be true or false.'});
 if(update.gamepassId!==undefined||update.priceRobux!==undefined){
  const current=await Product.findOne({_id:req.params.id,guildId:GUILD_ID}).lean();
  if(!current)return res.status(404).json({error:'Product not found.'});
  const passId=String(update.gamepassId??current.gamepassId),price=Number(update.priceRobux??current.priceRobux);
  try{const pass=await getRobloxGamepass(passId);if(!pass.isForSale)return res.status(400).json({error:'That Roblox Gamepass is not currently for sale.'});if(pass.price!==price)return res.status(400).json({error:'Gamepass price is '+pass.price+' Robux on Roblox. Match that price before saving.'});}
  catch(error){return res.status(502).json({error:error.message});}
 }
 update.updatedBy=req.session.user.id;
 const product=await Product.findOneAndUpdate({_id:req.params.id,guildId:GUILD_ID},{$set:update},{new:true,runValidators:true}).lean();
 if(!product)return res.status(404).json({error:'Product not found.'});
 await audit(req,'product.updated',product._id,product.name);res.json(cleanProduct(product));
});
app.delete('/api/products/:id',admin,async(req,res)=>{
 const product=await Product.findOneAndUpdate({_id:req.params.id,guildId:GUILD_ID},{$set:{active:false,updatedBy:req.session.user.id}},{new:true}).lean();
 if(!product)return res.status(404).json({error:'Product not found.'});
 await audit(req,'product.archived',product._id,product.name);res.json({ok:true,message:'Product removed from the live catalogue. Past orders are preserved.'});
});
app.post('/api/storefront/publish',admin,async(req,res)=>{
 if(!BOT_TOKEN)return res.status(503).json({error:'Add DISCORD_BOT_TOKEN to the dashboard Railway service to enable publishing.'});
 const config=await Guild.findOne({guildId:GUILD_ID}).lean();
 if(!config?.storeChannelId)return res.status(400).json({error:'Set a Store channel ID in Settings → Discord setup first.'});
 const products=await Product.find({guildId:GUILD_ID,active:true}).sort({featured:-1,createdAt:-1}).limit(20).lean();
 if(!products.length)return res.status(400).json({error:'There are no active products to publish.'});
 const headers={Authorization:'Bot '+BOT_TOKEN,'Content-Type':'application/json'};
 const color=parseInt(String(config.accentColor||'#5865F2').replace('#',''),16)||0x5865F2;
 const send=async payload=>{const response=await fetch(API+'/channels/'+config.storeChannelId+'/messages',{method:'POST',headers,body:JSON.stringify(payload)});const data=await response.json().catch(()=>({}));if(!response.ok)throw new Error(data.message||'Discord could not publish to the store channel.');return data;};
 try{
  await send({embeds:[{title:config.storeTitle||'Crystal Hub Store',description:config.storeDescription||'Browse our digital products.',color}]});
  for(const p of products){
   const row=[{type:1,components:[{type:2,style:5,label:'Buy on Roblox',url:'https://www.roblox.com/game-pass/'+encodeURIComponent(p.gamepassId)}]}];
   if(p.linkUrl)row[0].components.push({type:2,style:5,label:String(p.linkLabel||'More Info').slice(0,80),url:p.linkUrl});
   const embed={title:p.name,description:String(p.description||'Digital product').slice(0,4096),color,
    fields:[{name:'Price',value:'**'+Number(p.priceRobux||0).toLocaleString()+' Robux**',inline:true},{name:'Category',value:String(p.category||'General').slice(0,1024),inline:true},{name:'Delivery',value:String(p.type||'').toUpperCase(),inline:true}]};
   if(p.imageUrl)embed.image={url:p.imageUrl};
   if(p.stock>=0)embed.fields.push({name:'Stock',value:String(p.stock),inline:true});
   if(p.featured)embed.footer={text:'★ Featured product'};
   await send({embeds:[embed],components:row});
  }
 }catch(error){return res.status(502).json({error:error.message});}
 await audit(req,'storefront.published',config.storeChannelId,products.length+' active products published');
 res.json({ok:true,count:products.length,channelId:config.storeChannelId});
});
app.get('/api/orders',admin,async(req,res)=>{
 const page=Math.max(1,Math.min(1000,Number(req.query.page)||1));const filter={guildId:GUILD_ID};
 if(['pending','verifying','completed','failed'].includes(req.query.status))filter.status=req.query.status;
 const [rows,total]=await Promise.all([Purchase.find(filter).sort({createdAt:-1}).skip((page-1)*25).limit(25).lean(),Purchase.countDocuments(filter)]);
 const products=await Product.find({_id:{$in:[...new Set(rows.map(o=>String(o.productId)))]}}).select('_id name').lean();
 const names=new Map(products.map(p=>[String(p._id),p.name]));
 res.json({total,page,orders:rows.map(o=>({id:String(o._id),customer:o.discordUserId,roblox:o.robloxUsername||'—',product:names.get(String(o.productId))||'Removed product',amount:o.priceRobux||0,status:o.status,date:o.createdAt,failure:o.failureReason||''}))});
});
app.get('/api/customers',admin,async(req,res)=>{
 const rows=await Purchase.aggregate([{$match:{guildId:GUILD_ID}},{$group:{_id:'$discordUserId',orders:{$sum:1},completed:{$sum:{$cond:[{$eq:['$status','completed']},1,0]}},spent:{$sum:{$cond:[{$eq:['$status','completed']},'$priceRobux',0]}},lastOrder:{$max:'$createdAt'},roblox:{$last:'$robloxUsername'}}},{$sort:{lastOrder:-1}},{$limit:250}]);
 res.json(rows.map(x=>({id:x._id,orders:x.orders,completed:x.completed,spent:x.spent,lastOrder:x.lastOrder,roblox:x.roblox||'—'})));
});
app.get('/api/reviews',admin,async(req,res)=>{
 const rows=await Purchase.find({guildId:GUILD_ID,reviewRating:{$gte:1}}).sort({updatedAt:-1}).limit(100).lean();
 res.json(rows.map(x=>({id:String(x._id),customer:x.discordUserId,productId:String(x.productId),rating:x.reviewRating,text:x.reviewText||'',date:x.updatedAt||x.createdAt})));
});
app.get('/api/activity',admin,async(req,res)=>{const rows=await Audit.find({guildId:GUILD_ID}).sort({createdAt:-1}).limit(100).lean();res.json(rows.map(x=>({id:String(x._id),actor:x.actorId,action:x.action,target:x.targetId,details:x.details,date:x.createdAt})));});
app.get('/api/settings',admin,async(req,res)=>{
 const c=await Guild.findOne({guildId:GUILD_ID}).lean();
 res.json(c?{storeTitle:c.storeTitle,storeDescription:c.storeDescription,currencyLabel:c.currencyLabel,accentColor:c.accentColor,maintenanceMode:!!c.maintenanceMode,
 supportUrl:c.supportUrl||'',storeChannelId:c.storeChannelId||'',logChannelId:c.logChannelId||'',verifiedRoleId:c.verifiedRoleId||'',
 welcomeMessage:c.welcomeMessage||'',reviewChannelId:c.reviewChannelId||'',staffRoleIds:c.staffRoleIds||[]}:{});});
app.patch('/api/settings',admin,async(req,res)=>{
 const allowed=['storeTitle','storeDescription','currencyLabel','accentColor','maintenanceMode','supportUrl','storeChannelId','logChannelId','verifiedRoleId','welcomeMessage','reviewChannelId'];
 const update={};for(const key of allowed)if(req.body[key]!==undefined)update[key]=req.body[key];
 if(update.accentColor&&!/^#[0-9a-fA-F]{6}$/.test(update.accentColor))return res.status(400).json({error:'Accent colour must be a hex colour.'});
 if(update.supportUrl&&!validHttps(update.supportUrl))return res.status(400).json({error:'Support URL must use HTTPS.'});
 if(update.storeTitle!==undefined&&String(update.storeTitle).length>100)return res.status(400).json({error:'Store title is too long.'});
 await Guild.findOneAndUpdate({guildId:GUILD_ID},{$set:update,$setOnInsert:{guildId:GUILD_ID}},{upsert:true,new:true});
 await audit(req,'settings.updated',GUILD_ID,Object.keys(update).join(', '));res.json({ok:true});});

app.use('/uploads',express.static(UPLOAD_DIR,{dotfiles:'deny',index:false,maxAge:'1d'}));
app.use(express.static(path.join(__dirname,'public')));
app.get('*',(req,res)=>res.sendFile(path.join(__dirname,'public','index.html')));
mongoose.connect(process.env.MONGODB_URI).then(()=>app.listen(PORT,'0.0.0.0',()=>console.log(`Crystal Hub Dashboard listening on ${PORT}`)))
 .catch(error=>{console.error('Dashboard startup failed:',error);process.exit(1);});
