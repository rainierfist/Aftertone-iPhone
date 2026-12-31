//! Turns any pasted link into a list of songs.
use crate::model::{Card, Collection, Track};
use crate::{deezer::{self, s}, ytm, Ctx, R};
#[cfg(not(feature = "phone-core"))]
use crate::ytdlp;
use percent_encoding::percent_decode_str;
use serde_json::{json, Value};

/// Path segments and query of a link, plus its host without "www.".
fn split(url: &str) -> (String, Vec<String>, Vec<(String, String)>) {
    let rest = url.split_once("://").map_or(url, |x| x.1);
    let rest = rest.split('#').next().unwrap_or_default();
    let (path, query) = rest.split_once('?').unwrap_or((rest, ""));
    let mut segs = path.split('/').filter(|p| !p.is_empty()).map(|p| percent_decode_str(p).decode_utf8_lossy().into_owned());
    let host = segs.next().unwrap_or_default().trim_start_matches("www.").to_lowercase();
    let query = query.split('&').filter_map(|kv| kv.split_once('=')).map(|(k, v)| (k.into(), v.into())).collect();
    (host, segs.collect(), query)
}

fn one(kind: &str, t: Track) -> Collection {
    Collection { kind: kind.into(), title: t.title.clone(), subtitle: t.artist.clone(), art: t.art.clone(), tracks: vec![t], ..Default::default() }
}

pub async fn open(ctx: &Ctx, url: &str) -> R<Collection> {
    let mut url = url.trim().to_string();
    if let Some(uri) = url.strip_prefix("spotify:") {
        url = format!("https://open.spotify.com/{}", uri.replace(':', "/"));
    }
    if !url.starts_with("http") {
        url = format!("https://{url}");
    }
    if matches!(split(&url).0.as_str(), "spotify.link" | "link.deezer.com" | "deezer.page.link" | "on.soundcloud.com") {
        url = ctx.http.get(&url).send().await.map_err(|e| e.to_string())?.url().to_string();
    }
    let (host, path, query) = split(&url);
    let param = |k: &str| query.iter().find(|(n, _)| n == k).map(|(_, v)| v.clone());
    // Optional locale segments come first ("intl-de", "us", "en"), so read kind and id from the end.
    let kind_at = |kinds: &[&str]| path.iter().position(|p| kinds.contains(&p.as_str()))
        .and_then(|i| Some((path[i].clone(), path.get(i + 1)?.clone())));

    match host.as_str() {
        "open.spotify.com" => {
            let (kind, id) = kind_at(&["track", "album", "playlist", "artist"]).ok_or("That Spotify link has no song, album or playlist in it")?;
            spotify(ctx, &kind, &id).await
        }
        "deezer.com" => {
            let (kind, id) = kind_at(&["track", "album", "playlist"]).ok_or("Paste a link to a song, album or playlist")?;
            let n = id.parse().map_err(|_| "That link is incomplete")?;
            match kind.as_str() {
                "track" => Ok(one("Song", deezer::single(ctx, &id).await?)),
                "album" => deezer::album(ctx, n).await,
                _ => deezer::playlist(ctx, n).await,
            }
        }
        "music.apple.com" => apple(ctx, &url, &path, param("i")).await,
        "youtu.be" | "youtube.com" | "m.youtube.com" | "music.youtube.com" => {
            let video = if host == "youtu.be" { path.first().cloned() }
                else { param("v").or_else(|| kind_at(&["shorts", "live"]).map(|x| x.1)) };
            match video {
                Some(id) => {
                    let t = ytm::radio(ctx, &id).await?.into_iter().find(|t| t.id == format!("yt:{id}"));
                    match t { Some(t) => Ok(one("Song", t)), None => page(&url).await }
                }
                None => page(&url).await,
            }
        }
        _ => page(&url).await,
    }
}

async fn spotify(ctx: &Ctx, kind: &str, id: &str) -> R<Collection> {
    // The embed has the songs, the page itself the description and how many songs there are in all.
    let embed = format!("https://open.spotify.com/embed/{kind}/{id}");
    let (html, about) = futures::join!(text(ctx, &embed), about(ctx, kind, id));
    let html = html?;
    let data = between(&html, "__NEXT_DATA__\" type=\"application/json\">", "</script>").ok_or("Spotify did not return that page")?;
    let v: Value = serde_json::from_str(data).map_err(|e| e.to_string())?;
    let e = &v["props"]["pageProps"]["state"]["data"]["entity"];
    if e.is_null() {
        return Err("Spotify says this link is private or does not exist".into());
    }
    let images = e["visualIdentity"]["image"].as_array();
    let art = images.into_iter().flatten().max_by_key(|i| i["maxHeight"].as_u64()).map(|i| s(&i["url"])).unwrap_or_default();
    let title = s(&e["title"]);
    if kind == "track" {
        let artist = e["artists"].as_array().into_iter().flatten().map(|a| s(&a["name"])).collect::<Vec<_>>().join(", ");
        return Ok(one("Song", Track {
            id: format!("sp:{id}"), title, artist, art, duration: e["duration"].as_f64().unwrap_or(0.0) / 1000.0,
            explicit: e["isExplicit"].as_bool().unwrap_or(false), ..Default::default()
        }));
    }
    let album = kind == "album";
    // The page has the albums and covers of the first songs. The others get theirs when they come into view.
    let known = if kind == "playlist" { on_page(&state(&about, kind, id)) } else { vec![] };
    let mut tracks: Vec<Track> = e["trackList"].as_array().into_iter().flatten().map(|t| Track {
        id: format!("sp:{}", s(&t["uri"]).trim_start_matches("spotify:track:")),
        title: s(&t["title"]),
        artist: s(&t["subtitle"]).replace('\u{a0}', " "),
        album: if album { title.clone() } else { String::new() },
        art: if album { art.clone() } else { String::new() },
        duration: t["duration"].as_f64().unwrap_or(0.0) / 1000.0,
        explicit: t["isExplicit"].as_bool().unwrap_or(false),
        ..Default::default()
    }).collect();
    for t in &mut tracks { if let Some(k) = known.iter().find(|k| k.id == t.id) { t.album = k.album.clone(); t.art = k.art.clone() } }
    let subtitle = s(&e["subtitle"]);
    let mut artist_id = None;
    if album {
        let found = deezer::find_cards(ctx, "artist", vec![(subtitle.clone(), String::new())]).await;
        artist_id = found.first().map(|a| a.id);
        for t in tracks.iter_mut().filter(|t| t.artist == subtitle) { t.artist_id = artist_id }
    }
    let detail = if album { s(&e["releaseDate"]["isoString"]).chars().take(4).collect() } else { meta(&about, "og:description") };
    Ok(Collection {
        kind: if album { "Album".into() } else { "Spotify playlist".into() }, title, subtitle, detail, art, artist_id,
        count: meta(&about, "music:song_count").parse().ok(), tracks, ..Default::default()
    })
}

/// Spotify's page for a link, in the plain form it gives to anything that is not a browser. Empty when it fails.
async fn about(ctx: &Ctx, kind: &str, id: &str) -> String {
    let page = ctx.http.get(format!("https://open.spotify.com/{kind}/{id}")).header("User-Agent", "Aftertone/0.1").send().await;
    match page { Ok(p) => p.text().await.unwrap_or_default(), Err(_) => String::new() }
}

/// The content of a page's `<meta>` tag.
fn meta(html: &str, name: &str) -> String {
    plain(between(html, &format!("=\"{name}\" content=\""), "\"").unwrap_or_default())
}
fn plain(s: &str) -> String {
    s.replace("&quot;", "\"").replace("&#x27;", "'").replace("&#39;", "'").replace("&#34;", "\"").replace("&lt;", "<").replace("&gt;", ">").replace("&amp;", "&")
}

/// What that page is about, as the page itself holds it. Null when it cannot be read.
async fn shown(ctx: &Ctx, kind: &str, id: &str) -> Value {
    state(&about(ctx, kind, id).await, kind, id)
}
fn state(html: &str, kind: &str, id: &str) -> Value {
    use base64::{engine::general_purpose::STANDARD, Engine};
    let data = between(html, "<script id=\"initialState\" type=\"text/plain\">", "</script>").and_then(|d| STANDARD.decode(d.trim()).ok());
    let v: Value = data.and_then(|d| serde_json::from_slice(&d).ok()).unwrap_or_default();
    v["entities"]["items"][format!("spotify:{kind}:{id}")].clone()
}

/// The largest of a picture's sizes.
fn cover(sources: &Value) -> String {
    let url = sources.as_array().into_iter().flatten().max_by_key(|i| i["width"].as_u64().or(i["maxWidth"].as_u64())).map(|i| s(&i["url"])).unwrap_or_default();
    // The same cover id has a 640 px version.
    url.split_once("/image/ab67616d00001e02").map(|(_, id)| format!("https://i.scdn.co/image/ab67616d0000b273{id}")).unwrap_or(url)
}
fn rows(v: &Value) -> impl Iterator<Item = &Value> { v["items"].as_array().into_iter().flatten() }
fn names<'a>(list: impl Iterator<Item = &'a Value>) -> String { list.map(s).collect::<Vec<_>>().join(", ") }

/// The songs of one of Spotify's public charts, in its order, with their covers. Empty when it does not answer.
pub async fn spotify_chart(ctx: &Ctx, id: &str) -> Vec<Track> {
    on_page(&shown(ctx, "playlist", id).await)
}
fn on_page(list: &Value) -> Vec<Track> {
    rows(&list["content"]).filter_map(|row| {
        let (t, about) = (&row["itemV3"]["data"], &row["itemV3"]["data"]["identityTrait"]);
        Some(Track {
            id: format!("sp:{}", t["uri"].as_str()?.strip_prefix("spotify:track:")?), title: s(&about["name"]),
            artist: names(rows(&about["contributors"]).map(|a| &a["name"])), album: s(&about["contentHierarchyParent"]["identityTrait"]["name"]),
            art: cover(&t["visualIdentityTrait"]["squareCoverImage"]["image"]["data"]["sources"]),
            duration: t["consumptionExperienceTrait"]["duration"]["seconds"].as_f64().unwrap_or(0.0),
            explicit: t["consumptionExperienceTrait"]["contentRatings"].to_string().contains("EXPLICIT"), ..Default::default()
        })
    }).collect()
}

/// What Spotify shows everyone about an artist: followers, listeners, and the most played songs, put before the rest of
/// `tracks`, their popular songs elsewhere. `known` is their id there. Without it one of the songs leads to them, which
/// takes a while. An artist none of whose songs is among `tracks` is somebody else of that name. Null when not found.
pub async fn spotify_artist(ctx: &Ctx, name: &str, known: Option<&str>, tracks: Vec<Track>) -> R<Value> {
    let bare = |t: &str| crate::matching::clean_title(t).to_lowercase().chars().filter(|c| c.is_alphanumeric()).collect::<String>();
    let theirs = |a: &Value| rows(&a["discography"]["topTracks"]).any(|x| tracks.iter().any(|t| bare(&t.title) == bare(&s(&x["track"]["name"]))));
    let mut a = match known { Some(id) => shown(ctx, "artist", id).await, None => Value::Null };
    if !theirs(&a) {
        a = Value::Null;
        let ask: Vec<Value> = tracks.iter().take(3).map(|t| json!({ "artist_name": name, "release_name": "", "track_name": crate::matching::clean_title(&t.title) })).collect();
        let found = spotify_ids(ctx, &ask).await?;
        for song in found.as_array().into_iter().flatten().filter_map(|x| x["spotify_track_ids"][0].as_str()) {
            let t = shown(ctx, "track", song).await;
            let who = rows(&t["firstArtist"]).chain(rows(&t["otherArtists"])).find(|x| s(&x["profile"]["name"]).to_lowercase() == name.trim().to_lowercase());
            let Some(id) = who.and_then(|x| x["uri"].as_str()?.strip_prefix("spotify:artist:")) else { continue };
            a = shown(ctx, "artist", id).await;
            if theirs(&a) { break }
            a = Value::Null;
        }
    }
    if a.is_null() { return Ok(Value::Null) }

    let top = futures::future::join_all(rows(&a["discography"]["topTracks"]).map(|x| {
        let (x, tracks) = (&x["track"], &tracks);
        async move {
            let plays = x["playcount"].as_str().and_then(|n| n.parse::<u64>().ok()).unwrap_or(0);
            let (album, page) = (s(&x["albumOfTrack"]["name"]), s(&x["albumOfTrack"]["uri"]).replace("spotify:album:", ""));
            let art = cover(&x["albumOfTrack"]["coverArt"]["sources"]);
            if let Some(t) = tracks.iter().find(|t| bare(&t.title) == bare(&s(&x["name"]))) {
                let mut t = t.clone();
                released(&mut t, &album, &page, art);
                return (t, plays);
            }
            let t = Track {
                id: s(&x["uri"]).replace("spotify:track:", "sp:"), title: s(&x["name"]), artist: names(rows(&x["artists"]).map(|a| &a["profile"]["name"])),
                album: album.clone(), art: art.clone(),
                explicit: x["contentRatingV2"].to_string().contains("EXPLICIT"), ..Default::default()
            };
            let mut t = deezer::lookup(ctx, &t).await.unwrap_or(t);
            released(&mut t, &album, &page, art);
            (t, plays)
        }
    }));
    let kin: Vec<_> = rows(&a["relatedContent"]["relatedArtists"]).map(|x| (s(&x["profile"]["name"]), s(&x["uri"]).replace("spotify:artist:", ""))).collect();
    let (top, related) = futures::join!(top, deezer::find_cards(ctx, "artist", kin.iter().map(|k| (k.0.clone(), String::new())).collect()));
    let mut story = String::new();
    let mut tag = false;
    for c in s(&a["profile"]["biography"]["text"]).chars() {
        match c { '<' => tag = true, '>' if tag => tag = false, _ if !tag => story.push(c), _ => {} }
    }
    let plays: serde_json::Map<String, Value> = top.iter().filter(|x| x.1 > 0).map(|(t, n)| (t.id.clone(), json!(n))).collect();
    let mut songs: Vec<Track> = top.into_iter().map(|x| x.0).collect();
    for t in tracks { if !songs.iter().any(|x| x.id == t.id || bare(&x.title) == bare(&t.title)) { songs.push(t) } }
    Ok(json!({
        "id": s(&a["uri"]).replace("spotify:artist:", ""), "followers": a["stats"]["followers"], "listeners": a["stats"]["monthlyListeners"],
        "tracks": songs, "plays": plays, "story": plain(&story), "photo": cover(&a["visuals"]["avatarImage"]["sources"]),
        "releases": rows(&a["discography"]["popularReleasesAlbums"]).map(|x| s(&x["name"])).collect::<Vec<_>>(),
        "related": related, "kin": kin,
    }))
}

async fn spotify_ids(ctx: &Ctx, ask: &[Value]) -> R<Value> {
    ctx.http.post("https://labs.api.listenbrainz.org/spotify-id-from-metadata/json").json(ask)
        .timeout(std::time::Duration::from_secs(15)).send().await.map_err(|e| e.to_string())?.json().await.map_err(|e| e.to_string())
}

/// How Spotify and Apple show the cover of an album, best first. `title` is one of its songs, if known.
pub async fn full_covers(ctx: &Ctx, artist: &str, album: &str, title: &str) -> R<Vec<String>> {
    let bare = |t: &str| t.to_lowercase().chars().filter(|c| c.is_alphanumeric()).collect::<String>();
    let same = |t: &str, u: &str| { let (a, b) = (bare(t), bare(u)); !a.is_empty() && !b.is_empty() && (a.starts_with(&b) || b.starts_with(&a)) };
    let lead = artist.split([',', '&']).next().unwrap_or(artist).trim();
    let mut out = vec![];
    if !title.is_empty() {
        let found = spotify_ids(ctx, &[json!({ "artist_name": lead, "release_name": album, "track_name": crate::matching::clean_title(title) })]).await.unwrap_or_default();
        for id in found[0]["spotify_track_ids"].as_array().into_iter().flatten().filter_map(Value::as_str).take(3) {
            let on = &shown(ctx, "track", id).await["albumOfTrack"];
            if same(&s(&on["name"]), album) { out.push(cover(&on["coverArt"]["sources"])); break }
        }
    }
    for country in ["us", "id"] {
        let v: Value = ctx.http.get("https://itunes.apple.com/search").query(&[("entity", "album"), ("limit", "10"), ("country", country), ("term", &format!("{lead} {album}"))])
            .send().await.map_err(|e| e.to_string())?.json().await.map_err(|e| e.to_string())?;
        let fits = |a: &&Value| same(&s(&a["collectionName"]), album) && same(&s(&a["artistName"]), lead);
        out.extend(v["results"].as_array().into_iter().flatten().filter(fits).take(2).map(|a| s(&a["artworkUrl100"]).replace("100x100bb", "1000x1000bb")));
        if !out.is_empty() { break }
    }
    out.retain(|u| !u.is_empty());
    Ok(out)
}

/// A playlist that Spotify's search or a page there names.
#[derive(serde::Deserialize)]
pub struct Found { id: String, title: String }

/// A script for Spotify's search page. It answers with what was found for `query`, playlists or songs, or with none
/// while the page is still busy: it is asked again until they are there. What an earlier search left on the page does
/// not count. Spotify's server leaves out entries at random, at times nearly all of them. When few came and the same is
/// asked once more, the search is made anew, told apart by blanks at its end, and all that came is put together.
/// A search that was cut short may still arrive once the next has begun. Songs come under the words they were searched
/// by. Playlists do not, so after such a one the first must bear one of the new words, or stay for a moment.
pub fn finder(query: &str, songs: bool) -> String {
    format!("((q, songs) => {{
        const kind = songs ? 'tracks' : 'playlists', enough = songs ? 13 : 24, now = performance.now()
        const links = [...document.querySelectorAll(songs ? '[data-testid=\"tracklist-row\"] a[href^=\"/track/\"]' : 'a[href^=\"/playlist/\"]')], at = a => a.getAttribute('href')
        const go = turn => {{
            Object.assign(window, {{ turn, since: now, given: false }})
            const words = q + ' '.repeat(turn)
            if (decodeURIComponent(location.pathname).endsWith('/search/' + words + '/' + kind)) return
            for (const a of links) a.old = at(a)
            history.pushState(null, '', '/search/' + encodeURIComponent(words) + '/' + kind)
            dispatchEvent(new PopStateEvent('popstate', {{ state: null }}))
        }}
        const song = a => {{
            const row = a.closest('[data-testid=\"tracklist-row\"]'), album = row.querySelector('a[href^=\"/album/\"]')
            const by = [...row.querySelectorAll('a[href^=\"/artist/\"]')].map(x => [x.textContent, at(x).slice(8, 30)])
            return {{ by, album: album?.textContent ?? '', album_id: album ? at(album).slice(7, 29) : '', length: [...row.querySelectorAll('div')].findLast(x => /^\\d+(:\\d\\d)+$/.test(x.textContent))?.textContent ?? '',
                explicit: !!row.querySelector('[aria-label=\"Explicit\"], [title=\"Explicit\"]') }}
        }}
        const words = q.toLowerCase().split(/\\s+/), bare = t => t.toLowerCase().replace(/[^\\p{{L}}\\p{{N}}]+/gu, ''), label = a => a.closest('[role=\"grid\"]')?.getAttribute('aria-label')
        if (window.asked !== kind + q) {{ Object.assign(window, {{ cut: window.asked && !given ? window.words : null, words, asked: kind + q, pool: new Map() }}); go(0) }}
        else if (given && pool.size < enough && turn < 4) go(turn + 1)
        const mine = a => songs ? !label(a) || bare(label(a))[/^en/.test(document.documentElement.lang) ? 'endsWith' : 'includes'](bare(q))
            : words.some(w => !cut.includes(w) && a.textContent.toLowerCase().includes(w))
        let fresh = links.filter(a => a.old !== at(a))
        if (songs) fresh = fresh.filter(mine)
        else if (cut && fresh.length) {{
            if (window.head !== at(fresh[0])) Object.assign(window, {{ head: at(fresh[0]), came: now }})
            if (fresh.some(mine) || now - came > 1200) window.cut = null
            else fresh = []
        }}
        const had = pool.size
        for (const a of fresh) pool.set(at(a).split('/')[2].slice(0, 22), {{ title: a.textContent, ...songs && song(a) }})
        if (pool.size > had) window.since = now
        const waited = now - since > (fresh.length ? 300 : 4000)
        if (pool.size >= enough || pool.size && waited) {{ window.given = true; return [...pool].map(([id, x]) => ({{ id, ...x }})) }}
        if (waited && turn < 4) go(turn + 1)
        return []
    }})({}, {songs})", Value::from(query))
}

/// A song as Spotify's search lists it.
#[derive(serde::Deserialize, Clone, Default)]
#[serde(default)]
pub struct Row { id: String, title: String, by: Vec<(String, String)>, album: String, album_id: String, length: String, explicit: bool }

/// `t` as Spotify has it released, with its cover when there is one. The catalogue's own entry of the same album stays;
/// else the album and its page are Spotify's.
fn released(t: &mut Track, album: &str, id: &str, art: String) {
    let bare = |t: &str| crate::matching::clean_title(t).to_lowercase();
    if !art.is_empty() { t.art = art }
    if album.is_empty() || (t.album_id.is_some() && bare(&t.album) == bare(album)) { return }
    t.album = album.into();
    t.album_id = None;
    t.album_url = Some(format!("https://open.spotify.com/album/{id}"));
}

/// The songs of a search as they are officially released: in Spotify's order, with its album, cover and artists, each
/// once. `tracks`, found elsewhere, lend them their catalogue entry or recording, and those Spotify did not name follow.
pub async fn spotify_songs(ctx: &Ctx, query: &str, rows: Vec<Row>, tracks: Vec<Track>) -> Value {
    let (all, lead) = (&tracks, |t: &Track| t.artist.split([',', '&']).next().unwrap_or_default().trim().to_lowercase());
    let people: serde_json::Map<String, Value> = rows.iter().flat_map(|r| &r.by).map(|(name, id)| (name.clone(), json!(id))).collect();
    let mut once: Vec<Row> = vec![];
    for r in rows {
        let same = |o: &Row| crate::matching::same_song(&wanted(o), &wanted(&r));
        if r.id.len() == 22 && !r.by.is_empty() && !once.iter().any(same) { once.push(r) }
    }
    let songs = futures::future::join_all(once.into_iter().map(|r| async move {
        let want = wanted(&r);
        let known = all.iter().map(|t| (crate::matching::score(&want, &t.title, &t.artist, t.duration), t))
            .filter(|(sc, t)| *sc > 0.8 && (t.duration == 0.0 || (t.duration - want.duration).abs() <= 3.0)).max_by(|a, b| a.0.total_cmp(&b.0)).map(|x| x.1);
        let mut t = known.cloned().unwrap_or(Track { duration: want.duration, ..Default::default() });
        if t.id.is_empty() { t.id = format!("sp:{}", r.id) }
        (t.title, t.artist, t.explicit) = (want.title.clone(), want.artist.clone(), r.explicit);
        t.artist_id = t.artist_id.or_else(|| all.iter().find(|k| k.artist_id.is_some() && lead(k) == lead(&want)).and_then(|k| k.artist_id));
        let mut now = t.clone();
        released(&mut now, &r.album, &r.album_id, String::new());
        if now.album_url.is_some() || now.art.is_empty() { now.art = spotify_art(ctx, &r.id).await.ok().filter(|a| !a.is_empty()).unwrap_or(t.art) }
        now
    })).await;
    let rest: Vec<Track> = tracks.iter().filter(|t| !songs.iter().any(|x| x.id == t.id || crate::matching::same_song(x, t))).cloned().collect();
    let mut seen = std::collections::HashSet::new();
    let songs = songs.into_iter().chain(rest).filter(|t| seen.insert(t.id.clone())).collect();
    json!({ "tracks": crate::matching::copies_last(songs, query), "people": people })
}
/// One song as it is officially released, by what Spotify's search found for it. None when that has another recording.
pub async fn spotify_release(ctx: &Ctx, track: &Track, rows: Vec<Row>) -> Option<Track> {
    let same = |r: &&Row| {
        let want = wanted(r);
        r.id.len() == 22 && crate::matching::score(&want, &track.title, &track.artist, track.duration) > 0.8 && (track.duration == 0.0 || (track.duration - want.duration).abs() <= 4.0)
    };
    let r = rows.iter().find(same)?;
    let mut now = track.clone();
    released(&mut now, &r.album, &r.album_id, String::new());
    if now.album != track.album || now.art.is_empty() { now.art = spotify_art(ctx, &r.id).await.ok().filter(|a| !a.is_empty()).unwrap_or(now.art) }
    Some(now)
}
fn wanted(r: &Row) -> Track {
    let length = r.length.split(':').filter_map(|n| n.parse::<f64>().ok()).fold(0.0, |all, n| all * 60.0 + n);
    Track { title: r.title.clone(), artist: r.by.iter().map(|b| b.0.as_str()).collect::<Vec<_>>().join(", "), duration: length, ..Default::default() }
}

/// The playlists Spotify's page about an artist shows: those with their songs, and the artist's own.
/// Its lists for other countries are left out.
pub async fn spotify_around(ctx: &Ctx, artist: &str) -> Vec<Card> {
    let a = shown(ctx, "artist", artist).await;
    let abroad = |name: &str| name.to_lowercase().contains("deutsch") || name.contains("0er ");
    let found = rows(&a["relatedContent"]["featuringV2"]).take(12).chain(rows(&a["profile"]["playlistsV2"]).take(10)).filter_map(|x| {
        let id = x["data"]["uri"].as_str()?.strip_prefix("spotify:playlist:")?;
        Some(Found { id: id.into(), title: s(&x["data"]["name"]) }).filter(|f| !abroad(&f.title))
    }).collect();
    spotify_lists(ctx, found).await
}

/// Public playlists as cards: Spotify's own first, then everyone's, each by how many people saved them.
pub async fn spotify_lists(ctx: &Ctx, found: Vec<Found>) -> Vec<Card> {
    let mut seen = std::collections::HashSet::new();
    let found = found.into_iter().filter(|f| f.id.len() == 22 && f.id.bytes().all(|b| b.is_ascii_alphanumeric()) && seen.insert(f.id.clone())).take(40);
    let mut cards = futures::future::join_all(found.map(|f| async move {
        let url = format!("https://open.spotify.com/playlist/{}", f.id);
        let head = head(ctx, &url).await;
        let (by, saves) = made(&head);
        Card {
            kind: "link", title: Some(meta(&head, "og:title")).filter(|t| !t.is_empty()).unwrap_or(f.title), subtitle: format!("By {by}"),
            art: meta(&head, "og:image"), saves: Some(saves), official: head.contains("href=\"/user/spotify\""), url: Some(url), ..Default::default()
        }
    })).await;
    cards.retain(|c| !c.art.is_empty()); // private by now, or it did not answer
    cards.sort_by_key(|c| (!c.official, std::cmp::Reverse(c.saves)));
    cards
}

/// The beginning of a playlist's page, up to who made it and how many saved it. The songs that follow are not fetched.
async fn head(ctx: &Ctx, url: &str) -> String {
    let mut text = vec![];
    if let Ok(mut page) = ctx.http.get(url).header("User-Agent", "Aftertone/0.1").send().await {
        while let Ok(Some(part)) = page.chunk().await {
            let from = text.len().saturating_sub(40);
            text.extend_from_slice(&part);
            if text[from..].windows(END.len()).any(|w| w == END) { break }
        }
    }
    String::from_utf8_lossy(&text).into_owned()
}
const END: &[u8] = b"data-testid=\"add-button\"";

/// Who made a playlist and how many saved it, from the top of its page.
fn made(head: &str) -> (String, u64) {
    let top = head.split_once("data-testid=\"entity-owner\"").map_or("", |x| x.1);
    let by = between(top, "href=\"/user/", "</a>").and_then(|a| a.split_once('>')).map(|a| plain(a.1)).unwrap_or_default();
    let saves = between(top, "data-testid=\"playlist-metadata\"", "</div>").and_then(|x| x.split_once(" save")?.0.rsplit_once('>'))
        .map(|x| x.1.replace(',', ""));
    (by, saves.and_then(|n| n.parse().ok()).unwrap_or(0))
}

/// The artist's photo on Apple Music, by exact name. Empty when there is none; the page then shows an album cover.
pub async fn apple_portrait(ctx: &Ctx, name: &str) -> R<String> {
    let v: Value = ctx.http.get("https://itunes.apple.com/search").query(&[("entity", "musicArtist"), ("limit", "5"), ("term", name)])
        .send().await.map_err(|e| e.to_string())?.json().await.map_err(|e| e.to_string())?;
    let page = v["results"].as_array().into_iter().flatten()
        .find(|a| s(&a["artistName"]).to_lowercase() == name.trim().to_lowercase()).map(|a| s(&a["artistLinkUrl"]));
    let Some(page) = page else { return Ok(String::new()) };
    let image = meta(&text(ctx, &page).await?, "og:image");
    // The page offers a round cut-out; the same picture also comes whole.
    Ok(image.rsplit_once('/').filter(|(p, _)| p.contains("/image/thumb/AMCArtistImages")).map(|(p, _)| format!("{p}/1000x1000bb.jpg")).unwrap_or_default())
}

/// What Indonesia plays most right now: "songs" or "albums", as (Apple id, name, artist).
pub async fn indonesia(ctx: &Ctx, kind: &str) -> R<Vec<(String, String, String)>> {
    let v: Value = ctx.http.get(format!("https://rss.applemarketingtools.com/api/v2/id/music/most-played/25/{kind}.json"))
        .send().await.map_err(|e| e.to_string())?.json().await.map_err(|e| e.to_string())?;
    Ok(v["feed"]["results"].as_array().into_iter().flatten().map(|r| (s(&r["id"]), s(&r["name"]), s(&r["artistName"]))).collect())
}

/// The songs with these ids (separated by commas), with album, cover and length.
pub async fn apple_songs(ctx: &Ctx, ids: &str, country: &str) -> R<(Vec<Track>, Vec<Value>)> {
    let v: Value = ctx.http.get("https://itunes.apple.com/lookup").query(&[("id", ids), ("entity", "song"), ("country", country), ("limit", "200")])
        .send().await.map_err(|e| e.to_string())?.json().await.map_err(|e| e.to_string())?;
    let rows = v["results"].as_array().cloned().unwrap_or_default();
    let tracks = rows.iter().filter(|r| r["kind"] == "song").map(|r| Track {
        id: format!("ap:{}", r["trackId"]), title: s(&r["trackName"]), artist: s(&r["artistName"]),
        album: s(&r["collectionName"]), art: s(&r["artworkUrl100"]).replace("100x100bb", "1000x1000bb"),
        duration: r["trackTimeMillis"].as_f64().unwrap_or(0.0) / 1000.0, explicit: r["trackExplicitness"] == "explicit", ..Default::default()
    }).collect();
    Ok((tracks, rows))
}

async fn apple(ctx: &Ctx, url: &str, path: &[String], song: Option<String>) -> R<Collection> {
    let country = path.first().filter(|p| p.len() == 2).cloned().unwrap_or("us".into());
    let last = path.last().cloned().unwrap_or_default();
    if !path.iter().any(|p| p == "playlist") {
        let id = song.clone().unwrap_or(last);
        let (tracks, rows) = apple_songs(ctx, &id, &country).await?;
        let first = tracks.first().cloned().ok_or("Apple Music has no songs at that link")?;
        if song.is_some() || path.iter().any(|p| p == "song") {
            return Ok(one("Song", first));
        }
        return Ok(Collection { kind: "Apple Music album".into(), title: first.album, subtitle: s(&rows[0]["artistName"]), art: first.art, tracks, ..Default::default() });
    }
    let html = text(ctx, url).await?;
    let data = between(&html, "id=\"serialized-server-data\">", "</script>").ok_or("Apple Music did not return that playlist")?;
    let v: Value = serde_json::from_str(data).map_err(|e| e.to_string())?;
    let mut lists = vec![];
    ytm::find_all(&v, "items", &mut lists);
    let rows = lists.into_iter().filter_map(Value::as_array)
        .find(|a| a.first().is_some_and(|r| r["artistName"].is_string() && r["duration"].is_number()))
        .ok_or("Apple Music has no songs at that link")?;
    let art = |r: &Value| s(&r["artwork"]["dictionary"]["url"]).replace("{w}x{h}", "1000x1000").replace("{c}", "bb").replace("{f}", "jpg");
    let tracks: Vec<Track> = rows.iter().map(|r| Track {
        id: format!("ap:{}", s(&r["contentDescriptor"]["identifiers"]["storeAdamID"])), title: s(&r["title"]),
        artist: s(&r["artistName"]), album: s(&r["tertiaryLinks"][0]["title"]), art: art(r),
        duration: r["duration"].as_f64().unwrap_or(0.0) / 1000.0, ..Default::default()
    }).collect();
    let title = between(&html, "<title>", "</title>").unwrap_or("Playlist").trim_start_matches('\u{200e}')
        .split(" - ").next().unwrap_or_default().replace("&amp;", "&");
    let mut heads = vec![];
    ytm::find_all(&v, "items", &mut heads);
    let head = heads.into_iter().filter_map(|i| i.get(0)).find(|i| i["trackCount"].is_number() && i["artwork"].is_object()).unwrap_or(&Value::Null);
    let cover = Some(art(head)).filter(|a| !a.is_empty()).unwrap_or_else(|| tracks[0].art.clone());
    Ok(Collection {
        kind: "Apple Music playlist".into(), title, subtitle: s(&head["subtitleLinks"][0]["title"]),
        detail: s(&head["modalPresentationDescriptor"]["paragraphText"]), art: cover, count: head["trackCount"].as_u64(), tracks, ..Default::default()
    })
}

/// Anything else yt-dlp understands: YouTube playlists, SoundCloud, Bandcamp, Mixcloud and so on.
#[cfg(feature = "phone-core")]
async fn page(_: &str) -> R<Collection> { Err("Unsupported music link".into()) }
#[cfg(not(feature = "phone-core"))]
async fn page(url: &str) -> R<Collection> {
    let v = ytdlp::list(url).await?;
    if v["entries"].is_array() {
        let tracks = entries(&v);
        if tracks.is_empty() {
            return Err("There is nothing playable at that link".into());
        }
        let cover = v["thumbnails"].as_array().and_then(|t| t.last()).map(|t| s(&t["url"])).unwrap_or_else(|| tracks[0].art.clone());
        return Ok(Collection { kind: "Playlist".into(), title: s(&v["title"]), subtitle: s(&v["uploader"]), detail: s(&v["description"]), art: cover, tracks, ..Default::default() });
    }
    Ok(one("Song", entry(&v)))
}

pub fn entries(v: &Value) -> Vec<Track> {
    v["entries"].as_array().into_iter().flatten().filter(|e| !e.is_null()).map(entry).collect()
}

fn entry(e: &Value) -> Track {
    let page = e["webpage_url"].as_str().or(e["url"].as_str()).unwrap_or_default();
    let youtube = page.contains("youtube.com/") || page.contains("youtu.be/");
    let thumb = e["thumbnails"].as_array().and_then(|t| t.iter().rev()
        .find(|t| t["id"].as_str().is_some_and(|i| i == "t500x500")).or(t.last())).map(|t| s(&t["url"]));
    let slug = || page.rsplit('/').next().unwrap_or_default().replace('-', " ");
    Track {
        id: if youtube { format!("yt:{}", s(&e["id"])) } else { format!("url:{page}") },
        title: e["track"].as_str().or(e["title"].as_str()).map(String::from).unwrap_or_else(slug),
        artist: ["artist", "uploader", "channel"].iter().find_map(|k| e[*k].as_str()).unwrap_or_default().trim_end_matches(" - Topic").into(),
        art: thumb.or(e["thumbnail"].as_str().map(String::from)).unwrap_or_default(),
        duration: e["duration"].as_f64().unwrap_or(0.0),
        ..Default::default()
    }
}

/// Spotify playlists list no covers, so each one is asked for when its row is shown.
pub async fn spotify_art(ctx: &Ctx, id: &str) -> R<String> {
    let v: Value = ctx.http.get("https://open.spotify.com/oembed").query(&[("url", format!("spotify:track:{id}"))])
        .send().await.map_err(|e| e.to_string())?.json().await.map_err(|e| e.to_string())?;
    // The same cover id has a 640 px version.
    Ok(s(&v["thumbnail_url"]).replace("ab67616d00001e02", "ab67616d0000b273"))
}

async fn text(ctx: &Ctx, url: &str) -> R<String> {
    ctx.http.get(url).send().await.map_err(|e| e.to_string())?.text().await.map_err(|e| e.to_string())
}

fn between<'a>(s: &'a str, open: &str, close: &str) -> Option<&'a str> {
    let i = s.find(open)? + open.len();
    Some(&s[i..i + s[i..].find(close)?])
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn splits_links() {
        let (host, path, query) = split("https://open.spotify.com/intl-de/track/abc?si=1#x");
        assert_eq!((host.as_str(), path[1].as_str(), path[2].as_str()), ("open.spotify.com", "track", "abc"));
        assert_eq!(query, vec![("si".to_string(), "1".to_string())]);
        assert_eq!(split("www.deezer.com/en/album/9").0, "deezer.com");
    }

    #[test]
    fn reads_who_made_a_playlist() {
        let page = |who: &str, saved: &str| format!("<a href=\"/user/x\">Else</a><div data-testid=\"entity-owner\"><a draggable=\"false\" href=\"/user/{who}\">A &amp; B</a></div><div class=\"c\" data-testid=\"playlist-metadata\">{saved}</div><button data-testid=\"add-button\">1 saves</button>");
        assert_eq!(made(&page("a", "<span class=\"d\">224,242 saves</span>")), ("A & B".into(), 224_242));
        assert_eq!(made(&page("a", "<span>1 save</span>")).1, 1);
        assert_eq!(made(&page("a", "")).1, 0);
        assert_eq!(made(""), (String::new(), 0));
    }

}
