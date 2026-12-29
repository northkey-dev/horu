# Changelog

Release numbers follow `package.json`. The app, the laptop service and the Chrome extension share one number.

## 1.9.1 (2026-12-29)

- Manga: chapters load again by themselves after a source changed its keys. MangaFire replaces them every day or two; Suwayomi took the refusal for a Cloudflare block (`CloudflareBypassException`) and kept the old keys until it was started again. Horu now restarts it and asks once more, at most once an hour (a real block gives the same error). Only a Suwayomi that Horu started itself is restarted.
- When the source still refuses, the error under the chapter is in plain words.

## 1.9.0 (2026-12-18)

- **Anki follows Learn mode** (*Settings → Cards on the laptop → Anki follows Learn mode*, off by default). Anki on the server holds the schedule of every kanji and JLPT word that has a card there, and Learn mode follows it:
  - Decks: `Horu::Kanji`, `Horu::Wörter::N5`, `Horu::Wörter::N4` (opens with 10 new words a day once N5 is nearly done) and `Horu::Sätze` for the sentence cards, which move there once.
  - A kanji you learned in Learn mode, or a word you have a box for, gets its card as a review card with the interval of its box. The N5 and N4 words come as new cards, 10 a day.
  - A round in Learn mode answers the card in Anki when it is due there (wrong: Again, right: Good, a jump of two boxes: Easy). A review in Anki (on the phone, after it syncs) moves the box, the stamp and the due day in Learn mode: a card Anki holds is asked once, in Anki or in Learn mode, never in both. The Progress numbers come from the same cards.
  - The server syncs with AnkiWeb every 30 minutes and after each round, so AnkiMobile sees the same cards.
- **Mine grammar from a sentence** (inbox item → *Mine grammar from this sentence*). The AI names the patterns in the sentence (up to four, with form, meaning, a short explanation and the JLPT level, or "colloquial" for spoken forms such as 〜ちゃう); a tap on one makes a card in `Horu::Grammatik::Anime` (2 new cards a day). A pattern is one card: when Anki has a card for it already, the sentence is added to it as another example, in whatever deck the card is. The same pattern written as 〜てしまう, ～てしまう or て しまう is the same pattern. New note type `Horu Grammar`.
- **New JLPT words come in order of usefulness**, not alphabetically. A frequency list decides when you imported one (*Settings → Dictionaries*, a Yomitan frequency dictionary, for example the media frequency lists of jiten.moe); without one a rough stand-in does (how common the word's kanji are in newspapers, JMdict's "common" mark, counters and endings last). Anki cannot move a card, so the cards you never answered are made again in the new order, once, and once more when a frequency list is imported. Cards with any review are never touched.
- **Furigana on the back of the word cards** (`Horu Word`): the word is shown with its reading over the kanji (食べる: た over 食). On the front the furigana are hidden so you can still recall the reading; a tap on the word shows them. The note type gets a field `WordFurigana`; the cards made before are filled once, and the templates of the note type follow the code from now on. A new field makes Anki ask for a full sync once (choose *Upload* on the server's Anki).

## 1.8.11 (2026-12-17)

- **Explain the sentence** everywhere: tap a word in a text, pasted text, game text or the inbox, and the whole sentence opens in the same sheet as a manga speech bubble, with translation, grammar note and the words one by one. It replaces the small *Translate sentence* in the word sheet. *Watch* has **Explain this line** under the subtitles, and a word review has the button under its example sentence once the answer is shown.

## 1.8.10 (2026-12-14)

- Manga reader: **Add a frame** in a speech bubble's sheet, for text the recognition missed or joined to another bubble. The frame starts next to the bubble (below it for a line, left of it for a column); drag it around the text and tap *Read*. The new bubble opens with what was read, is kept when the chapter is read again, and a copy saved on the phone gets it too.

## 1.8.9 (2026-12-14)

- Container: the voice module (`MODULES=...,tts`) builds again. It needs a C++ compiler for one Japanese package, which is now installed for that step and removed after. Without the module the Listen buttons on a Horu server stayed silent.

## 1.8.8 (2026-12-14)

- The manga list no longer counts deleted or paused chapters as *preparing*.

## 1.8.7 (2026-12-14)

- Back to the scrolling of 1.8.5: the change in 1.8.6 put the tab bar too high on the iPhone and over the manga reader and the sheets.

## 1.8.6 (2026-12-14)

- The tab bar no longer gets stuck in the middle of the screen while you scroll fast on the iPhone (it then floated over the content). The page now scrolls in a box of its own, the bar outside it.

## 1.8.5 (2026-12-14)

- A read chapter that was deleted (by you, or after the days set in Settings) is no longer downloaded again: Horu also goes by what the source marks as read.

## 1.8.4 (2026-12-14)

- **New-chapter notifications** for manga you are caught up on: read the newest chapter, and Horu sends a notification as soon as the next one is ready to read (tap it to open the chapter). A manga you are still catching up on (chapter 50 of 180) stays quiet when chapter 181 comes out. Caught-up manga are checked every hour instead of every six; no notifications at night, they wait for the morning. *Settings → Laptop → Reminder → New chapters of manga I am caught up on* (on by default).

## 1.8.3 (2026-12-14)

- Japanese text uses a Gothic font (Hiragino Sans on iPhone) instead of Mincho: the thin horizontal strokes made kanji hard to read. Mincho stays only on the red seals.

## 1.8.2 (2026-12-13)

N5/N4 check: **tap the word for its furigana** (on each kanji, okurigana left bare: 踏(ふ)む); tap again to hide them. The next word starts without. Needed the reading? Then the honest answer is *Know it, not the kanji*.

## 1.8.1 (2026-12-13)

**N5/N4 check: *Know it, not the kanji*.** For words you know from listening but cannot read: the word gets status 2 (still underlined in texts) and comes up in the word reviews from tomorrow, written. Its kanji lead a new path in the Kanji tab, **My words** (the kanji of words you know by ear or are learning, the one in the most words first), and a kanji lesson now shows the words of yours that use it (*You know 朝 あさ*). *Undo* in the check leaves nothing behind (an answer is saved when the next one comes). The five kanji paths fit on small phones.

## 1.8.0 (2026-12-13)

**Learn mode: Horu as a learning app of its own.** The seal at the top left switches between two modes on the same data, each with its own tabs: *Anime & Manga* (Watch, Inbox, Read, List) and *Learn* (Today, Kanji, Words, Read, Progress). Settings is in the same menu. A link or notification for a page of the other mode switches by itself.
- **Today:** due reviews first, then new kanji and words up to a daily goal (5 and 10, *Settings → Phone → Learn*), then reading.
- **Kanji:** stroke order of all 2136 jouyou kanji (KanjiVG), animated stroke by stroke, also on every tile of the collection. New kanji from *Easy → hard* (all kanji without a stamp, N5 to N1, the most frequent first), a JLPT level, a school grade or your anime. A lesson goes Watch, Trace, Write from memory, Quiz; every stroke is checked for place, direction and order. Reviews with growing waits (a day up to a year; gold still takes three days); well-known kanji are sometimes written from memory instead.
- **Words:** new words from a JLPT level (N5 to N1), *With my kanji* (words written only with kanji you have stamped) or your anime, graded Again / Hard / Good / Easy. Reviews switch between the card, picking the meaning and picking the word you hear. A word's progress sets its status, so the anime side knows what you learned.
- **N5/N4 check:** Horu counts N5 and N4 words as known for underlining and episode difficulty. *Words → Check what you know* asks them in rounds of 50, *Know it* or *Don't know*; known ones become Known, the others are learned first.
- *Study* is gone: its parts are now Kanji, Words and Progress (old links lead there). The Words drills from your marks are the *My anime* source of the Words tab.

**Texts reader:** tap a word, then *Translate sentence* for the whole sentence it stands in (with the two sentences before as context).

**New seasons:** a push when a sequel of an anime you watched or marked *Seen* gets a full date or starts airing (*Settings → Laptop → Reminder*).

The laptop downloads the stroke order (KanjiVG, CC BY-SA 3.0), the kanji levels (kanji-data, MIT) and the JLPT lists N1 to N3 once at start (`data/dict/strokes.json`, `learn.json`); word progress is kept in `data/word-skill.json`, part of the backup.

## 1.7.1 (2026-11-24)

**Saving on the phone carries on:** *Sync* and *Save on phone* no longer stop when you leave the Manga screen (read a chapter while the rest saves; the progress is there when you return). The screen stays awake while saving, and when the app was hidden and comes back, or the connection dropped, saving continues by itself (three retries, then at the next return). A hidden or locked iPhone app is suspended by iOS and cannot download meanwhile; that cannot be changed from a web app. The laptop is unchanged.

## 1.7.0 (2026-11-24)

**The phone clears chapters far behind your place by itself:** finish chapter 70 and chapters 69 and 70 stay, 1-68 are removed from the phone (also the ones saved by hand). It runs when you finish a chapter and at the start of every Sync, before new chapters are saved, so the phone no longer fills up with read chapters. The laptop is unchanged.

## 1.6.6 (2026-11-18)

**Horu on the computer:** the manga reader takes the keyboard (← next page, → page before, the other way round on the English side; Space / Page Down, Page Up; Esc closes the word sheet or the zoom). README: new part *On the computer too* (tray → *Open Horu* or http://localhost:7317, same inbox, library and place as the phone; what stays per device). Laptop unchanged.

## 1.6.5 (2026-11-18)

Manga reader: **back from the first page lands on the last page of the chapter before**, not on its page 1. Laptop unchanged.

## 1.6.4 (2026-11-18)

Manga reader: **the next chapter starts on page 1.** Moving on at the end of a chapter saved the page you were on (e.g. 18) as the new chapter's place for a moment, before the new chapter had loaded, so it opened there. Laptop unchanged.

## 1.6.3 (2026-11-17)

Manga on a weak connection: **pages no longer hang forever.** With the laptop on the phone's hotspot, Tailscale goes through a relay and a page request now and then stalls without failing. The reader then showed its spinner for good, and *Save on phone* stopped (Kagurabachi ch. 8 at 50 %). Now a page request that gets no data for 15 s is cut and asked again (up to 4 times), in the reader and when saving. Laptop unchanged.

## 1.6.2 (2026-11-17)

Manga reader: **phone sideways = page as wide as the screen.** The page was always fitted whole into the screen, so held sideways (little height, minus the bars) a double-page spread stayed small. Now it fills the width, the bars hide (tap the middle for them), and a drag up or down moves along the page. Page and bars keep clear of the notch. Laptop unchanged.

## 1.6.1 (2026-11-17)

Manga: **no more gaps in the chapter list.** At the end of a chapter the reader opened the next *prepared* one, so with chapters still waiting it jumped ahead (Kagurabachi: from 2 to 8), your place moved there and the chapters in between were never prepared. Now it opens only the chapter right after (*Next chapter not ready yet* otherwise), and chapters passed over before your place (unread, after the first one read) are prepared again.

## 1.6.0 (2026-11-16)

Manga: **carry on a manga read elsewhere.** A small link under *Start reading* (*Already read some? Start at a later chapter*) and, for a manga in the library, *Set my place…* in its Edit mode: type a chapter number, Horu prepares from there. With AniList connected, the chapter after your AniList progress is filled in (only read from AniList). Chapters skipped count as read in the source, not for XP or streak.

## 1.5.2 (2026-11-16)

Manga sources: a kept chapter whose title is only an uploader tag (*Ch. 4 - (1r0n)*) gets the title of its left-out twin (*Ch. 4 - Sorcery and the Enchanted Blade*), also for chapters already in the library.

## 1.5.1 (2026-11-16)

Manga sources: **one entry per chapter**: sources that list a chapter twice (MangaFire: official with a tick, and a fan translation) show the official one only; a place in a left-out twin moves to the kept one, and twins not downloaded leave the chapter list. **Whole volumes** posted as one chapter (*Ch. 0 - Volume 8*) are listed apart and no longer taken for the first chapter by the reading window.

## 1.5.0 (2026-11-16)

**EN in the Japanese manga reader:** with the English edition of the manga in the library, EN at the top shows the English page of the chapter you read in place of the Japanese one.
- Editions pair by themselves through AniList (titles looked up once there is an English manga), or by hand: *English edition* / *Japanese edition* on the manga.
- Chapters match by number (*第12話* ↔ *Chapter 12*, *第3巻* ↔ *Vol. 3*); a chapter not there yet is fetched from the English online source first, then kept for the days read chapters are kept.
- **‹ ›** moves the English page when the editions are a page apart; kept per manga.

## 1.4.0 (2026-11-16)

**English manga** in the Manga screen: **日本語 | English** at the top, each side with its own *Continue*, *Reading*, *Paused*, sources (+), file import and Komga/Kavita import; the side you are on sets the language of what you add.
- English chapters are only read: no text recognition (ready once the pages are there, in their own queue so they never wait behind Japanese text recognition), no speech bubbles, no end-of-chapter screen, pages turn left to right.
- They count for nothing in XP, streak, achievements or *For you*; the limit of manga read at once counts each side on its own.
- **Move to English / Move to 日本語** on a manga; moved to Japanese, its chapters get text recognition.
- *On this phone* and *Storage* moved to the bottom of the Manga screen (they cover both sides).

## 1.3.1 (2026-11-16)

List tab, title sheet: **The manga** / **The anime**: from an anime to its manga and back (the first TV season; light novels left out), the list behind switches to manga or anime with it. *All seasons* no longer scrolls sideways with long titles.

## 1.3.0 (2026-11-16)

List tab, title sheet: **All seasons** of the series (AniList keeps each season as its own title; Horu follows the prequel and sequel links): every season, film and special in order with status and length, tap one to open it, total of episodes below. A **Series** line when the series goes on although the open season is finished (*Still running: … airing now*, *Goes on: … announced for 2027*). Films no longer show "1 episode".

## 1.2.1 (2026-11-16)

List tab, title sheet: **finished or ongoing** (also not out yet, cancelled, on hiatus) and the length: episodes (while airing: how many are out of how many), chapters and volumes of a manga.

## 1.2.0 (2026-11-15)

List tab:
- **Suggestions while typing** in the search: from the first letters on (*frier* → Frieren, *yotsu* → Yotsuba&!), through Kitsu, mapped to AniList titles; AniList fills up. The *Search* button finds partial titles the same way. No light novels among manga.
- **Mangaka** in the title sheet (story and art, with the Japanese name), the original creator for anime; assistants and translators left out.
- **Already watched / Already read:** marks a title as seen: off the list and out of the recommendations, a seed for *For you*, *Completed* on AniList when connected. **Seen** list with *Undo* (deletes the AniList entry Horu made, unless you rated it there).

## 1.1.1 (2026-11-15)

List tab: **Not interested** list (small link at the bottom of *My list* and *For you*) with every title you said no to; *Undo* lets it be recommended again, also on the laptop copy and other devices.

## 1.1.0 (2026-11-15)

**List tab** (new, between Read and Study): what you still want to watch or read, and what to pick next.

- **My list:** anime and manga to watch or read, added by search or with + on any cover. Titles started in Horu or on AniList move to *Already started*.
- **AniList sync both ways:** connected, the list is your AniList Planning list (added here → Planning there, planned there → here, taken off here → deleted there; started or finished on AniList → off the list). Without AniList it is kept on the phone and copied to the laptop (`data/watchlist.json`, daily backup and phone backup).
- **For you:** recommendations from AniList's community recommendations of everything you watched in Horu (weighted by watch time), your manga library, your list and your AniList ratings, tilted to well rated titles and your favourite genres, with the reason on each cover; *Not interested* removes a title for good. Below: the best rated titles in your two favourite genres.
- **Top:** best rated of all time, trending, airing/publishing now, with a genre filter. Japanese titles only, no light novels.
- **Title sheet:** story, genres, *Watch in Horu* (opens Watch with the Jimaku entry chosen), *Find in your sources* (manga search with the Japanese title), whether Jimaku has Japanese subtitles and how many words of episode 1 you already know.

## 1.0.3 (2026-11-11)

Support link: Ko-fi (README badge, repository sponsor button, Settings → About) and a *Support* section in the README.

## 1.0.2 (2026-11-11)

README: trailer link.

## 1.0.1 (2026-11-11)

README: *Known limits* (Netflix on the iPhone, the phone clock, Back Tap needs a running episode, tested devices). Neutral example in the known-words search.

## 1.0.0 (2026-11-11)

First public release.

- **Phone backup:** Settings → Phone → *Backup of this phone* saves marks, sessions, texts, word status, kanji progress, waiting cards and preferences to one file (no keys, no laptop pairing) and restores it by merging.
- **Settings in six tabs** (Phone, Laptop, Cards, Words, Services, About) and a **welcome sheet** on the first start of a phone-only copy.
- **About:** version, licence and the licences of everything Horu is built on (JMdict and KANJIDIC2 notice). `THIRD-PARTY.md` lists them with versions.
- **Subtitles:** YouTube's automatic captions are no longer taken as lines (Whisper listens instead); when no subtitle line is close to what was said (Netflix's translated Japanese track), the heard line is added and preselected.
- Repository: README screenshots, troubleshooting table, full privacy table, issue templates, `SECURITY.md`, `CHANGELOG.md`.

## 0.22 (2026-11-06)

Kanji stamp collection with an in-app quiz (stamps come from the quiz only), chapter end screen with understanding curve, Study tab with Practice, Kanji and Progress.

## 0.16 – 0.21 (2026-11-05/06)

Connection hints, configurable AI fallback chain with an answer log, practice drills, system check ("Check everything"), share and search, tiered backups, cards that wait for an AI, batch cards.

## 0.12 – 0.15 (2026-11-05)

Inbox swipe view and *Edit*, adjusting the frame around a bubble, word sheet on top of the bubble sheet, the reader opens on the page you left, *Listen* with the laptop's neural voice fetched in advance.

## 0.9 – 0.11 (2026-11-04)

Recognise show and episode from any page, start the recording from the phone, security audit (own server names only, ids checked before they reach the disk, all keys masked), Vite 7 and tests on every push, furigana read off the manga page, known dictionary mistakes corrected, voice for cards without sound.

## 0.1 – 0.8 (2026-10/11)

Mark → inbox → Anki card; paper-and-ink design; Chrome extension with audio and subtitles; manga reader with text recognition; phone-only mode with its own episode clock, `.apkg` cards and offline dictionary; word status and Yomitan dictionaries; Raspberry Pi / Docker image; modular installer.
