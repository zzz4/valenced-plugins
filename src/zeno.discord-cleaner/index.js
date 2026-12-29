(function (exports) {
"use strict";

const NAME = "Discord Cleaner";
const DAY = 86400000, PAGE = 100, MAX_HISTORY = 500;
// More people than this in one go is what gets accounts flagged
const MANY = 30;
const attempt = (fn) => { try { return fn(); } catch (e) { return undefined; } };
const stores = () => valenced.discord.flux.Stores;
const sleep = (ms) => new Promise((done) => setTimeout(done, ms));
/** async/await, for the engine Discord runs on: `yield` waits for a promise. */
const task = (fn) => function (...args) {
  return new Promise((resolve, reject) => {
    const it = fn.apply(this, args);
    const step = (how, value) => {
      let next;
      try { next = it[how](value); } catch (e) { return reject(e); }
      if (next.done) return resolve(next.value);
      return Promise.resolve(next.value).then((v) => step("next", v), (e) => step("throw", e));
    };
    step("next");
  });
};

// ---- Words. Accents are escaped: Valenced can read this file as Latin-1 ----
const s = (n) => (n > 1 ? "s" : "");
const TEXT = {
  en: {
    kinds: { all: "All", friend: "Friends", dm: "DMs", group: "Groups", server: "Servers", request: "Requests", blocked: "Blocked", history: "History" },
    filters: { gone: "Deleted accounts", quiet: "Quiet for 6 months", noavatar: "No avatar", fresh: "New accounts", recent: "Added this week", long: "Over a year", solo: "Just me", named: "Named", inactive: "Quiet for 3 months", old: "Over a year old", owned: "Mine", muted: "Muted", unmuted: "Not muted", incoming: "Received", outgoing: "Sent", empty: "Nothing from me", mine: "With my messages" },
    tag: { friend: "Friend", dm: "DM", group: "Group", server: "Server", incoming: "Request received", outgoing: "Request sent", blocked: "Blocked" },
    acts: { clean: "Delete my messages", close: "Close DM", accept: "Accept", ignore: "Ignore", cancel: "Cancel request", unfriend: "Remove friend", block: "Block", unblock: "Unblock", leave: "Leave", mute: "Mute", unmute: "Unmute" },
    done: { clean: "Cleaned", close: "DM closed", accept: "Accepted", ignore: "Ignored", cancel: "Request cancelled", unfriend: "Removed", block: "Blocked", unblock: "Unblocked", leave: "Left", mute: "Muted", unmute: "Unmuted" },
    search: "Search a name or an ID", none: "Nothing here", noHistory: "What you do will show up here", loading: "Loading\u2026", retry: "Try again",
    items: (n) => `${n} item${s(n)}`, people: (n) => (n > 1 ? `${n} people` : "1 person"), selected: (n) => `${n} selected`, selectAll: "Select all", clear: "Clear", actions: "Actions",
    sort: "Sort by", sorts: { last: "Last activity", since: "Date added", created: "Created", name: "Name" },
    more: "More", refresh: "Refresh", exportList: "Export my lists", count: "Count my messages", clearHistory: "Clear history", jump: { person: "Go to DM", group: "Go to group", server: "Go to server" },
    friendSince: (d) => `Friend since ${d}`, lastMessage: (d) => `Last message ${d}`, noMessage: "No message", created: (d) => `Created ${d}`, members: (n) => `${n} member${s(n)}`, owner: "You own it", muted: "Muted",
    mine: (n) => (n >= PAGE ? "100+ messages from you" : `${n} message${s(n)} from you`),
    ago: ["today", (n) => `${n} d ago`, (n) => `${n} mo ago`, (n) => `${n} y ago`],
    ask: (act, n) => `${act}: ${n}?`, askOne: (act, name) => `${act}: ${name}?`, others: (n) => `and ${n} more`,
    forever: "This can't be undone.", cleanInfo: "Deletes your messages and your reactions, then closes the DM. This can't be undone.",
    firstInfo: "Your messages stay there afterwards. To delete them, it has to be done first.", first: "Delete my messages first",
    many: "Discord doesn't allow automation: with this many at once, your account could be limited or banned.",
    cancel: "Cancel", stop: "Stop", ok: "OK", stopping: "Stopping\u2026",
    deleted: (n, all) => `${n}/${all} messages deleted`, reading: "still reading", wait: (n) => `Discord asks to wait ${n} s`, eta: (t) => `${t} left`,
    summary: (ok, all) => `${ok}/${all} done`, stopped: "Stopped", messages: (n) => `${n} message${s(n)} deleted`, reactions: (n) => `${n} reaction${s(n)} removed`, failures: (n) => `${n} failed`,
    keepOpen: "Keep Discord open", counting: "Counting your messages",
    unread: "couldn't read the whole conversation", left: (n) => `${n} message${s(n)} couldn't be deleted`, untouched: "nothing else was changed", lost: "connection lost",
    session: "Your session has expired", captcha: "Discord asks for a captcha. Wait before you go on.", failed: "Discord refused",
  },
  fr: {
    kinds: { all: "Tout", friend: "Amis", dm: "MP", group: "Groupes", server: "Serveurs", request: "Demandes", blocked: "Bloqu\u00e9s", history: "Historique" },
    filters: { gone: "Comptes supprim\u00e9s", quiet: "Silencieux 6 mois", noavatar: "Sans avatar", fresh: "Comptes r\u00e9cents", recent: "Ajout\u00e9s cette semaine", long: "Plus d'un an", solo: "Seul dedans", named: "Avec un nom", inactive: "Silencieux 3 mois", old: "Plus d'un an", owned: "\u00c0 moi", muted: "En sourdine", unmuted: "Sans sourdine", incoming: "Re\u00e7ues", outgoing: "Envoy\u00e9es", empty: "Rien de moi", mine: "Avec mes messages" },
    tag: { friend: "Ami", dm: "MP", group: "Groupe", server: "Serveur", incoming: "Demande re\u00e7ue", outgoing: "Demande envoy\u00e9e", blocked: "Bloqu\u00e9" },
    acts: { clean: "Supprimer mes messages", close: "Fermer le MP", accept: "Accepter", ignore: "Ignorer", cancel: "Annuler la demande", unfriend: "Retirer des amis", block: "Bloquer", unblock: "D\u00e9bloquer", leave: "Quitter", mute: "Mettre en sourdine", unmute: "Enlever la sourdine" },
    done: { clean: "Nettoy\u00e9", close: "MP ferm\u00e9", accept: "Accept\u00e9", ignore: "Ignor\u00e9", cancel: "Demande annul\u00e9e", unfriend: "Retir\u00e9", block: "Bloqu\u00e9", unblock: "D\u00e9bloqu\u00e9", leave: "Quitt\u00e9", mute: "En sourdine", unmute: "Sourdine enlev\u00e9e" },
    search: "Chercher un nom ou un ID", none: "Rien ici", noHistory: "Ce que tu fais s'affichera ici", loading: "Chargement\u2026", retry: "R\u00e9essayer",
    items: (n) => `${n} \u00e9l\u00e9ment${s(n)}`, people: (n) => `${n} personne${s(n)}`, selected: (n) => `${n} s\u00e9lectionn\u00e9${s(n)}`, selectAll: "Tout s\u00e9lectionner", clear: "Effacer", actions: "Actions",
    sort: "Trier par", sorts: { last: "Derni\u00e8re activit\u00e9", since: "Date d'ajout", created: "Cr\u00e9ation", name: "Nom" },
    more: "Plus", refresh: "Actualiser", exportList: "Exporter mes listes", count: "Compter mes messages", clearHistory: "Vider l'historique", jump: { person: "Aller au MP", group: "Aller au groupe", server: "Aller au serveur" },
    friendSince: (d) => `Ami depuis ${d}`, lastMessage: (d) => `Dernier message ${d}`, noMessage: "Aucun message", created: (d) => `Cr\u00e9\u00e9 ${d}`, members: (n) => `${n} membre${s(n)}`, owner: "Il est \u00e0 toi", muted: "En sourdine",
    mine: (n) => (n >= PAGE ? "100+ messages de toi" : `${n} message${s(n)} de toi`),
    ago: ["aujourd'hui", (n) => `il y a ${n} j`, (n) => `il y a ${n} mois`, (n) => `il y a ${n} an${s(n)}`],
    ask: (act, n) => `${act}\u00a0: ${n}\u00a0?`, askOne: (act, name) => `${act}\u00a0: ${name}\u00a0?`, others: (n) => `et ${n} de plus`,
    forever: "C'est d\u00e9finitif.", cleanInfo: "Supprime tes messages et tes r\u00e9actions, puis ferme le MP. C'est d\u00e9finitif.",
    firstInfo: "Tes messages resteront l\u00e0-bas. Pour les supprimer, il faut le faire avant.", first: "Supprimer mes messages avant",
    many: "Discord interdit l'automatisation\u00a0: avec autant d'un coup, ton compte peut \u00eatre limit\u00e9 ou banni.",
    cancel: "Annuler", stop: "Arr\u00eater", ok: "OK", stopping: "Arr\u00eat en cours\u2026",
    deleted: (n, all) => `${n}/${all} messages supprim\u00e9s`, reading: "lecture en cours", wait: (n) => `Discord demande d'attendre ${n} s`, eta: (t) => `encore ${t}`,
    summary: (ok, all) => `${ok}/${all} faits`, stopped: "Arr\u00eat\u00e9", messages: (n) => `${n} message${s(n)} supprim\u00e9${s(n)}`, reactions: (n) => `${n} r\u00e9action${s(n)} retir\u00e9e${s(n)}`, failures: (n) => `${n} \u00e9chec${s(n)}`,
    keepOpen: "Garde Discord ouvert", counting: "Je compte tes messages",
    unread: "conversation pas lue en entier", left: (n) => `${n} message${s(n)} impossible${s(n)} \u00e0 supprimer`, untouched: "rien d'autre n'a chang\u00e9", lost: "connexion perdue",
    session: "Ta session a expir\u00e9", captcha: "Discord demande un captcha. Attends avant de continuer.", failed: "Discord a refus\u00e9",
  },
};
const language = () => (String(attempt(() => stores().LocaleStore.locale)).slice(0, 2) === "fr" ? "fr" : "en");
const text = () => TEXT[language()];

const createdAt = (id) => Number(id) / 4194304 + 1420070400000;
const monthOf = (time) => attempt(() => new Date(time).toLocaleDateString(language(), { month: "short", year: "numeric" })) || String(new Date(time).getFullYear());
const ago = (time) => {
  const days = Math.max(0, Math.floor((Date.now() - time) / DAY)), [today, d, m, y] = text().ago;
  return days < 1 ? today : days < 30 ? d(days) : days < 365 ? m(Math.floor(days / 30)) : y(Math.floor(days / 365));
};
const duration = (sec) => (sec < 60 ? `${Math.max(1, Math.round(sec))} s` : sec < 3600 ? `${Math.round(sec / 60)} min` : `${Math.floor(sec / 3600)} h ${Math.round((sec % 3600) / 60)}`);

// ---- Discord's own requests: it adds the session itself, this plugin never reads the token ----
let HTTP = null;
let globalHold = 0; // the limit for the whole account: nothing is sent before this time
const inBackground = () => attempt(() => valenced.react.ReactNative.AppState.currentState) === "background";
const raw = (method, url, { body, query } = {}) => Promise.resolve().then(() => {
  HTTP = HTTP || valenced.modules.finders.lookupModule(valenced.modules.finders.filters.withProps("HTTP", "getAPIBaseURL"))[0].HTTP;
  const send = method === "del" ? HTTP.del || HTTP.delete : HTTP[method];
  return send.call(HTTP, { url, body, query, rejectWithError: false });
}).catch((e) => {
  // Refusals are rejected too, with the answer in them. The rest is the network.
  if (typeof e?.status === "number" && e.status > 0) return e;
  throw e;
}).then((r) => ({ status: r.status, ok: r.status >= 200 && r.status < 300, body: r.body, header: (name) => attempt(() => (typeof r.headers.get === "function" ? r.headers.get(name) : r.headers[name] ?? r.headers[Object.keys(r.headers).find((key) => key.toLowerCase() === name)])) ?? null }));
const waitOf = (r) => {
  const asked = [r.body?.retry_after, r.header("retry-after")].map(Number).filter((n) => n > 0);
  return Math.ceil((asked.length ? Math.max(...asked) : 1) * 1000);
};
const STOPPED = { stopped: true };
/** A job is what runs: `cancelled` ends it, `fatal` says why Discord won't have more. */
const isOver = (job) => job.cancelled || Boolean(job.fatal);
const check = (r, job) => {
  if (r.status === 401) job.fatal = text().session;
  if (r.body?.captcha_key) job.fatal = text().captcha;
};
/** Ends early when the job stops, so that Stop never waits for a long limit. */
const pause = task(function* (ms, job) {
  const end = Date.now() + ms;
  while (!isOver(job) && Date.now() < end) yield sleep(Math.min(200, end - Date.now()));
});
const request = task(function* (method, url, options, job) {
  for (let tries = 0; tries < 8; tries++) {
    if (globalHold > Date.now()) yield pause(globalHold - Date.now(), job);
    if (isOver(job)) throw STOPPED;
    let r;
    try { r = yield raw(method, url, options); } catch (e) {
      if (tries >= 2) throw new Error(text().lost);
      yield pause(800, job);
      continue;
    }
    check(r, job);
    if (r.status !== 429) return r;
    const wait = waitOf(r) + 400 + Math.random() * 400;
    if (r.body?.global) globalHold = Math.max(globalHold, Date.now() + wait);
    job.wait?.(Date.now() + wait);
    yield pause(wait, job);
  }
  throw new Error(text().failed);
});

// ---- Deleting your messages: at the pace Discord's own headers allow ----
const MAX_INFLIGHT = 3, MAX_GAP = 3000, BLIND_GAP = 800;
/** `hold` is shared by every request of a conversation: one refusal pauses them all. */
const createGate = (hold) => {
  let remaining = 1, limit = 1, resetAt = 0, inflight = 0, lastSend = 0, gap = 0;
  return {
    acquire: task(function* (stopped) {
      while (!stopped()) {
        const now = Date.now(), held = Math.max(hold.until, globalHold);
        if (held > now) { yield sleep(Math.min(100, held - now)); continue; }
        if (remaining <= 0) {
          if (resetAt > now) { yield sleep(Math.min(100, resetAt - now)); continue; }
          if (inflight) { yield sleep(15); continue; }
          remaining = 1;
        }
        if (inflight >= Math.min(MAX_INFLIGHT, Math.max(1, limit))) { yield sleep(15); continue; }
        if (lastSend + gap > now) { yield sleep(Math.min(100, lastSend + gap - now)); continue; }
        remaining--; inflight++; lastSend = now;
        return true;
      }
      return false;
    }),
    release(r) {
      inflight = Math.max(0, inflight - 1);
      if (!r) return;
      const max = Number(r.header("x-ratelimit-limit")), rest = r.header("x-ratelimit-remaining"), after = Number(r.header("x-ratelimit-reset-after"));
      if (max > 0) limit = max;
      if (rest !== null) {
        remaining = Math.max(0, Number(rest) - inflight);
        if (after >= 0) resetAt = Math.max(resetAt, Date.now() + after * 1000 + 25);
      } else { remaining = 0; resetAt = Date.now() + BLIND_GAP; } // nothing to go by: slow, one at a time
    },
    ok() { gap = Math.max(0, gap * 0.995 - 1); },
    refused(wait) { hold.until = Math.max(hold.until, Date.now() + wait + 60 + Math.random() * 120); remaining = 0; gap = Math.min(MAX_GAP, gap * 1.2 + 80); },
  };
};

const me = () => stores().UserStore.getCurrentUser();
const isMine = (message, id) => message.author?.id === id && [0, 19, 20].includes(message.type);
const emojiPath = (emoji) => encodeURIComponent(emoji.id ? `${emoji.name ?? "_"}:${emoji.id}` : emoji.name);
/** Your reactions on other people's messages. The ones on yours go away with them. */
const reactionsOf = (message, id) => (isMine(message, id) ? [] : (message.reactions || []).flatMap((reaction) => [
  ...(reaction.me ? [{ message: message.id, emoji: reaction.emoji }] : []),
  ...(reaction.me_burst ? [{ message: message.id, emoji: reaction.emoji, burst: true }] : []),
]));

/** Reads the whole conversation while the deletion already runs. `unread`: something of yours may still be there. */
const wipe = task(function* (channelId, job, onProgress) {
  const mine = me().id, hold = { until: 0 }, started = Date.now();
  const queue = { message: [], reaction: [] }, found = { message: 0, reaction: 0 }, done = { message: 0, reaction: 0 }, failed = { message: 0, reaction: 0 };
  let reading = true, unread = false, offline = 0, lastReport = 0;
  const lost = () => offline >= 6, stopped = () => isOver(job) || lost();
  const report = (force) => {
    const now = Date.now();
    if (!force && now - lastReport < 200) return;
    lastReport = now;
    const all = done.message + done.reaction, left = found.message + found.reaction - all - failed.message - failed.reaction, rate = all / Math.max(1, (now - started) / 1000);
    onProgress({ deleted: done.message, found: found.message, reading, until: Math.max(hold.until, globalHold), left: !reading && rate > 0 && left > 0 ? left / rate : 0 });
  };
  const read = task(function* () {
    try {
      let before;
      while (!stopped()) {
        if (hold.until > Date.now()) yield pause(hold.until - Date.now(), job);
        const r = yield request("get", `/channels/${channelId}/messages`, { query: { limit: PAGE, ...(before ? { before } : {}) } }, { ...job, get cancelled() { return stopped(); }, set fatal(reason) { job.fatal = reason; }, get fatal() { return job.fatal; }, wait: (until) => { hold.until = Math.max(hold.until, until); } });
        if (r.status === 404) return;
        if (!r.ok) { unread = true; return; }
        const page = r.body;
        const messages = page.filter((m) => isMine(m, mine)), reactions = page.flatMap((m) => reactionsOf(m, mine));
        queue.message.push(...messages.map((m) => m.id)); found.message += messages.length;
        queue.reaction.push(...reactions); found.reaction += reactions.length;
        report();
        if (page.length < PAGE) return;
        before = page[page.length - 1].id;
      }
      unread = true;
    } catch (e) { unread = true; } finally { reading = false; }
  });
  const remove = task(function* (kind, gate, item) {
    const url = kind === "message" ? `/channels/${channelId}/messages/${item}` : `/channels/${channelId}/messages/${item.message}/reactions/${emojiPath(item.emoji)}/@me`;
    let tries = 0;
    while (yield gate.acquire(stopped)) {
      let r;
      try { r = yield raw("del", url, item.burst ? { query: { location: "Message", burst: true } } : {}); } catch (e) {
        gate.release(null);
        // Android cuts the network of an app you left: that isn't a lost connection
        while (inBackground() && !stopped()) yield sleep(1000);
        offline++;
        yield pause(1500, job);
        continue;
      }
      gate.release(r);
      offline = 0;
      check(r, job);
      if (r.ok || r.status === 404) { gate.ok(); done[kind]++; return; }
      if (r.status === 401) return;
      if (r.status === 429) {
        const wait = waitOf(r);
        gate.refused(wait);
        if (r.body?.global) globalHold = Math.max(globalHold, hold.until);
        report(true);
        continue;
      }
      if (r.status >= 500 && ++tries < 3) { yield pause(800 * tries, job); continue; }
      failed[kind]++;
      return;
    }
  });
  const worker = task(function* (kind, gate) {
    while (!stopped()) {
      const item = queue[kind].shift();
      if (item) { yield remove(kind, gate, item); report(); } else if (reading) yield sleep(100); else return;
    }
  });
  const messages = createGate(hold), reactions = createGate(hold);
  yield Promise.all([read(), worker("message", messages), worker("message", messages), worker("message", messages), worker("reaction", reactions), worker("reaction", reactions)]);
  report(true);
  const remaining = found.message - done.message;
  return { deleted: done.message, reactions: done.reaction, unread: unread && !isOver(job), remaining, lost: lost(), complete: !unread && !remaining && !isOver(job) && !lost() };
});

// ---- Your lists ----
const isGone = (user) => /^deleted_user_/i.test(user.username || "");
const nameOf = (user) => user.global_name || user.username;
const cdn = (path) => `https://cdn.discordapp.com/${path}`;
const avatarOf = (user) => (user.avatar ? cdn(`avatars/${user.id}/${user.avatar}.webp?size=80`) : cdn(`embed/avatars/${Math.floor(Number(user.id) / 4194304) % 6}.png`));
const RELATION = { 1: "friend", 2: "blocked", 3: "incoming", 4: "outgoing" };
const buildEntries = (relations, channels, guilds) => {
  const dms = new Map(), related = new Set(), entries = [];
  const lastOf = (channel) => (channel?.last_message_id ? createdAt(channel.last_message_id) : 0);
  channels.forEach((channel) => { if (channel.type === 1 && channel.recipients?.[0]) dms.set(channel.recipients[0].id, channel); });
  const person = (kind, user, since) => {
    const channel = dms.get(user.id), created = createdAt(user.id), last = lastOf(channel);
    entries.push({ key: `user:${user.id}`, kind, id: user.id, user, name: nameOf(user), search: `${user.username} ${user.global_name || ""} ${user.id}`.toLowerCase(), icon: avatarOf(user), created, since: since || last || created, last, channelId: channel?.id || null });
  };
  relations.forEach((r) => {
    if (!RELATION[r.type] || !r.user) return;
    related.add(r.user.id);
    person(RELATION[r.type], r.user, r.since ? Date.parse(r.since) : 0);
  });
  dms.forEach((channel, id) => { if (!related.has(id)) person("dm", channel.recipients[0], 0); });
  channels.filter((channel) => channel.type === 3).forEach((channel) => {
    const people = channel.recipients || [], name = channel.name || people.map(nameOf).join(", ") || "?", created = createdAt(channel.id);
    entries.push({ key: `group:${channel.id}`, kind: "group", id: channel.id, name, search: `${name} ${people.map((u) => u.username).join(" ")} ${channel.id}`.toLowerCase(), icon: channel.icon ? cdn(`channel-icons/${channel.id}/${channel.icon}.webp?size=80`) : null, created, since: created, last: lastOf(channel), channelId: channel.id, named: Boolean(channel.name), members: people.length + 1 });
  });
  guilds.forEach((guild) => {
    const created = createdAt(guild.id);
    entries.push({ key: `server:${guild.id}`, kind: "server", id: guild.id, name: guild.name, search: `${guild.name} ${guild.id}`.toLowerCase(), icon: guild.icon ? cdn(`icons/${guild.id}/${guild.icon}.webp?size=80`) : null, created, since: Number(attempt(() => stores().GuildStore.getGuild(guild.id).joinedAt)) || created, last: 0, owner: Boolean(guild.owner), muted: Boolean(attempt(() => stores().UserGuildSettingsStore.isMuted(guild.id))) });
  });
  return entries;
};
const isRequest = (entry) => entry.kind === "incoming" || entry.kind === "outgoing";
const inKind = (entry, kind) => kind === "all" || entry.kind === kind || (kind === "request" && isRequest(entry));
const older = (time, days) => Date.now() - time > days * DAY;
const FILTERS = {
  gone: (e) => isGone(e.user), quiet: (e) => older(e.last, 182), noavatar: (e) => !e.user.avatar, fresh: (e) => !older(e.created, 30),
  recent: (e) => !older(e.since, 7), long: (e) => older(e.since, 365),
  solo: (e) => e.members === 1, named: (e) => e.named, inactive: (e) => older(e.last, 90), old: (e) => older(e.created, 365),
  owned: (e) => e.owner, muted: (e) => e.muted, unmuted: (e) => !e.muted,
  incoming: (e) => e.kind === "incoming", outgoing: (e) => e.kind === "outgoing",
  empty: (e) => store.counts.get(e.channelId) === 0, mine: (e) => store.counts.get(e.channelId) > 0,
};
const FILTERS_OF = {
  friend: ["gone", "quiet", "noavatar", "fresh", "recent", "long"], dm: ["gone", "quiet", "noavatar", "fresh", "empty", "mine"], group: ["solo", "inactive", "named", "old"],
  server: ["muted", "unmuted", "owned", "old"], request: ["incoming", "outgoing"],
};

// ---- What can be done, and to what ----
const PERSON = ["friend", "dm", "incoming", "outgoing"];
const ACTS = {
  open: { kinds: [...PERSON, "group", "server", "blocked"], need: (e) => e.kind !== "blocked" || e.channelId, icon: "ArrowAngleRightUpIcon" },
  accept: { kinds: ["incoming"], icon: "CheckmarkLargeIcon" },
  mute: { kinds: ["server"], need: (e) => !e.muted, icon: "BellSlashIcon" },
  unmute: { kinds: ["server"], need: (e) => e.muted, icon: "BellIcon" },
  close: { kinds: ["dm", "blocked"], need: (e) => e.channelId, icon: "XSmallIcon" },
  unblock: { kinds: ["blocked"], icon: "UndoIcon" },
  ignore: { kinds: ["incoming"], icon: "XSmallIcon", danger: true },
  cancel: { kinds: ["outgoing"], icon: "UndoIcon", danger: true },
  clean: { kinds: ["friend", "dm", "group", "blocked"], need: (e) => e.kind !== "blocked" || e.channelId, icon: "TrashIcon", danger: true },
  unfriend: { kinds: ["friend"], icon: "UserMinusIcon", danger: true },
  block: { kinds: PERSON, icon: "DenyIcon", danger: true },
  leave: { kinds: ["group", "server"], need: (e) => !e.owner, icon: "DoorExitIcon", danger: true },
};
const can = (entry, act) => ACTS[act].kinds.includes(entry.kind) && (!ACTS[act].need || Boolean(ACTS[act].need(entry)));
/** Once it's done your messages are out of reach, so they have to go before. */
const asksFirst = (act, entries) => act === "unfriend" || act === "block" || (act === "leave" && entries.some((e) => e.kind === "group"));

// ---- One place for everything the screen shows: a job goes on when you leave the page ----
const listeners = new Set();
let storage = null;
const store = { entries: null, error: null, loading: false, job: null, history: [], counts: new Map() };
const update = (changes) => { Object.assign(store, changes); listeners.forEach((listener) => listener()); };
const change = (key, changes) => update({ entries: (store.entries || []).flatMap((e) => (e.key !== key ? [e] : changes ? [{ ...e, ...changes }] : [])) });
const remember = (entry, act, deleted) => {
  const history = [{ id: entry.id, name: entry.name, username: entry.user?.username, icon: entry.icon, kind: entry.kind, act, at: Date.now(), deleted }, ...store.history].slice(0, MAX_HISTORY);
  update({ history });
  attempt(() => storage.set({ history }, true).catch(() => {}));
};

/** `still`: back from a conversation. Opening it can reveal an old date and send the person far down the list, so everyone keeps the date they had. */
const load = task(function* (still) {
  if (store.loading) return;
  update({ loading: true, error: null });
  const job = {}, before = store.job;
  try {
    const answers = yield Promise.all(["relationships", "channels", "guilds"].map((list) => request("get", `/users/@me/${list}`, {}, job)));
    if (!answers.every((r) => r.ok && Array.isArray(r.body))) throw new Error(job.fatal || text().failed);
    // A job that started meanwhile knows better
    if (store.job === before) {
      const dates = new Map(still && store.entries ? store.entries.map((e) => [e.key, e.last]) : []);
      update({ entries: buildEntries(...answers.map((r) => r.body)).map((e) => (dates.has(e.key) ? { ...e, last: dates.get(e.key) } : e)) });
    }
  } catch (e) { update({ error: job.fatal || e?.message || text().failed }); }
  update({ loading: false });
});

const send = task(function* (job, method, url, options, missingIsFine) {
  const r = yield request(method, url, options, job);
  if (r.ok || (missingIsFine && r.status === 404)) return;
  if (job.fatal) throw STOPPED;
  throw new Error(r.body?.message || `${text().failed} (${r.status})`);
});
const closeDM = (job, channelId) => send(job, "del", `/channels/${channelId}`, {}, true);

const goTo = (guildId, channelId) => attempt(() => valenced.modules.finders.lookupModule(valenced.modules.finders.filters.withProps("transitionToGuild"))[0].transitionToGuild(guildId, channelId));
let view = null, resume = null; // what the screen shows, and what to show again after coming back
let unwatch = null;
const stopWatching = () => { unwatch?.(); unwatch = null; };
/**
 * Leaving the conversation with Back, the phone's or the arrow at the top, brings this screen again, the way it was.
 * Swiping the conversation away to pick another one doesn't.
 */
const goToChat = (channelId) => {
  stopWatching();
  const navigation = attempt(() => valenced.modules.finders.lookupModule(valenced.modules.finders.filters.withProps("getRootNavigationRef"))[0].getRootNavigationRef());
  const routes = (state) => (state?.routes || []).flatMap((route) => [route, ...routes(route.state)]);
  const open = () => attempt(() => routes(navigation.getRootState())) || [];
  const before = new Set(open().map((route) => route.key)), left = { ...view, ...view?.place.current };
  let backAt = 0;
  const back = () => { backAt = Date.now(); };
  const { ReactJSXRuntime: runtime, ReactNative: { DeviceEventEmitter } } = valenced.react;
  const arrow = (args, original) => {
    const [type, props, ...rest] = args;
    if ((type?.type || type)?.name !== "PressableNavigatorBackIcon") return original.apply(runtime, args);
    return original.call(runtime, type, { ...props, onPressIn: (...event) => { back(); return props?.onPressIn?.(...event); } }, ...rest);
  };
  const offs = [
    attempt(() => valenced.patcher.instead(runtime, "jsx", arrow)), attempt(() => valenced.patcher.instead(runtime, "jsxs", arrow)),
    attempt(() => { const listener = DeviceEventEmitter.addListener("hardwareBackPress", back); return () => listener.remove(); }),
  ];
  unwatch = () => offs.forEach((off) => attempt(off));
  goTo("@me", channelId);
  if (!attempt(() => navigation.isReady())) { stopWatching(); return; }
  let chat = null;
  const look = () => {
    if (!chat) return;
    const route = open().find(({ key }) => key === chat.key);
    // Still there, under a profile for instance
    if (route) { if (route.params?.channelId !== chat.params?.channelId) stopWatching(); return; }
    chat = null;
    // Discord may hear about Back before this does
    setTimeout(() => {
      if (!unwatch) return;
      stopWatching();
      if (Date.now() - backAt > 1500) return;
      resume = left;
      attempt(() => navigation.navigate("settings", { screen: "zeno.discord-cleaner", initial: false }));
    }, 50);
  };
  offs.push(attempt(() => navigation.addListener("state", look)));
  // Once the change of screen is over
  const timer = setTimeout(() => {
    const route = attempt(() => navigation.getCurrentRoute());
    // A tab that was already there isn't left by going back
    if (route && (!before.has(route.key) || route.params?.channelId === channelId)) chat = route;
    else stopWatching();
  }, 700);
  offs.push(() => clearTimeout(timer));
};
/** Shows the conversation with someone, even one that was just closed. */
const openChat = task(function* (entry) {
  let { channelId } = entry;
  const known = () => channelId && attempt(() => stores().ChannelStore.getChannel(channelId));
  if (entry.kind !== "group" && !known()) {
    const r = yield request("post", "/users/@me/channels", { body: { recipient_id: entry.id } }, {});
    if (!r.ok) throw new Error(r.body?.message || text().failed);
    channelId = r.body.id;
    // Discord's app hears about it a moment later
    for (let i = 0; i < 20 && !known(); i++) yield sleep(100);
  }
  goToChat(channelId);
});

/** One action on one thing. Throws when it couldn't be done. Gives what was deleted on the way. */
const perform = task(function* (job, entry, act, first) {
  const result = { deleted: 0, reactions: 0 }, words = text();
  if (first || act === "clean") {
    let channelId = entry.channelId, opened = false;
    if (!channelId) {
      const r = yield request("post", "/users/@me/channels", { body: { recipient_id: entry.id } }, job);
      if (!r.ok) throw new Error(r.body?.message || words.failed);
      channelId = r.body.id;
      opened = true;
    }
    const wiped = yield wipe(channelId, job, (progress) => { job.progress = progress; update({}); });
    job.progress = null;
    result.deleted = wiped.deleted;
    result.reactions = wiped.reactions;
    job.deleted += wiped.deleted;
    job.reactions += wiped.reactions;
    if (wiped.deleted || wiped.complete) store.counts.delete(channelId);
    if (!wiped.complete) {
      // Going on would put what is left out of reach
      if (wiped.deleted) remember(entry, "clean", wiped.deleted);
      if (opened) yield closeDM({}, channelId).catch(() => {});
      if (isOver(job)) throw STOPPED;
      throw new Error([wiped.unread && words.unread, wiped.remaining > 0 && words.left(wiped.remaining), wiped.lost && words.lost, act !== "clean" && words.untouched].filter(Boolean).join(", "));
    }
    job.wiped = wiped.deleted;
    // A conversation that was only opened to be read is closed again
    if (entry.kind !== "group" && (act === "clean" || opened)) yield closeDM(job, channelId);
    if (act === "clean") {
      if (entry.kind === "group") store.counts.set(channelId, 0);
      change(entry.key, entry.kind === "dm" ? null : entry.kind === "group" ? {} : { channelId: null, last: 0 });
      return result;
    }
    if (opened) entry = { ...entry, channelId: null };
  }
  const relation = `/users/@me/relationships/${entry.id}`, settings = `/users/@me/guilds/${entry.id}/settings`;
  const closeAfter = () => (entry.channelId ? closeDM(job, entry.channelId).then(() => null, () => entry.channelId) : null);
  switch (act) {
    case "unfriend": {
      yield send(job, "del", relation, {}, true);
      const channelId = yield closeAfter();
      change(entry.key, channelId ? { kind: "dm" } : null);
      break;
    }
    case "block": {
      yield send(job, "put", relation, { body: { type: 2 } });
      const channelId = yield closeAfter();
      change(entry.key, { kind: "blocked", channelId, since: Date.now() });
      break;
    }
    case "unblock": case "ignore": case "cancel":
      yield send(job, "del", relation, {}, true);
      change(entry.key, entry.channelId ? { kind: "dm" } : null);
      break;
    case "accept":
      yield send(job, "put", relation, { body: {} });
      change(entry.key, { kind: "friend", since: Date.now() });
      break;
    case "close":
      yield closeDM(job, entry.channelId);
      change(entry.key, entry.kind === "dm" ? null : { channelId: null, last: 0 });
      break;
    case "leave":
      // A group isn't told that you left
      yield entry.kind === "group" ? send(job, "del", `/channels/${entry.id}`, { query: { silent: true } }, true) : send(job, "del", `/users/@me/guilds/${entry.id}`, {}, true);
      change(entry.key, null);
      break;
    case "mute": case "unmute":
      yield send(job, "patch", settings, { body: { muted: act === "mute", mute_config: act === "mute" ? { end_time: null, selected_time_window: -1 } : null } });
      change(entry.key, { muted: act === "mute" });
      break;
  }
  return result;
});

const newJob = (act, total) => {
  const job = { act, total, done: 0, name: "", deleted: 0, reactions: 0, failures: [], cancelled: false, fatal: null, finished: false, progress: null, until: 0 };
  job.wait = (until) => { job.until = until; update({}); };
  update({ job });
  return job;
};
const run = task(function* (act, entries, first) {
  if (store.job && !store.job.finished) return;
  const job = newJob(act, entries.length);
  for (let i = 0; i < entries.length && !isOver(job); i++) {
    // As it is now: the one before may have changed it
    const entry = (store.entries || []).find((e) => e.key === entries[i].key);
    if (!entry || !can(entry, act)) { job.total--; continue; }
    job.name = entry.name;
    job.wiped = 0;
    // To go and see the result, when there is only one conversation
    if (entries.length === 1 && act !== "leave" && (entry.channelId || act === "clean")) job.chat = entry;
    update({});
    try {
      const result = yield perform(job, entry, act, first);
      job.done++;
      remember(entry, act, result.deleted);
    } catch (e) {
      // The messages are gone even if what came next was refused
      if (job.wiped) remember(entry, "clean", job.wiped);
      if (e !== STOPPED) job.failures.push(`${entry.name}: ${e?.message || text().failed}`);
    }
    update({});
    if (i < entries.length - 1) yield pause((act === "clean" ? 300 : act === "mute" || act === "unmute" ? 400 : 900) + Math.random() * 400, job);
  }
  job.finished = true;
  job.progress = null;
  update({});
  if (!listeners.size) attempt(() => valenced.discord.actions.ToastActionCreators.open("discord-cleaner", { text: summaryOf(job), variant: "default", duration: 5000 }));
});
/** One request per conversation, enough to know which ones hold something of yours. */
const count = task(function* () {
  if (store.job && !store.job.finished) return;
  const entries = (store.entries || []).filter((e) => e.kind === "dm" && e.channelId && !store.counts.has(e.channelId)), mine = me().id;
  const job = newJob("count", entries.length), queue = [...entries];
  const worker = task(function* () {
    while (queue.length && !isOver(job)) {
      const entry = queue.shift();
      job.name = entry.name;
      try {
        const r = yield request("get", `/channels/${entry.channelId}/messages`, { query: { limit: PAGE } }, job);
        if (!r.ok) throw new Error(text().failed);
        const found = r.body.filter((m) => isMine(m, mine)).length;
        // None in a full page doesn't mean none further up
        if (found || r.body.length < PAGE) store.counts.set(entry.channelId, found);
        job.done++;
      } catch (e) { if (e !== STOPPED) job.failures.push(`${entry.name}: ${e?.message}`); }
      update({});
    }
  });
  yield Promise.all([worker(), worker(), worker()]);
  job.finished = true;
  update({});
});
const summaryOf = (job) => {
  const words = text();
  return [job.fatal || (job.cancelled ? words.stopped : null), words.summary(job.done, job.total), job.deleted && words.messages(job.deleted), job.reactions && words.reactions(job.reactions), job.failures.length && words.failures(job.failures.length)].filter(Boolean).join(" \u00b7 ");
};

const exportLists = () => {
  const user = me(), of = (kind) => (store.entries || []).filter((e) => inKind(e, kind));
  const people = (kind) => of(kind).map((e) => ({ id: e.id, username: e.user.username, name: e.name, since: new Date(e.since).toISOString(), ...(isRequest(e) ? { direction: e.kind } : {}) }));
  const data = {
    exportedAt: new Date().toISOString(), account: { id: user.id, username: user.username },
    friends: people("friend"), requests: people("request"), blocked: people("blocked"), dms: people("dm"),
    groups: of("group").map((e) => ({ id: e.id, name: e.name, members: e.members })), servers: of("server").map((e) => ({ id: e.id, name: e.name, owner: e.owner })),
  };
  return valenced.react.ReactNative.Share.share({ title: `discord-${user.username}.json`, message: JSON.stringify(data) });
};

// ---- The screen ----
/** The first of Discord's colors that exists, in your theme. */
const color = (names, fallback) => attempt(() => {
  const T = valenced.discord.common.tokens.Tokens.default;
  return T.internal.resolveSemanticColor(stores().ThemeStore.theme, T.colors[names.find((name) => T.colors[name])]);
}) || fallback;
const palette = () => ({
  card: color(["CARD_BACKGROUND_DEFAULT", "BACKGROUND_BASE_LOW", "BACKGROUND_SECONDARY"], "#232428"),
  field: color(["INPUT_BACKGROUND_DEFAULT", "INPUT_BACKGROUND", "BACKGROUND_TERTIARY"], "#121214"),
  line: color(["BORDER_SUBTLE"], "#2F3036"), text: color(["TEXT_DEFAULT", "TEXT_NORMAL"], "#F2F3F5"), muted: color(["TEXT_MUTED"], "#949BA4"),
  red: color(["TEXT_FEEDBACK_CRITICAL"], "#F23F43"), brand: "#5865F2",
});
const iconOf = (name) => attempt(() => valenced.assets.getAssetIdByName(name, "png"));
const ROW = 64;

const subLine = (entry, all) => {
  const words = text(), parts = all ? [words.tag[entry.kind]] : [];
  if (entry.kind === "server") parts.push(entry.owner ? words.owner : null, entry.muted ? words.muted : null, words.created(monthOf(entry.created)));
  else {
    if (entry.kind === "friend" && !all) parts.push(words.friendSince(monthOf(entry.since)));
    if (entry.kind === "group") parts.push(words.members(entry.members));
    if (isRequest(entry) && !all) parts.push(words.tag[entry.kind]);
    if (store.counts.has(entry.channelId)) parts.push(words.mine(store.counts.get(entry.channelId)));
    else if (entry.last) parts.push(entry.kind === "friend" && !all ? ago(entry.last) : words.lastMessage(ago(entry.last)));
    else if (entry.kind === "dm" || entry.kind === "group") parts.push(words.noMessage);
    else parts.push(words.created(monthOf(entry.created)));
  }
  return parts.filter(Boolean).join(" \u00b7 ");
};

let Row = null;
/** Rows only draw again when what they show changes: lists can hold hundreds of them. */
const getRow = (React, RN, h) => Row || (Row = React.memo(({ entry, sub, selected, colors, onToggle, onMore }) => h(RN.View, { style: { height: ROW, flexDirection: "row", alignItems: "center" } },
  h(RN.Pressable, {
    onPress: () => onToggle(entry.key), onLongPress: () => onMore(entry), accessibilityRole: "checkbox", accessibilityState: { checked: selected }, accessibilityLabel: `${entry.name}, ${sub}`,
    android_ripple: { color: colors.line }, style: { flex: 1, height: ROW, flexDirection: "row", alignItems: "center", paddingLeft: 16, gap: 12 },
  },
    h(RN.View, { style: { width: 22, height: 22, borderRadius: 11, borderWidth: 2, borderColor: selected ? colors.brand : colors.muted, backgroundColor: selected ? colors.brand : "transparent", alignItems: "center", justifyContent: "center" } },
      selected ? h(RN.Image, { source: iconOf("CheckmarkSmallBoldIcon"), style: { width: 16, height: 16, tintColor: "#fff" } }) : null),
    h(Picture, { RN, h, entry, colors }),
    h(RN.View, { style: { flex: 1, minWidth: 0 } },
      h(valenced.discord.design.Design.Text, { variant: "text-md/semibold", lineClamp: 1, numberOfLines: 1, style: { color: colors.text } }, entry.name),
      h(valenced.discord.design.Design.Text, { variant: "text-xs/medium", lineClamp: 1, numberOfLines: 1, style: { color: colors.muted } }, sub))),
  h(RN.Pressable, { onPress: () => onMore(entry), accessibilityRole: "button", accessibilityLabel: `${text().more}, ${entry.name}`, style: { width: 52, height: ROW, alignItems: "center", justifyContent: "center" } },
    h(RN.Image, { source: iconOf("MoreHorizontalIcon"), style: { width: 22, height: 22, tintColor: colors.muted } })))));
const Picture = ({ RN, h, entry, colors }) => {
  const style = { width: 40, height: 40, borderRadius: entry.kind === "server" ? 12 : 20, backgroundColor: colors.line };
  return entry.icon ? h(RN.Image, { source: { uri: entry.icon }, style })
    : h(RN.View, { style: { ...style, alignItems: "center", justifyContent: "center" } }, h(valenced.discord.design.Design.Text, { variant: "text-md/semibold", style: { color: colors.muted } }, [...String(entry.name)][0]?.toUpperCase() || "?"));
};

function Settings() {
  const { React, ReactNative: RN } = valenced.react, h = React.createElement;
  const { Text, Button, ActionSheet, ActionSheetRow, AlertModal, AlertActionButton } = valenced.discord.design.Design;
  const { ActionSheetActionCreators: sheets, AlertActionCreators: alerts } = valenced.discord.actions;
  const words = text(), colors = React.useMemo(palette, []);
  const [version, refresh] = React.useReducer((n) => n + 1, 0);
  const [shown] = React.useState(() => resume || { kind: "friend", filter: null, search: "", sort: { by: "last", up: true }, selected: new Set(), x: 0, y: 0 });
  const [kind, setKind] = React.useState(shown.kind);
  const [filter, setFilter] = React.useState(shown.filter);
  const [search, setSearch] = React.useState(shown.search);
  const [sort, setSort] = React.useState(shown.sort);
  // Where the list and the tabs are scrolled to
  const place = React.useRef({ x: shown.x, y: shown.y });
  const listRef = React.useRef(null), placed = React.useRef(!shown.y);
  const [selected, setSelected] = React.useState(shown.selected);

  React.useEffect(() => {
    listeners.add(refresh);
    if (!store.job || store.job.finished) load(Boolean(resume));
    resume = null;
    return () => { listeners.delete(refresh); };
  }, []);

  const { entries, job } = store;
  const running = Boolean(job && !job.finished);
  // Seconds of a limit, counted down
  React.useEffect(() => {
    if (!running) return undefined;
    const timer = setInterval(refresh, 1000);
    return () => clearInterval(timer);
  }, [running]);

  view = { kind, filter, search, sort, selected, place };
  const visible = React.useMemo(() => {
    const query = search.trim().toLowerCase();
    const list = (entries || []).filter((e) => inKind(e, kind) && (!filter || FILTERS[filter](e)) && (!query || e.search.includes(query)));
    const way = sort.up ? 1 : -1;
    return list.sort(sort.by === "name" ? (a, b) => way * a.name.localeCompare(b.name) : (a, b) => way * (a[sort.by] - b[sort.by]) || a.name.localeCompare(b.name));
  }, [entries, kind, filter, search, sort, filter === "empty" || filter === "mine" ? version : 0]);
  const chosen = (entries || []).filter((e) => selected.has(e.key));
  const allChosen = visible.length > 0 && visible.every((e) => selected.has(e.key));

  const go = (next) => { setKind(next); setFilter(null); setSelected(new Set()); };
  const toggle = React.useCallback((key) => setSelected((old) => { const next = new Set(old); if (!next.delete(key)) next.add(key); return next; }), []);

  const showSheet = (key, title, rows) => {
    const row = ({ label, icon, danger, onPress }) => {
      const IconComponent = icon && attempt(() => valenced.utils.discord.lookupGeneratedIconComponent(icon));
      return h(ActionSheetRow, { key: label, label, variant: danger ? "danger" : undefined, icon: IconComponent ? h(ActionSheetRow.Icon, { IconComponent, variant: danger ? "danger" : undefined }) : undefined, onPress: () => { sheets.hideActionSheet(); setTimeout(onPress, 300); } });
    };
    const Sheet = () => h(ActionSheet, null,
      h(RN.View, { style: { paddingHorizontal: 16, paddingTop: 8, paddingBottom: 12 } }, h(Text, { variant: "text-md/semibold", lineClamp: 2, numberOfLines: 2, style: { color: colors.text, textAlign: "center" } }, title)),
      [false, true].map((danger) => rows.filter((r) => Boolean(r.danger) === danger)).filter((group) => group.length).map((group, i) => h(ActionSheetRow.Group, { key: i }, group.map(row))));
    sheets.openLazy(Promise.resolve({ default: Sheet }), `discord-cleaner-${key}`, {});
  };
  const showAlert = (title, content, buttons) => alerts.openAlert("discord-cleaner", h(AlertModal, {
    title, content, actions: h(React.Fragment, null, buttons.map(([label, variant, onPress]) => h(AlertActionButton, { key: label, text: label, variant, onPress }))),
  }));

  const jumpLabel = (e) => words.jump[e.kind] || words.jump.person;
  const jump = (e) => {
    if (e.kind === "server") goTo(e.id);
    else openChat(e).catch((error) => valenced.discord.actions.ToastActionCreators.open("discord-cleaner", { text: error?.message || words.failed, variant: "critical", duration: 4000 }));
  };
  const start = (act, targets, first) => { setSelected(new Set()); run(act, targets, first); };
  const ask = (act, targets) => {
    if (act === "open") {
      jump(targets[0]);
      return;
    }
    const single = targets.length === 1, { danger } = ACTS[act];
    if (single && !danger) { start(act, targets, false); return; }
    const names = targets.slice(0, 6).map((e) => e.name).join(", ") + (targets.length > 6 ? ` ${words.others(targets.length - 6)}` : "");
    const first = asksFirst(act, targets);
    const content = [single ? null : names, act === "clean" ? words.cleanInfo : first ? words.firstInfo : danger ? words.forever : null, targets.length > MANY && act !== "mute" && act !== "unmute" ? words.many : null].filter(Boolean).join("\n\n");
    const label = words.acts[act];
    showAlert(single ? words.askOne(label, targets[0].name) : words.ask(label, targets.every((e) => e.user) ? words.people(targets.length) : words.items(targets.length)), content, first
      ? [[label, "destructive", () => start(act, targets, false)], [words.first, "destructive", () => start(act, targets, true)], [words.cancel, "secondary"]]
      : [[label, danger ? "destructive" : "primary", () => start(act, targets, false)], [words.cancel, "secondary"]]);
  };
  const showActions = (targets, title) => showSheet("actions", title, Object.keys(ACTS)
    .filter((act) => act !== "open" || targets.length === 1)
    .map((act) => ({ act, on: targets.filter((e) => can(e, act)) })).filter(({ on }) => on.length)
    .map(({ act, on }) => ({ label: (act === "open" ? jumpLabel(on[0]) : words.acts[act]) + (targets.length > 1 ? ` (${on.length})` : ""), icon: ACTS[act].icon, danger: ACTS[act].danger, onPress: () => ask(act, on) })));
  // Rows keep the function they were given first
  const latest = React.useRef(null);
  latest.current = (entry) => { if (!store.job || store.job.finished) showActions([entry], entry.name); };
  const onMore = React.useCallback((entry) => latest.current(entry), []);

  const showSort = () => showSheet("sort", words.sort, Object.keys(words.sorts).map((by) => ({
    label: words.sorts[by] + (sort.by === by ? (sort.up ? " \u2191" : " \u2193") : ""), icon: sort.by === by ? "CheckmarkLargeIcon" : undefined,
    onPress: () => setSort({ by, up: sort.by === by ? !sort.up : true }),
  })));
  const showMore = () => showSheet("more", NAME, [
    ...(running ? [] : [{ label: words.refresh, icon: "RefreshIcon", onPress: () => { store.counts.clear(); load(); } }]),
    ...(entries && !running && kind === "dm" ? [{ label: words.count, icon: "ChatIcon", onPress: count }] : []),
    ...(entries ? [{ label: words.exportList, icon: "ShareIcon", onPress: () => { exportLists().catch(() => {}); } }] : []),
    ...(store.history.length ? [{ label: words.clearHistory, icon: "TrashIcon", danger: true, onPress: () => { update({ history: [] }); storage.set({ history: [] }, true).catch(() => {}); } }] : []),
  ]);

  const iconButton = (icon, label, onPress) => h(RN.Pressable, { onPress, accessibilityRole: "button", accessibilityLabel: label, style: { width: 44, height: 44, borderRadius: 22, backgroundColor: colors.card, alignItems: "center", justifyContent: "center" } },
    h(RN.Image, { source: iconOf(icon), style: { width: 20, height: 20, tintColor: colors.text } }));
  const chip = (id, label, active, onPress, small) => h(RN.Pressable, { key: id, onPress, accessibilityRole: "button", accessibilityState: { selected: active }, hitSlop: { top: 6, bottom: 6 }, style: { height: small ? 32 : 38, paddingHorizontal: small ? 12 : 14, borderRadius: 19, justifyContent: "center", backgroundColor: active ? (small ? "transparent" : colors.brand) : small ? "transparent" : colors.card, borderWidth: small ? 1 : 0, borderColor: active ? colors.brand : colors.line } },
    h(Text, { variant: small ? "text-xs/medium" : "text-sm/semibold", style: { color: active && !small ? "#fff" : active ? colors.text : small ? colors.muted : colors.text } }, label));
  const chips = (key, children, more) => h(RN.ScrollView, { ...more, key, horizontal: true, showsHorizontalScrollIndicator: false, keyboardShouldPersistTaps: "handled", style: { flexGrow: 0 }, contentContainerStyle: { paddingHorizontal: 16, gap: 8 } }, children);
  const kinds = Object.keys(words.kinds);
  const [tabsAt] = React.useState({ x: shown.x, y: 0 });
  const sizeOf = (id) => (id === "history" ? store.history.length : (entries || []).filter((e) => inKind(e, id)).length);
  const filters = (FILTERS_OF[kind] || []).filter((id) => filter === id || (entries || []).some((e) => inKind(e, kind) && FILTERS[id](e)));
  const link = (label, onPress) => h(RN.Pressable, { onPress, accessibilityRole: "button", hitSlop: 12 }, h(Text, { variant: "text-sm/semibold", style: { color: colors.brand } }, label));
  const message = (label, button) => h(RN.View, { style: { flex: 1, alignItems: "center", justifyContent: "center", padding: 32, gap: 16 } }, h(Text, { variant: "text-md/medium", style: { color: colors.muted, textAlign: "center" } }, label), button);

  const list = kind === "history"
    ? (store.history.length ? h(RN.FlatList, {
      key: "history", data: store.history, keyExtractor: (item) => `${item.at}-${item.id}`, style: { flex: 1 },
      renderItem: ({ item }) => h(RN.View, { style: { height: ROW, flexDirection: "row", alignItems: "center", paddingHorizontal: 16, gap: 12 } }, h(Picture, { RN, h, entry: item, colors }),
        h(RN.View, { style: { flex: 1, minWidth: 0 } },
          h(Text, { variant: "text-md/semibold", lineClamp: 1, numberOfLines: 1, style: { color: colors.text } }, item.name + (item.username && item.username !== item.name ? ` (@${item.username})` : "")),
          h(Text, { variant: "text-xs/medium", lineClamp: 1, numberOfLines: 1, style: { color: colors.muted } }, [words.done[item.act], ago(item.at), item.deleted ? words.messages(item.deleted) : null].filter(Boolean).join(" \u00b7 "))),
        item.act === "leave" ? null : h(RN.Pressable, { onPress: () => jump({ kind: item.kind, id: item.id, channelId: item.kind === "group" ? item.id : null }), accessibilityRole: "button", accessibilityLabel: jumpLabel(item), hitSlop: 12 },
          h(RN.Image, { source: iconOf("ArrowAngleRightUpIcon"), style: { width: 20, height: 20, tintColor: colors.muted } }))),
    }) : message(words.noHistory))
    : store.error && !entries ? message(store.error, h(Button, { text: words.retry, onPress: () => { load(); } }))
      : !entries ? message(words.loading)
        : visible.length ? h(RN.FlatList, {
          key: "entries", data: visible, extraData: selected, keyExtractor: (e) => e.key, style: { flex: 1 }, keyboardShouldPersistTaps: "handled", getItemLayout: (_, index) => ({ length: ROW, offset: ROW * index, index }),
          ref: listRef, scrollEventThrottle: 16, onScroll: (e) => { if (placed.current) place.current.y = e.nativeEvent.contentOffset.y; },
          // Straight to the rows that were on screen, then to the exact pixel
          initialScrollIndex: shown.y ? Math.min(visible.length - 1, Math.floor(shown.y / ROW)) : undefined,
          onContentSizeChange: () => {
            if (placed.current) return;
            placed.current = true;
            listRef.current?.scrollToOffset({ offset: shown.y, animated: false });
          },
          refreshing: store.loading, onRefresh: running ? undefined : () => { load(); },
          renderItem: ({ item }) => h(getRow(React, RN, h), { entry: item, sub: subLine(item, kind === "all"), selected: selected.has(item.key), colors, onToggle: toggle, onMore }),
        }) : message(words.none);

  let bar = null;
  if (job) {
    const p = job.progress, wait = Math.ceil((Math.max(p?.until || 0, job.until) - Date.now()) / 1000);
    const share = job.total ? (job.done + job.failures.length + (p?.found ? p.deleted / p.found * 0.95 : 0)) / job.total : 1;
    const detail = running ? (wait > 0 ? words.wait(wait) : p ? [words.deleted(p.deleted, p.found), p.reading ? words.reading : p.left ? words.eta(duration(p.left)) : null].filter(Boolean).join(" \u00b7 ") : words.keepOpen) : job.failures.slice(0, 3).join("\n");
    bar = h(RN.View, { style: { gap: 10 } },
      h(RN.View, { style: { flexDirection: "row", alignItems: "center", gap: 12 } },
        h(RN.View, { style: { flex: 1, gap: 2 } },
          h(Text, { variant: "text-md/semibold", lineClamp: running ? 1 : 3, numberOfLines: running ? 1 : 3, style: { color: colors.text } }, running ? `${job.done + job.failures.length}/${job.total} \u00b7 ${job.act === "count" ? words.counting : job.name}` : summaryOf(job)),
          detail ? h(Text, { variant: "text-xs/medium", lineClamp: 6, numberOfLines: 6, style: { color: !running ? colors.red : colors.muted } }, detail) : null),
        !running && job.chat ? h(Button, { size: "sm", variant: "primary", text: jumpLabel(job.chat), onPress: () => { update({ job: null }); jump(job.chat); } }) : null,
        h(Button, { size: "sm", variant: running ? "destructive" : "secondary", disabled: running && job.cancelled, text: running ? (job.cancelled ? words.stopping : words.stop) : words.ok, onPress: () => { if (running) { job.cancelled = true; update({}); } else update({ job: null }); } })),
      h(RN.View, { style: { height: 4, borderRadius: 2, backgroundColor: colors.field, overflow: "hidden" } }, h(RN.View, { style: { height: 4, borderRadius: 2, width: `${Math.round(Math.min(1, share) * 100)}%`, backgroundColor: job.failures.length || job.fatal ? colors.red : colors.brand } })));
  } else if (chosen.length) {
    bar = h(RN.View, { style: { flexDirection: "row", alignItems: "center", gap: 16 } },
      h(Text, { variant: "text-md/semibold", style: { color: colors.text, flex: 1 } }, words.selected(chosen.length)),
      link(words.clear, () => setSelected(new Set())),
      h(Button, { size: "md", text: words.actions, onPress: () => showActions(chosen, chosen.length === 1 ? chosen[0].name : words.selected(chosen.length)) }));
  }

  return h(RN.View, { style: { flex: 1 } },
    h(RN.View, { style: { paddingTop: 12, gap: 12, paddingBottom: 8 } },
      h(RN.View, { style: { flexDirection: "row", gap: 8, paddingHorizontal: 16 } },
        h(RN.TextInput, { value: search, onChangeText: setSearch, placeholder: words.search, placeholderTextColor: colors.muted, accessibilityLabel: words.search, autoCapitalize: "none", autoCorrect: false, returnKeyType: "search", style: { flex: 1, minWidth: 0, height: 44, borderRadius: 22, paddingHorizontal: 16, paddingVertical: 0, backgroundColor: colors.card, color: colors.text, fontSize: 16 } }),
        iconButton("ArrowsUpDownIcon", words.sort, showSort), iconButton("MoreHorizontalIcon", words.more, showMore)),
      chips("kinds", kinds.map((id) => chip(id, sizeOf(id) ? `${words.kinds[id]} ${sizeOf(id)}` : words.kinds[id], kind === id, () => go(id))), { contentOffset: tabsAt, scrollEventThrottle: 16, onScroll: (e) => { place.current.x = e.nativeEvent.contentOffset.x; } }),
      filters.length ? chips(`filters-${kind}`, filters.map((id) => chip(id, words.filters[id], filter === id, () => setFilter(filter === id ? null : id), true))) : null,
      kind !== "history" && visible.length ? h(RN.View, { style: { flexDirection: "row", justifyContent: "space-between", paddingHorizontal: 16, paddingTop: 4 } },
        h(Text, { variant: "text-sm/medium", style: { color: colors.muted } }, visible.every((e) => e.user) ? words.people(visible.length) : words.items(visible.length)),
        running ? null : link(allChosen ? words.clear : words.selectAll, () => setSelected(allChosen ? new Set() : new Set([...selected, ...visible.map((e) => e.key)])))) : null),
    list,
    bar ? h(RN.View, { style: { padding: 16, borderTopWidth: 1, borderTopColor: colors.line, backgroundColor: colors.card } }, bar) : null);
}

exports.default = plugin({
  jsonStorage: { load: true, default: { history: [] } },
  SettingsComponent: Settings,
  start({ cleanup, jsonStorage }) {
    storage = jsonStorage;
    jsonStorage.get().then((saved) => { if (Array.isArray(saved?.history) && !store.history.length) update({ history: saved.history }); }).catch(() => {});
    // Turned off, or another account: nothing goes on, nothing is kept
    const stop = () => { stopWatching(); if (store.job) store.job.cancelled = true; store.counts.clear(); update({ entries: null, job: null }); };
    const { Dispatcher } = valenced.discord.common.flux;
    Dispatcher.subscribe("LOGOUT", stop);
    cleanup(() => { attempt(() => Dispatcher.unsubscribe("LOGOUT", stop)); stop(); });
  },
});

return exports;
})({});
