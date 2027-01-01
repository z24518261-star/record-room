// 真正的 Spotify 來源：PKCE 登入、Web API、Web Playback SDK
const AUTH = 'https://accounts.spotify.com/authorize';
const TOKEN = 'https://accounts.spotify.com/api/token';
const API = 'https://api.spotify.com/v1';
const SCOPES = ['streaming', 'user-read-email', 'user-read-private', 'user-library-read',
  'playlist-read-private', 'playlist-read-collaborative', 'user-read-playback-state', 'user-modify-playback-state'].join(' ');
const K = { id: 'rr.clientId', tok: 'rr.token', pkce: 'rr.pkce' };

export const redirectUri = () => location.origin + location.pathname.replace(/index\.html$/, '');
export const getClientId = () => localStorage.getItem(K.id) || '';
export const hasSession = () => !!(getClientId() && localStorage.getItem(K.tok));
export function signOut() { localStorage.removeItem(K.tok); sessionStorage.removeItem(K.pkce); }

const b64url = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const random = (n) => b64url(crypto.getRandomValues(new Uint8Array(n)));

export async function signIn(clientId) {
  localStorage.setItem(K.id, clientId);
  const verifier = random(64), state = random(16);
  sessionStorage.setItem(K.pkce, JSON.stringify({ verifier, state }));
  const challenge = b64url(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier)));
  location.assign(AUTH + '?' + new URLSearchParams({
    client_id: clientId, response_type: 'code', redirect_uri: redirectUri(), scope: SCOPES,
    state, code_challenge_method: 'S256', code_challenge: challenge,
  }));
}

function saveToken(t) {
  const old = JSON.parse(localStorage.getItem(K.tok) || '{}');
  localStorage.setItem(K.tok, JSON.stringify({
    access: t.access_token, refresh: t.refresh_token || old.refresh, exp: Date.now() + (t.expires_in - 60) * 1000,
  }));
}
async function tokenRequest(body) {
  const r = await fetch(TOKEN, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(body) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(new Error(j.error_description || j.error || 'HTTP ' + r.status), { code: j.error, status: r.status });
  saveToken(j);
}

// 從 Spotify 轉回來時呼叫。回傳 true 代表剛完成登入。
export async function finishSignIn() {
  const q = new URLSearchParams(location.search);
  if (!q.has('code') && !q.has('error')) return false;
  history.replaceState(null, '', redirectUri());
  const saved = JSON.parse(sessionStorage.getItem(K.pkce) || 'null');
  sessionStorage.removeItem(K.pkce);
  if (q.get('error')) throw new Error(q.get('error') === 'access_denied' ? '你在 Spotify 按了取消，還沒連接。' : 'Spotify 回報：' + q.get('error'));
  if (!saved || saved.state !== q.get('state')) throw new Error('登入資料對不上，請再按一次「連接 Spotify」。');
  await tokenRequest({ grant_type: 'authorization_code', code: q.get('code'), redirect_uri: redirectUri(), client_id: getClientId(), code_verifier: saved.verifier });
  return true;
}

let refreshing = null;
async function accessToken(force) {
  const t = JSON.parse(localStorage.getItem(K.tok) || 'null');
  if (!t) throw Object.assign(new Error('登入已失效，請重新連接 Spotify。'), { relogin: true });
  if (!force && t.exp > Date.now()) return t.access;
  refreshing ||= tokenRequest({ grant_type: 'refresh_token', refresh_token: t.refresh, client_id: getClientId() })
    .catch((e) => {
      if (e.code === 'invalid_grant') { signOut(); throw Object.assign(new Error('登入已失效，請重新連接 Spotify。'), { relogin: true }); }
      throw e;
    }).finally(() => { refreshing = null; });
  await refreshing;
  return JSON.parse(localStorage.getItem(K.tok)).access;
}

const wait = (ms) => new Promise((r) => setTimeout(r, ms));
async function api(path, { method = 'GET', body } = {}, tries = 0) {
  const r = await fetch(path.startsWith('http') ? path : API + path, {
    method, headers: { Authorization: 'Bearer ' + await accessToken(tries > 0 && api.stale), ...(body && { 'Content-Type': 'application/json' }) },
    body: body && JSON.stringify(body),
  });
  api.stale = false;
  if (r.status === 401 && tries < 1) { api.stale = true; return api(path, { method, body }, tries + 1); }
  if (r.status === 429 && tries < 3) {
    const s = Number(r.headers.get('Retry-After')) || 2;
    if (s <= 15) { await wait(s * 1000); return api(path, { method, body }, tries + 1); }
    throw Object.assign(new Error('Spotify 說查詢太頻繁，過幾分鐘再試。'), { status: 429 });
  }
  const text = await r.text();
  let j = null; try { j = text ? JSON.parse(text) : null; } catch { /* 有些成功回應不是 JSON */ }
  if (!r.ok) throw Object.assign(new Error(j?.error?.message || 'HTTP ' + r.status), { status: r.status, reason: j?.error?.reason });
  return j;
}
async function pages(path, cap) {
  const out = []; let next = path;
  while (next && out.length < cap) { const p = await api(next); out.push(...(p.items || [])); next = p.next; }
  return out;
}

const pic = (imgs, big) => { const a = (imgs || []).slice().sort((x, y) => (x.width || 640) - (y.width || 640)); return (big ? a.at(-1) : a.find((i) => (i.width || 640) >= 300) || a.at(-1))?.url || null; };
const names = (a) => (a || []).map((x) => x.name).join('、');
const album = (a) => ({ kind: 'album', id: a.id, uri: a.uri, title: a.name, by: names(a.artists), art: pic(a.images), artBig: pic(a.images, true), count: a.total_tracks, link: a.external_urls?.spotify });
const playlist = (p) => ({ kind: 'playlist', id: p.id, uri: p.uri, title: p.name, by: p.owner?.display_name || '', art: pic(p.images), artBig: pic(p.images, true), count: (p.items || p.tracks)?.total, link: p.external_urls?.spotify });
const track = (t, i, al) => ({ uri: t.uri, title: t.name, by: names(t.artists), ms: t.duration_ms, index: i, art: pic((t.album || al)?.images), artBig: pic((t.album || al)?.images, true), album: t.album?.name, link: t.external_urls?.spotify });

export function createSpotify(emit) {
  let player, deviceId, readyResolve, vol = 0.7;
  const ready = new Promise((r) => { readyResolve = r; });

  function onState(s) {
    if (!s) return emit('state', null);
    const t = s.track_window.current_track;
    emit('state', {
      track: t && { uri: t.uri, title: t.name, by: names(t.artists), album: t.album?.name, art: pic(t.album?.images), artBig: pic(t.album?.images, true), link: t.id ? 'https://open.spotify.com/track/' + t.id : null },
      paused: s.paused, position: s.position, duration: s.duration ?? t?.duration_ms ?? 0,
      next: s.track_window.next_tracks.map((x) => ({ uri: x.uri, title: x.name, by: names(x.artists) })),
      shuffle: s.shuffle, repeat: s.repeat_mode, contextUri: s.context?.uri,
    });
  }

  async function play(body) {
    player?.activateElement?.(); // 必須在點擊當下呼叫，iPhone 才會出聲
    const id = deviceId || await Promise.race([ready, wait(12000).then(() => null)]);
    if (!id) throw new Error('網頁播放器還沒連上。重新整理一次；若還是不行，先關掉擋廣告外掛。');
    const go = () => api('/me/player/play?device_id=' + encodeURIComponent(id), { method: 'PUT', body });
    try { await go(); } catch (e) {
      if (e.status !== 404 && e.status !== 502) throw e;
      await api('/me/player', { method: 'PUT', body: { device_ids: [id], play: false } });
      await wait(700); await go();
    }
  }

  return {
    live: true,
    async start() {
      window.onSpotifyWebPlaybackSDKReady = () => {
        player = new window.Spotify.Player({ name: '雨夜唱片房', volume: vol, enableMediaSession: true, getOAuthToken: (cb) => accessToken().then(cb).catch((e) => emit('error', e)) });
        player.addListener('ready', ({ device_id }) => { deviceId = device_id; readyResolve(device_id); emit('ready'); });
        player.addListener('not_ready', () => { deviceId = null; });
        player.addListener('player_state_changed', onState);
        player.addListener('autoplay_failed', () => emit('error', new Error('瀏覽器擋住自動播放，請再按一次播放鍵。')));
        player.addListener('account_error', () => emit('error', new Error('這個帳號不能在網頁播放，需要完整的 Spotify Premium。')));
        player.addListener('initialization_error', () => emit('error', new Error('這個瀏覽器不支援 Spotify 播放，請改用 Chrome 或 Edge。')));
        player.addListener('authentication_error', () => emit('error', new Error('Spotify 不接受這次登入，請重新連接。')));
        player.addListener('playback_error', () => emit('error', new Error('這首歌播不出來，試試下一首。')));
        player.connect();
      };
      const s = document.createElement('script');
      s.src = 'https://sdk.scdn.co/spotify-player.js';
      s.onerror = () => emit('error', new Error('載入不了 Spotify 播放器，請檢查網路或擋廣告外掛。'));
      document.head.append(s);
      return api('/me');
    },
    async library(kind) {
      if (kind === 'album') return (await pages('/me/albums?limit=50', 500)).filter((x) => x?.album).map((x) => album(x.album));
      return (await pages('/me/playlists?limit=50', 300)).filter(Boolean).map(playlist);
    },
    async liked() {
      const items = (await pages('/me/tracks?limit=50', 200)).filter((x) => x?.track);
      return { kind: 'tracks', id: 'liked', title: '喜歡的歌', by: '最近加入的 ' + items.length + ' 首', art: null, count: items.length, tracks: items.map((x, i) => track(x.track, i)) };
    },
    async tracks(rec) {
      if (rec.tracks) return rec.tracks;
      if (rec.kind === 'album') return (await pages(`/albums/${rec.id}/tracks?limit=50`, 300)).map((t, i) => ({ ...track(t, i), art: rec.art, artBig: rec.artBig }));
      const items = await pages(`/playlists/${rec.id}/items?limit=50`, 500);
      return items.map((x, i) => { const t = x?.item || x?.track; return t?.uri ? track(t, i) : null; }).filter(Boolean);
    },
    async search(q) {
      const r = await api('/search?' + new URLSearchParams({ q, type: 'track,album,playlist', limit: '10' }));
      const ok = (x) => (x?.items || []).filter(Boolean);
      return { tracks: ok(r.tracks).map((t, i) => track(t, i)), records: [...ok(r.albums).map(album), ...ok(r.playlists).map(playlist)] };
    },
    playRecord(rec, index = 0) {
      if (rec.tracks) { const at = Math.max(0, rec.tracks.findIndex((t) => t.index === index)); return play({ uris: rec.tracks.slice(at, at + 100).map((t) => t.uri) }); }
      return play({ context_uri: rec.uri, offset: { position: index } });
    },
    playTracks: (list, i) => play({ uris: list.slice(i).map((t) => t.uri) }),
    toggle: () => { player?.activateElement?.(); return player?.togglePlay(); },
    next: () => player?.nextTrack(), prev: () => player?.previousTrack(),
    seek: (ms) => player?.seek(Math.round(ms)),
    volume(v) { vol = v; return player?.setVolume(v); },
    stop: () => player?.disconnect(),
  };
}
