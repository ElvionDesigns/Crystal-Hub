const BASE = 'https://apis.roblox.com';

async function getGamepass(gamepassId) {
  const id = String(gamepassId).trim();
  if (!/^\\d+$/.test(id)) throw new Error('Gamepass ID must contain numbers only.');
  const response = await fetch(`${BASE}/game-passes/v1/game-passes/${id}/`);
  if (!response.ok) throw new Error('Could not retrieve this Gamepass. Check the ID and try again.');
  const data = await response.json();
  return {
    id,
    name: data.name || 'Roblox Gamepass',
    price: Number(data.price || 0),
    isForSale: Boolean(data.isForSale)
  };
}

async function ownsGamepass(userId, gamepassId) {
  const url = `https://inventory.roblox.com/v1/users/${encodeURIComponent(userId)}/items/GamePass/${encodeURIComponent(gamepassId)}/is-owned`;
  const response = await fetch(url);
  if (!response.ok) throw new Error('Roblox ownership verification is temporarily unavailable. Please try again later.');
  const data = await response.json();
  return data === true || data.isOwned === true;
}

async function getUserByName(username) {
  const response = await fetch('https://users.roblox.com/v1/usernames/users', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ usernames: [username], excludeBannedUsers: true })
  });
  if (!response.ok) throw new Error('Could not look up that Roblox username.');
  const data = await response.json();
  if (!data.data?.[0]) throw new Error('Roblox user not found.');
  return data.data[0];
}

module.exports = { getGamepass, ownsGamepass, getUserByName };