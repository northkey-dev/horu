import { useEffect, useState } from 'react';
import { api, connectionHint, flushOutbox, lastLaptopVersion } from './lib/api.ts';
import { flash, navigate, useEventTick, usePoll, useRoute } from './lib/hooks.ts';
import { currentSession, pendingPhone, setAnilistToken, syncPhone } from './lib/phone.ts';
import { hasLaptop, laptopBase, parseLaptop, setLaptop } from './lib/laptop.ts';
import { preloadJapanese } from './lib/japanese.ts';
import { learnFromLaptop } from './lib/cards.ts';
import { Icon } from './components/Icon.tsx';
import { Watch } from './screens/Watch.tsx';
import { Inbox } from './screens/Inbox.tsx';
import { History } from './screens/History.tsx';
import { InboxItem } from './screens/InboxItem.tsx';
import { Settings } from './screens/Settings.tsx';
import { Manga } from './screens/Manga.tsx';
import { Texts } from './screens/Texts.tsx';
import { Camera } from './screens/Camera.tsx';
import { List } from './screens/List.tsx';
import { Kanji } from './screens/Kanji.tsx';
import { Words } from './screens/Words.tsx';
import { Insights } from './screens/Insights.tsx';
import { Today } from './screens/Today.tsx';
import { currentMode, HOME, modeOfPage, movedRoute, rememberPlace, setMode, type Mode } from './lib/mode.ts';
import { Welcome, showWelcome } from './components/Welcome.tsx';

// Once per start: the laptop's Anki note type, deck and learner profile, for cards the phone builds itself.
let learned = false;

/** Learn pages that work fully on the phone: no "laptop not reachable" banner there. */
const OFFLINE_FINE = new Set(['today', 'kanji', 'words']);

/** The tab bar of each mode. `also`: other pages under that tab. Settings is in the mode menu. */
const TABS: Record<Mode, { path: string; label: string; icon: string; also?: string[] }[]> = {
  media: [
    { path: 'watch', label: 'Watch', icon: 'watch' },
    { path: 'inbox', label: 'Inbox', icon: 'inbox', also: ['history'] },
    { path: 'manga', label: 'Read', icon: 'book', also: ['texts', 'camera'] },
    { path: 'list', label: 'List', icon: 'bookmark' },
  ],
  learn: [
    { path: 'today', label: 'Today', icon: 'today' },
    { path: 'kanji', label: 'Kanji', icon: 'kanji' },
    { path: 'words', label: 'Words', icon: 'card' },
    { path: 'texts', label: 'Read', icon: 'book', also: ['camera'] },
    { path: 'progress', label: 'Progress', icon: 'chart' },
  ],
};

export function App() {
  const route = useRoute();
  const { data: status, error, refresh } = usePoll(() => api.status(), 2500);

  const [toast, setToast] = useState<string>();
  useEffect(() => {
    let timer: number | undefined;
    const onFlash = (e: Event) => {
      setToast((e as CustomEvent<string>).detail);
      clearTimeout(timer);
      timer = window.setTimeout(() => setToast(undefined), 3500);
    };
    addEventListener('horu-flash', onFlash);
    return () => removeEventListener('horu-flash', onFlash);
  }, []);

  useEffect(() => {
    preloadJapanese();
    if (!location.hash) navigate(HOME[currentMode()]);
  }, []);

  // A page of the other mode (a link, a push, the back button) switches to that mode; old Study addresses move on.
  useEventTick('horu-mode');
  const mode = currentMode();
  useEffect(() => {
    const moved = movedRoute(route);
    if (moved) return location.replace(`#/${moved}`);
    const own = modeOfPage(route[0] ?? '');
    if (own && own !== currentMode()) setMode(own);
    if (route[0] && route[0] !== 'pair' && route[0] !== 'settings') rememberPlace(own ?? currentMode(), location.hash);
  }, [route]);

  // Pairing link from the laptop's QR code: #/pair?laptop=https://name.tailnet.ts.net
  useEffect(() => {
    // Back from AniList's login: #access_token=…&token_type=Bearer
    const token = /^#access_token=([^&]+)/.exec(location.hash)?.[1];
    if (token) {
      setAnilistToken(decodeURIComponent(token));
      void api.saveSettings({ anilistToken: decodeURIComponent(token) }).catch(() => undefined);
      navigate('settings');
      return flash('AniList connected');
    }
    const m = /^#\/pair\?(.*)$/.exec(location.hash);
    if (!m) return;
    const url = parseLaptop(m[1]);
    navigate('settings');
    if (!url) return flash('That link has no laptop address');
    // A link can come from anywhere, and whatever it names would get your marks and keys.
    if (url === laptopBase()) return flash('Laptop connected');
    if (!confirm(`Connect Horu to ${new URL(url).host}?\n\nOnly say yes if you just scanned this code on your own laptop.`)) return;
    setLaptop(url);
    flash('Laptop connected');
  }, [route]);

  useEffect(() => {
    addEventListener('horu-laptop', refresh);
    return () => removeEventListener('horu-laptop', refresh);
  }, [refresh]);

  useEffect(() => {
    if (!status) return;
    void flushOutbox();
    void syncPhone().catch(() => undefined);
    if (!learned) {
      learned = true;
      void Promise.all([api.ankiNoteType(), api.settings()]).then(([info, settings]) => learnFromLaptop(info, settings), () => (learned = false));
    }
  }, [status]);
  useEventTick('horu-phone');
  useEventTick('horu-cards');

  const [page = HOME[mode], arg] = route;
  // One missed check is not "away": over a relayed Tailscale link, or while the phone wakes its VPN, a single
  // poll can fail. Only two misses in a row count.
  const [misses, setMisses] = useState(0);
  useEffect(() => setMisses((m) => (error ? m + 1 : 0)), [error]);
  const offline = misses >= 2;
  const paired = hasLaptop();
  const [welcome, setWelcome] = useState(() => showWelcome() && !hasLaptop() && !/^#\/pair/.test(location.hash));
  const inboxCount = (status?.inboxCount ?? 0) + pendingPhone();

  return (
    <>
      {/* The page scrolls in this box, not the document: iOS sometimes leaves a fixed bar behind while the document
          scrolls fast (the tab bar then floats over the content); a bar outside the scrolling box cannot move. */}
      <div className="scroller">
      <main className="app">
        {offline && paired && page !== 'manga' && page !== 'texts' && page !== 'camera' && !OFFLINE_FINE.has(page) && !(page === 'watch' && currentSession()) && (
          <div className="banner error" style={{ marginTop: 8 }}>
            <b>Laptop not reachable</b>
            {page === 'settings' ? '' : ' · Showing what this phone saved.'}
            {connectionHint() && <div>{connectionHint()}</div>}
            <div className="muted">
              This is the copy saved on the phone (app v{__APP_VERSION__}
              {lastLaptopVersion() && lastLaptopVersion() !== __APP_VERSION__ ? `; the laptop last reported v${lastLaptopVersion()}, so this copy may be outdated` : ''}).
            </div>
            <button onClick={() => refresh()}>Check again</button>
          </div>
        )}
        {status?.aiNote && page !== 'manga' && page !== 'texts' && page !== 'camera' && <div className="banner info">{status.aiNote}</div>}
        {page === 'watch' && <Watch status={status} refreshStatus={refresh} prefill={route.slice(1)} />}
        {page === 'inbox' && !arg && <Inbox />}
        {page === 'history' && <History />}
        {page === 'inbox' && arg && <InboxItem id={arg} />}
        {page === 'manga' && <Manga route={route.slice(1)} online={!offline} />}
        {page === 'texts' && <Texts id={arg} />}
        {page === 'camera' && <Camera />}
        {page === 'list' && <List route={route.slice(1)} />}
        {page === 'today' && <Today />}
        {page === 'kanji' && <Kanji sub={arg} extra={route[2]} />}
        {page === 'words' && <Words sub={arg} extra={route[2]} />}
        {page === 'progress' && <Insights />}
        {page === 'settings' && <Settings status={status} />}
      </main>
      </div>
      {welcome && <Welcome onClose={() => setWelcome(false)} />}
      {toast && <div className="toast top">{toast}</div>}
      <nav className="tabbar">
        <div className="tabbar-inner">
          {TABS[mode].map((t) => {
            const active = page === t.path || !!t.also?.includes(page);
            return (
              <a key={t.path} href={`#/${t.path}`} className={active ? 'active' : ''} aria-current={active ? 'page' : undefined}>
                <Icon name={t.icon} size={25} weight={1.5} />
                {t.label}
                {t.path === 'inbox' && inboxCount > 0 && <span className="badge">{inboxCount}</span>}
              </a>
            );
          })}
        </div>
      </nav>
    </>
  );
}
