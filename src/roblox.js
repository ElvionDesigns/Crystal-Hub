const BASE = 'https://apis.roblox.com';
const USER_LOOKUP = 'https://users.roblox.com/v1/usernames/users';

async function request(url, options = {}) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 12000);
  try {
    const response = await fetch(url, { ...options, signal: controller.signal, headers: {
      'User-Agent': 'CrystalHub/2.0 (Roblox ownership verification)',
      ...(options.headers || {})
    }});
    if (!response.ok) {
      if (response.status === 404) throw new Error('Roblox could not find that item or account.');
      if (response.status === 429) throw new Error('Roblox is rate-limiting requests. Please wait a moment and retry.');
      throw new Error(`Roblox API returned HTTP ${response.status}. Please retry shortly.`);
    }
    return response;
  } catch (error) {
    if (error.name === 'AbortError') throw new Error('Roblox API timed out. Please retry shortly.');
    throw error;
  } finally {
    clearTimeout(timeout);
  }
}

async function getGamepass(gamepassId) {
  const id = String(gamepassId).trim();
  if (!/^\d+$/.test(id)) throw new Error('Gamepass ID must contain numbers only.');
  const response = await request(`${BASE}/game-passes/v1/game-passes/${encodeURIComponent(id)}/`);
  const data = await response.json();
  return {
    id,
    name: data.name || 'Roblox Gamepass',
    price: Number(data.price || 0),
    isForSale: Boolean(data.isForSale)
  };
}

async function ownsGamepass(userId, gamepassId) {
  if (!/^\d+$/.test(String(userId)) || !/^\d+$/.test(String(gamepassId))) {
    throw new Error('Roblox user and Gamepass IDs must be numeric.');
  }
  const url = `https://inventory.roblox.com/v1/users/${encodeURIComponent(userId)}/items/GamePass/${encodeURIComponent(gamepassId)}/is-owned`;
  const response = await request(url);
  const data = await response.json();
  return data === true || data.isOwned === true;
}

async function getUserByName(username) {
  const clean = String(username || '').trim();
  if (!clean || clean.length > 20) throw new Error('Enter a valid Roblox username.');
  const response = await request(USER_LOOKUP, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ usernames: [clean], excludeBannedUsers: true })
  });
  const data = await response.json();
  if (!data.data?.[0]) throw new Error('Roblox user not found. Check the spelling and try again.');
  return data.data[0];
}

module.exports = { getGamepass, ownsGamepass, getUserByName };
