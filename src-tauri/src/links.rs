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
    let (html, about) = futures::join!(asked(ctx, &embed, ""), about(ctx, kind, id));
    let e = &entity(&html?);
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
    let page = state(&about, kind, id);
    let known = if kind == "playlist" { on_page(&page) } else { vec![] };
    let who = |uri: &Value| official(uri).filter(|_| album);
    let url = album.then(|| format!("https://open.spotify.com/album/{id}"));
    let mut tracks: Vec<Track> = e["trackList"].as_array().into_iter().flatten().map(|t| Track {
        id: format!("sp:{}", s(&t["uri"]).trim_start_matches("spotify:track:")),
        title: s(&t["title"]),
        artist: s(&t["subtitle"]).replace('\u{a0}', " "),
        album: if album { title.clone() } else { String::new() },
        art: if album { art.clone() } else { String::new() },
        duration: t["duration"].as_f64().unwrap_or(0.0) / 1000.0,
        explicit: t["isExplicit"].as_bool().unwrap_or(false),
        artist_url: rows(&page["tracksV2"]).map(|x| &x["track"]).find(|x| x["uri"] == t["uri"]).and_then(|x| who(&x["artists"]["items"][0]["uri"])),
        album_url: url.clone(),
        ..Default::default()
    }).collect();
    for t in &mut tracks {
        if let Some(k) = known.iter().find(|k| k.id == t.id) { *t = Track { title: t.title.clone(), artist: t.artist.clone(), duration: t.duration, explicit: t.explicit, ..k.clone() } }
    }
    let subtitle = s(&e["subtitle"]);
    let detail = if album { s(&e["releaseDate"]["isoString"]).chars().take(4).collect() } else { meta(&about, "og:description") };
    Ok(Collection {
        kind: if album { "Album".into() } else { "Spotify playlist".into() }, title, subtitle, detail, art, url,
        artist_url: who(&page["artists"]["items"][0]["uri"]),
        count: meta(&about, "music:song_count").parse().ok(), tracks, ..Default::default()
    })
}

/// A page of Spotify in the plain form it gives to anything that is not a browser, up to where `end` stands in it, or
/// all of it. What was read in the last hour is not asked again, only a few are asked at once, and when it wants fewer
/// requests it is left alone for a while.
async fn asked(ctx: &Ctx, url: &str, end: &str) -> R<String> {
    use std::{sync::Mutex, time::{Duration, Instant}};
    static READ: Mutex<Vec<(String, Instant, String)>> = Mutex::new(vec![]); // the latest last
    static PAUSE: Mutex<Option<Instant>> = Mutex::new(None);
    static FEW: tokio::sync::Semaphore = tokio::sync::Semaphore::const_new(8);
    const BREAK: &str = "The official pages need a short break";
    let key = format!("{url} {end}");
    let had = || READ.lock().unwrap().iter().find(|x| x.0 == key && x.1.elapsed() < Duration::from_secs(3600)).map(|x| x.2.clone());
    if let Some(text) = had() { return Ok(text) }
    let _turn = FEW.acquire().await.map_err(|e| e.to_string())?;
    if let Some(text) = had() { return Ok(text) }
    if PAUSE.lock().unwrap().is_some_and(|until| Instant::now() < until) { return Err(BREAK.into()) }
    let mut page = ctx.http.get(url).header("User-Agent", "Aftertone/0.1").send().await.map_err(|e| e.to_string())?;
    if page.status() == 429 {
        let wait = page.headers().get("retry-after").and_then(|w| w.to_str().ok()?.parse().ok()).unwrap_or(0u64);
        *PAUSE.lock().unwrap() = Some(Instant::now() + Duration::from_secs(wait.clamp(300, 3600)));
        return Err(BREAK.into());
    }
    if !page.status().is_success() { return Err(format!("The official page answered {}", page.status().as_u16())) }
    let mut text = vec![];
    while let Some(part) = page.chunk().await.map_err(|e| e.to_string())? {
        let from = text.len().saturating_sub(end.len());
        text.extend_from_slice(&part);
        if !end.is_empty() && text[from..].windows(end.len()).any(|w| w == end.as_bytes()) { break }
    }
    let text = String::from_utf8_lossy(&text).into_owned();
    let mut read = READ.lock().unwrap();
    read.retain(|x| x.0 != key);
    read.push((key, Instant::now(), text.clone()));
    let mut room = 12 << 20; // bytes
    let keep = read.iter().rev().take_while(|x| { room -= x.2.len() as i64; room > 0 }).count();
    let old = read.len() - keep.max(1);
    read.drain(..old);
    Ok(text)
}

/// What the small page made for other sites says about something.
fn entity(html: &str) -> Value {
    let data = between(html, "__NEXT_DATA__\" type=\"application/json\">", "</script>");
    let v: Value = data.and_then(|d| serde_json::from_str(d).ok()).unwrap_or_default();
    v["props"]["pageProps"]["state"]["data"]["entity"].clone()
}

/// The address of what a `spotify:` name stands for.
fn official(uri: &Value) -> Option<String> {
    let (kind, id) = uri.as_str()?.strip_prefix("spotify:")?.split_once(':')?;
    Some(format!("https://open.spotify.com/{kind}/{id}"))
}

/// Spotify's page for a link, in the plain form it gives to anything that is not a browser. Empty when it fails.
async fn about(ctx: &Ctx, kind: &str, id: &str) -> String {
    asked(ctx, &format!("https://open.spotify.com/{kind}/{id}"), "").await.unwrap_or_default()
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
    large(url)
}
/// The same picture of an album or an artist in 640 px.
fn large(url: String) -> String {
    let same = [("ab67616d00001e02", "ab67616d0000b273"), ("ab67616d00004851", "ab67616d0000b273"), ("ab67616100005174", "ab6761610000e5eb"), ("ab6761610000f178", "ab6761610000e5eb")].into_iter()
        .find_map(|(small, big)| url.split_once(&format!("/image/{small}")).map(|(_, id)| format!("https://i.scdn.co/image/{big}{id}")));
    same.unwrap_or(url)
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
            artist_url: official(&about["contributors"]["items"][0]["uri"]), album_url: official(&about["contentHierarchyParent"]["uri"]),
            art: cover(&t["visualIdentityTrait"]["squareCoverImage"]["image"]["data"]["sources"]),
            duration: t["consumptionExperienceTrait"]["duration"]["seconds"].as_f64().unwrap_or(0.0),
            explicit: t["consumptionExperienceTrait"]["contentRatings"].to_string().contains("EXPLICIT"), ..Default::default()
        })
    }).collect()
}

/// An artist's page as Spotify shows it to everyone: photo, followers, listeners, the most played songs, what they
/// released and appear on, similar artists, and the playlists around them, in `lists`.
pub async fn spotify_page(ctx: &Ctx, id: &str) -> R<Value> {
    let (a, more) = futures::join!(shown(ctx, "artist", id), songs_of(ctx, id));
    if a.is_null() { return Err("This artist's page did not answer".into()) }
    let name = s(&a["profile"]["name"]);
    let mut story = String::new();
    let mut tag = false;
    for c in s(&a["profile"]["biography"]["text"]).chars() {
        match c { '<' => tag = true, '>' if tag => tag = false, _ if !tag => story.push(c), _ => {} }
    }
    let d = &a["discography"];
    let one = |x: &Value| album_card(&x["releases"]["items"][0], &name);
    let mut rest: Vec<Card> = ["albums", "singles", "compilations"].iter().flat_map(|k| rows(&d[k])).filter_map(one).collect();
    rest.sort_by(|x, y| y.date.cmp(&x.date));
    let latest = album_card(&d["latest"], &name);
    let mut seen = std::collections::HashSet::new();
    let albums: Vec<Card> = rows(&d["popularReleasesAlbums"]).filter_map(|x| album_card(x, &name)).chain(latest.clone()).chain(rest)
        .filter(|c| seen.insert(c.url.clone())).collect();
    // Its lists for other countries are left out.
    let abroad = |name: &str| name.to_lowercase().contains("deutsch") || name.contains("0er ");
    let lists: Vec<Value> = rows(&a["relatedContent"]["featuringV2"]).take(12).chain(rows(&a["profile"]["playlistsV2"]).take(10)).filter_map(|x| {
        let (id, title) = (x["data"]["uri"].as_str()?.strip_prefix("spotify:playlist:")?, s(&x["data"]["name"]));
        (!abroad(&title)).then(|| json!({ "id": id, "title": title }))
    }).collect();
    let songs = top_songs(&a, &more);
    let plays: serde_json::Map<String, Value> = songs.iter().filter(|x| x.1 > 0).map(|(t, n)| (t.id.clone(), json!(n))).collect();
    Ok(json!({
        "url": official(&a["uri"]), "name": name, "art": cover(&a["visuals"]["avatarImage"]["sources"]),
        "followers": a["stats"]["followers"], "listeners": a["stats"]["monthlyListeners"], "story": plain(&story),
        "tracks": songs.into_iter().map(|x| x.0).collect::<Vec<_>>(), "plays": plays, "latest": latest.and_then(|c| c.url), "albums": albums,
        "related": related(&a), "appears": rows(&a["relatedContent"]["appearsOn"]).filter_map(|x| album_card(&x["releases"]["items"][0], "")).collect::<Vec<_>>(),
        "lists": lists,
    }))
}

/// The ten most played songs of an artist as the small page lists them, which alone says how long they are.
async fn songs_of(ctx: &Ctx, id: &str) -> Value {
    entity(&asked(ctx, &format!("https://open.spotify.com/embed/artist/{id}"), "").await.unwrap_or_default())
}
/// The most played songs with how often: first those on the page itself, with cover and album.
fn top_songs(a: &Value, more: &Value) -> Vec<(Track, u64)> {
    let listed: Vec<&Value> = more["trackList"].as_array().into_iter().flatten().collect();
    let mut songs: Vec<(Track, u64)> = rows(&a["discography"]["topTracks"]).map(|x| {
        let (x, on) = (&x["track"], &x["track"]["albumOfTrack"]);
        let length = listed.iter().find(|t| t["uri"] == x["uri"]).and_then(|t| t["duration"].as_f64()).unwrap_or(0.0);
        (Track {
            id: s(&x["uri"]).replace("spotify:track:", "sp:"), title: s(&x["name"]), artist: names(rows(&x["artists"]).map(|a| &a["profile"]["name"])),
            artist_url: official(&x["artists"]["items"][0]["uri"]), album: s(&on["name"]), album_url: official(&on["uri"]), art: cover(&on["coverArt"]["sources"]),
            duration: length / 1000.0, explicit: x["contentRatingV2"].to_string().contains("EXPLICIT"), ..Default::default()
        }, x["playcount"].as_str().and_then(|n| n.parse().ok()).unwrap_or(0))
    }).collect();
    for t in listed {
        let id = s(&t["uri"]).replace("spotify:track:", "sp:");
        if songs.iter().any(|x| x.0.id == id) { continue }
        songs.push((Track {
            id, title: s(&t["title"]), artist: s(&t["subtitle"]).replace('\u{a0}', " "), duration: t["duration"].as_f64().unwrap_or(0.0) / 1000.0,
            explicit: t["isExplicit"].as_bool().unwrap_or(false), ..Default::default()
        }, 0));
    }
    songs
}
fn album_card(x: &Value, by: &str) -> Option<Card> {
    let year = x["date"]["year"].as_u64().map(|y| y.to_string());
    let form = match x["type"].as_str()? { "SINGLE" => "single", "EP" => "ep", "COMPILATION" => "compile", _ => "album" };
    Some(Card {
        kind: "album", title: s(&x["name"]), subtitle: if by.is_empty() { year.clone().unwrap_or_default() } else { by.into() }, art: cover(&x["coverArt"]["sources"]),
        form: Some(form.into()), date: year, url: Some(official(&x["uri"])?), ..Default::default()
    })
}
fn related(a: &Value) -> Vec<Card> {
    rows(&a["relatedContent"]["relatedArtists"]).filter_map(|x| Some(Card {
        kind: "artist", title: s(&x["profile"]["name"]), subtitle: "Artist".into(), art: cover(&x["visuals"]["avatarImage"]["sources"]), url: Some(official(&x["uri"])?), ..Default::default()
    })).collect()
}

/// Everything around an artist: the page, and the most played songs of theirs and of `most` similar ones, in turn.
async fn spotify_around(ctx: &Ctx, id: &str, most: usize) -> (Value, Vec<Vec<Track>>) {
    let (a, more) = futures::join!(shown(ctx, "artist", id), songs_of(ctx, id));
    let kin: Vec<String> = related(&a).iter().take(most).filter_map(|c| c.url.as_ref()?.rsplit('/').next().map(String::from)).collect();
    let others = futures::future::join_all(kin.iter().map(|id| async move {
        let (a, more) = futures::join!(shown(ctx, "artist", id), songs_of(ctx, id));
        top_songs(&a, &more)
    })).await;
    let with_cover = |songs: Vec<(Track, u64)>| songs.into_iter().map(|x| x.0).filter(|t| !t.art.is_empty()).collect();
    let songs = std::iter::once(top_songs(&a, &more)).chain(others).map(with_cover).collect();
    (a, songs)
}

/// The radio of an artist: their songs among those of similar ones.
pub async fn spotify_radio(ctx: &Ctx, id: &str) -> R<Collection> {
    let (a, songs) = spotify_around(ctx, id, 5).await;
    if a.is_null() { return Err("This radio did not answer".into()) }
    let name = s(&a["profile"]["name"]);
    let mut tracks = deezer::blend(songs, |t| t.id.clone(), 40);
    let mut seen = std::collections::HashSet::new();
    tracks.retain(|t| seen.insert((t.title.to_lowercase(), t.artist.to_lowercase())));
    Ok(Collection { kind: "Radio".into(), title: format!("{name} radio"), subtitle: name, art: cover(&a["visuals"]["avatarImage"]["sources"]), artist_url: official(&a["uri"]), tracks, ..Default::default() })
}

/// For the home page: artists like this one, songs of theirs, and what this one brought out last.
pub async fn spotify_near(ctx: &Ctx, id: &str) -> Option<(Vec<Card>, Vec<Track>, Vec<Card>)> {
    let (a, mut songs) = spotify_around(ctx, id, 2).await;
    if a.is_null() || songs.is_empty() { return None }
    let (name, d) = (s(&a["profile"]["name"]), &a["discography"]);
    songs.rotate_left(1); // the similar ones first
    let mut seen = std::collections::HashSet::new();
    let fresh = album_card(&d["latest"], &name).into_iter().chain(["albums", "singles"].iter().filter_map(|k| album_card(&d[k]["items"][0]["releases"]["items"][0], &name)))
        .filter(|c| seen.insert(c.url.clone())).collect();
    Some((related(&a), deezer::blend(songs, |t| t.id.clone(), 14), fresh))
}

/// The id of an artist known by name and songs only. One none of whose songs is among `tracks` is somebody else.
pub async fn spotify_who(ctx: &Ctx, name: &str, tracks: Vec<Track>) -> R<Option<String>> {
    let ask: Vec<Value> = tracks.iter().take(3).map(|t| json!({ "artist_name": name, "release_name": "", "track_name": crate::matching::clean_title(&t.title) })).collect();
    let found = spotify_ids(ctx, &ask).await?;
    for song in found.as_array().into_iter().flatten().filter_map(|x| x["spotify_track_ids"][0].as_str()) {
        let t = shown(ctx, "track", song).await;
        let who = rows(&t["firstArtist"]).chain(rows(&t["otherArtists"])).find(|x| s(&x["profile"]["name"]).to_lowercase() == name.trim().to_lowercase());
        if let Some(id) = who.and_then(|x| x["uri"].as_str()?.strip_prefix("spotify:artist:")) { return Ok(Some(id.into())) }
    }
    Ok(None)
}

/// An artist or album that Spotify's search or a list there names.
#[derive(serde::Deserialize, Default)]
#[serde(default)]
pub struct Named { kind: String, id: String, title: String, by: String, year: String, form: String, art: String }

/// Those as cards with their pictures, in the same order.
pub async fn spotify_cards(ctx: &Ctx, found: Vec<Named>) -> Vec<Card> {
    use futures::StreamExt;
    let mut seen = std::collections::HashSet::new();
    let found: Vec<Named> = found.into_iter().filter(|f| f.id.len() == 22 && f.id.bytes().all(|b| b.is_ascii_alphanumeric()) && seen.insert(f.id.clone())).collect();
    futures::stream::iter(found).map(|f| async move {
        let kind = match f.kind.as_str() { "artist" => "artist", "track" => "track", _ => "album" };
        Card {
            kind, art: if f.art.is_empty() { spotify_art(ctx, kind, &f.id).await.unwrap_or_default() } else { large(f.art) }, title: f.title, subtitle: if kind == "artist" { "Artist".into() } else { f.by },
            form: Some(f.form).filter(|x| !x.is_empty()), date: Some(f.year).filter(|x| !x.is_empty()), url: Some(format!("https://open.spotify.com/{kind}/{}", f.id)), ..Default::default()
        }
    }).buffered(20).collect().await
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

/// A script for Spotify's page, by what is wanted from it: the `tracks` or `playlists` of a search, the artists and
/// albums `all` of it shows, or the `releases` or `videos` of the artist whose id `query` is.
pub fn finder(query: &str, kind: &str) -> String {
    match kind {
        "all" => shelves(query),
        "releases" => discography(query),
        "videos" => films(query),
        "songs" => all_songs(query),
        "answered" => ANSWERED.into(),
        _ => lists(query, kind == "tracks"),
    }
}
/// Reads the cards on the page. Which artist or album one stands for, its year and kind are the same in every language.
const CARDS: &str = "const cards = [...document.querySelectorAll('main [data-encore-id=\"card\"], [data-encore-id=\"card\"]')].flatMap(c => {
            const a = c.querySelector('a[href^=\"/artist/\"], a[href^=\"/album/\"]'), title = c.querySelector('[data-encore-id=\"cardTitle\"]')?.textContent
            if (!a || !title) return []
            const [, kind, id] = a.getAttribute('href').split('/'), below = c.querySelector('[data-encore-id=\"cardSubtitle\"]')
            const by = [...below?.querySelectorAll('a[href^=\"/artist/\"]') ?? []].map(x => [x.textContent, x.getAttribute('href').slice(8, 30)])
            if (kind === 'artist' && by.length) return [] // the best hit is a song at times, and its card leads to who sings it
            const year = below?.querySelector('time')?.getAttribute('datetime')?.slice(0, 4) ?? below?.textContent.match(/\\b(19|20)\\d\\d\\b/)?.[0] ?? ''
            const word = below?.textContent ?? '', form = kind !== 'album' ? '' : /\\bsingle\\b/i.test(word) ? 'single' : /\\bEP\\b/.test(word) ? 'ep' : /compil|kompil/i.test(word) ? 'compile' : 'album'
            return [{ kind, id: id.slice(0, 22), title, by: by.map(x => x[0]).join(', '), year, form, art: c.querySelector('img[src*=\"/image/ab6\"]')?.src ?? '' }]
        })
        const go = path => { history.pushState(null, '', path); dispatchEvent(new PopStateEvent('popstate', { state: null })) }
        const now = performance.now(), mark = cards.map(c => c.id).join()";

/// Runs in that page before anything else, and notes for which words the overview of a search has come in, when, and
/// which artists and albums are in it.
pub const ANSWERED: &str = r#"(() => {
    const ask = window.fetch; window.answered = {}; window.holds = {}
    window.fetch = async (...a) => {
        const r = await ask(...a)
        try { const b = String(a[1]?.body ?? ''), q = b.includes('"searchDesktop"') && JSON.parse(b).variables.searchTerm; if (q && r.ok) r.clone().text().then(t => { const low = q.toLowerCase().trim(); holds[low] = new Set(Array.from(t.matchAll(/spotify:(?:artist|album):(\w{22})/g), m => m[1])); answered[low] = performance.now() }) } catch {}
        return r
    }
})()"#;

/// The page may still show what was asked before: that does not count until it has changed or stood for a while. Coming
/// from a list of songs, it shows that again at once, unless those songs were asked with the same words. Only words
/// that go on from the last ones are likely to find the same. The first four songs are on it as well, without their albums.
fn shelves(query: &str) -> String {
    format!("(q => {{
        {CARDS}
        const low = q.toLowerCase(), at = () => decodeURIComponent(location.pathname).toLowerCase().endsWith('/search/' + low)
        if (window.asked !== 'all' + q) {{
            const was = (window.asked ?? '').replace(/^(all|songs|tracks|playlists)/, '').toLowerCase(), near = was && (low.startsWith(was) || was.startsWith(low))
            Object.assign(window, {{ asked: 'all' + q, old: mark, since: now, begun: now, mark: null, doubt: !mark && was !== low && location.pathname.startsWith('/search/'), slack: near ? 1500 : 4000 }})
            if (!at()) go('/search/' + encodeURIComponent(q))
            else Object.assign(window, {{ old: null, doubt: false }})
            return []
        }}
        if (doubt && mark) Object.assign(window, {{ doubt: false, old: mark }})
        if (mark !== window.mark) Object.assign(window, {{ mark, since: now }})
        window.told ??= {{}} // what each search found; one made before is there again at once
        const others = told[low] !== mark && (mark === old || Object.values(told).includes(mark))
        const there = window.answered?.[low.trim()]
        if (there) {{ // what shows before that, or is not in the answer, is from elsewhere: a slow device still draws the last one
            const its = cards.every(c => holds[low.trim()].has(c.id))
            if (!cards.length || now - since <= 30 || now - begun <= 120 || (!its && now - Math.max(there, begun) <= 6000)) return []
        }} else {{
            if (window.answered && mark) old = mark
            if (!cards.length || now - since <= 250 || now - begun <= (window.answered ? 8000 : others ? slack : 0)) return []
        }}
        told[low] = mark
        {SONG}
        const links = [...document.querySelectorAll('main [data-testid=\"tracklist-row\"] a[href^=\"/track/\"]')]
        return [...cards, ...links.map(a => ({{ ...song(a), kind: 'song', id: a.getAttribute('href').slice(7, 29), title: a.textContent }}))]
    }})({})", Value::from(query))
}

/// The music videos of an artist, each with its song, whose it is, and its picture. An artist without any has an empty
/// page, which says so by one card that stands for nothing.
fn films(artist: &str) -> String {
    format!("(id => {{
        const path = '/artist/' + id + '/related-videos', now = performance.now()
        const cards = [...document.querySelectorAll('main [data-encore-id=\"card\"]')].flatMap(c => {{
            const title = c.querySelector('[data-encore-id=\"cardTitle\"]'), song = (title?.id ?? '').match(/spotify:track:(\\w{{22}})/)?.[1]
            const by = [...c.querySelectorAll('a[href^=\"/artist/\"]')].map(x => [x.textContent, x.getAttribute('href').slice(8, 30)])
            return song ? [{{ id: song, title: title.textContent, by, art: c.querySelector('img[src*=\"/image/ab6\"]')?.src ?? '' }}] : []
        }})
        const mark = cards.map(c => c.id).join()
        if (window.asked !== path) {{
            Object.assign(window, {{ asked: path, since: now, begun: now, old: mark, mark: null }})
            if (location.pathname !== path) {{ history.pushState(null, '', path); dispatchEvent(new PopStateEvent('popstate', {{ state: null }})) }}
            return []
        }}
        if (mark !== window.mark) Object.assign(window, {{ mark, since: now }})
        if (!cards.length) return document.querySelector('main h1') && now - since > 2500 ? [{{ id: '' }}] : []
        return now - since > 400 && (mark !== old || now - begun > 5000) ? cards : []
    }})({})", Value::from(artist))
}

/// Short official clips of an artist's videos, with the name and a clean picture of each. The shops of two countries
/// have different ones.
pub async fn clips(ctx: &Ctx, name: &str) -> R<Vec<Value>> {
    let shop = |country: &'static str| async move {
        let v: R<Value> = async {
            ctx.http.get("https://itunes.apple.com/search").query(&[("entity", "musicVideo"), ("attribute", "artistTerm"), ("limit", "200"), ("country", country), ("term", name)])
                .send().await.map_err(|e| e.to_string())?.json().await.map_err(|e| e.to_string())
        }.await;
        v.map(|v| v["results"].as_array().cloned().unwrap_or_default())
    };
    let (us, id) = futures::join!(shop("us"), shop("id"));
    if let (Err(e), Err(_)) = (&us, &id) { return Err(e.clone()) }
    let mut seen = std::collections::HashSet::new();
    Ok(us.unwrap_or_default().into_iter().chain(id.unwrap_or_default()).filter(|v| seen.insert(v["trackId"].to_string())).map(|v| json!({
        "title": s(&v["trackName"]), "artist": s(&v["artistName"]), "by": v["artistId"], "explicit": v["trackExplicitness"] == "explicit", "clip": s(&v["previewUrl"]),
        "art": s(&v["artworkUrl100"]).rsplit_once('/').map(|(p, _)| format!("{p}/1280x720mv.jpg")).unwrap_or_default()
    })).collect())
}

/// The page draws only what is in sight, so it is gone through from top to end, as tiles, which hold more than rows do.
fn discography(artist: &str) -> String {
    format!("(id => {{
        {CARDS}
        const path = '/artist/' + id + '/discography/all'
        if (window.asked !== path) {{
            Object.assign(window, {{ asked: path, since: now, begun: now, old: mark, pool: new Map(), tiles: 0, still: 0 }})
            go(path)
            return []
        }}
        if (location.pathname !== path || now - since < 300 || (mark && mark === old && now - begun < 6000)) return []
        const tick = [...document.querySelectorAll('[role=\"menuitemradio\"]')]
        if (tick.length) {{ tick.at(-1).click(); window.since = now; return [] }}
        if (!cards.length && document.querySelector('main [data-testid=\"tracklist-row\"]') && tiles < 3) {{
            window.tiles++; window.since = now
            document.querySelector('main [aria-controls=\"sort-and-view-picker\"]')?.click()
            return []
        }}
        const had = pool.size
        for (const c of cards) if (c.kind === 'album') pool.set(c.id, c)
        const first = document.querySelector('main [data-encore-id=\"card\"]')
        let box = first
        while (box && !(box.scrollHeight > box.clientHeight + 40 && /auto|scroll/.test(getComputedStyle(box).overflowY))) box = box.parentElement
        const end = !box || box.scrollTop + box.clientHeight > box.scrollHeight - 60
        if (pool.size > had) window.still = 0
        if (first && end && ++window.still > 5) return [...pool.values()]
        if (box && !end) {{ box.scrollTop += box.clientHeight * 0.8; window.since = now - 220 }}
        return []
    }})({})", Value::from(artist))
}

/// It answers with what was found for `query`, playlists or songs, or with none
/// while the page is still busy: it is asked again until they are there. What an earlier search left on the page does
/// not count. Spotify's server leaves out entries at random, at times nearly all of them. When few came and the same is
/// asked once more, the search is made anew, told apart by blanks at its end, and all that came is put together.
/// A search that was cut short may still arrive once the next has begun. Songs come under the words they were searched
/// by. Playlists do not, so after such a one the first must bear one of the new words, or stay for a moment.
fn lists(query: &str, songs: bool) -> String {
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
        {SONG}
        const words = q.toLowerCase().split(/\\s+/)
        if (window.asked !== kind + q) {{ Object.assign(window, {{ cut: window.asked && !window.given ? window.words : null, words, asked: kind + q, pool: new Map() }}); go(0) }}
        else if (given && pool.size < enough && turn < 4) go(turn + 1)
        const mine = a => songs ? named(a)
            : words.some(w => !cut.includes(w) && a.textContent.toLowerCase().includes(w))
        let fresh = links.filter(a => a.old !== at(a))
        if (songs) {{ fresh = fresh.filter(mine); if (!pool.size && fresh.length && up()) return [] }}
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

/// Reads the row a link to a song in `links` stands in, and says whether its list is that of the search for `q`.
const SONG: &str = "const song = a => {
            const row = a.closest('[data-testid=\"tracklist-row\"]'), album = row.querySelector('a[href^=\"/album/\"]')
            const by = [...row.querySelectorAll('a[href^=\"/artist/\"]')].map(x => [x.textContent, x.getAttribute('href').slice(8, 30)])
            return { by, album: album?.textContent ?? '', album_id: album?.getAttribute('href').slice(7, 29) ?? '', length: [...row.querySelectorAll('div')].findLast(x => /^\\d+(:\\d\\d)+$/.test(x.textContent))?.textContent ?? '',
                explicit: !!row.querySelector('[aria-label=\"Explicit\"], [title=\"Explicit\"]'), art: row.querySelector('img[src*=\"/image/ab6\"]')?.src ?? '', at: Number(row.closest('[aria-rowindex]')?.ariaRowIndex ?? 0) }
        }
        // A list seen before is where it was left, further down: it goes back up until its first song is there.
        const up = () => { const top = links.find(named), away = top && song(top).at > 2; if (away) top.scrollIntoView({ block: 'end' }); return away }
        const bare = t => t.toLowerCase().replace(/[^\\p{L}\\p{N}]+/gu, ''), label = a => a.closest('[role=\"grid\"]')?.getAttribute('aria-label')
        const quoted = a => label(a).match(/[“”„«\"](.+)[“”»\"]/u)?.[1]
        const named = a => !label(a) || (quoted(a) ? bare(quoted(a)) === bare(q) : bare(label(a))[/^en/.test(document.documentElement.lang) ? 'endsWith' : 'includes'](bare(q)))";

/// The same list further down, which the page only loads as it is scrolled: up to fifty songs.
fn all_songs(query: &str) -> String {
    format!("(q => {{
        const now = performance.now(), path = '/search/' + encodeURIComponent(q) + '/tracks'
        {SONG}
        if (window.asked !== 'songs' + q) {{
            Object.assign(window, {{ asked: 'songs' + q, since: now, pool: new Map() }})
            if (decodeURIComponent(location.pathname).trimEnd() !== decodeURIComponent(path)) {{ history.pushState(null, '', path); dispatchEvent(new PopStateEvent('popstate', {{ state: null }})) }}
        }}
        const links = [...document.querySelectorAll('[data-testid=\"tracklist-row\"] a[href^=\"/track/\"]')].filter(a => named(a)), had = pool.size
        if (!had && up()) return []
        for (const a of links) {{
            const id = a.getAttribute('href').slice(7, 29), x = {{ id, title: a.textContent, ...song(a) }}
            pool.set(id, {{ ...x, art: x.art || (pool.get(id)?.art ?? '') }})
        }}
        if (pool.size > had) window.since = now
        if (pool.size >= 50 || now - since > (pool.size ? 1500 : 4000)) return [...pool.values()].sort((a, b) => a.at - b.at)
        links.at(-1)?.scrollIntoView()
        return []
    }})({})", Value::from(query))
}

/// A song as Spotify's search lists it.
#[derive(serde::Deserialize, Clone, Default)]
#[serde(default)]
pub struct Row { id: String, title: String, by: Vec<(String, String)>, album: String, album_id: String, length: String, explicit: bool, art: String }

/// `t` as Spotify has it released, with its album, artist and cover. When it was filed under that album already and the
/// list came without pictures, it keeps the cover it has.
async fn released(ctx: &Ctx, t: &mut Track, r: &Row) {
    t.artist_url = r.by.first().map(|b| format!("https://open.spotify.com/artist/{}", b.1));
    if r.album.is_empty() { // a song of the overview: which album it is on is said a moment later
        if !r.art.is_empty() { *t = Track { art: large(r.art.clone()), album: String::new(), album_id: None, album_url: None, ..t.clone() } }
        return
    }
    let moved = t.album.to_lowercase() != r.album.to_lowercase();
    let mut art = large(r.art.clone());
    if art.is_empty() && (moved || t.art.is_empty()) { art = spotify_art(ctx, "track", &r.id).await.unwrap_or_default() }
    if !art.is_empty() { t.art = art }
    if moved { t.album_id = None }
    t.album = r.album.clone();
    t.album_url = Some(format!("https://open.spotify.com/album/{}", r.album_id));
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
        released(ctx, &mut t, &r).await;
        t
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
    released(ctx, &mut now, r).await;
    Some(now)
}
fn wanted(r: &Row) -> Track {
    let length = r.length.split(':').filter_map(|n| n.parse::<f64>().ok()).fold(0.0, |all, n| all * 60.0 + n);
    Track { title: r.title.clone(), artist: r.by.iter().map(|b| b.0.as_str()).collect::<Vec<_>>().join(", "), duration: length, ..Default::default() }
}

/// Public playlists as cards: Spotify's own first, then everyone's, each by how many people saved them.
pub async fn spotify_lists(ctx: &Ctx, found: Vec<Found>) -> Vec<Card> {
    let mut seen = std::collections::HashSet::new();
    let found = found.into_iter().filter(|f| f.id.len() == 22 && f.id.bytes().all(|b| b.is_ascii_alphanumeric()) && seen.insert(f.id.clone())).take(40);
    let mut cards = futures::future::join_all(found.map(|f| async move {
        let url = format!("https://open.spotify.com/playlist/{}", f.id);
        let head = asked(ctx, &url, "data-testid=\"add-button\"").await.unwrap_or_default(); // the songs after it are not needed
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

/// The first artists of these songs, `most` of them, each once.
pub async fn spotify_leads(ctx: &Ctx, songs: &[Track], most: usize) -> Vec<Card> {
    let mut leads: Vec<(String, &str)> = vec![];
    for t in songs {
        let name = t.artist.split([',', '&']).next().unwrap_or_default().trim().to_string();
        if !leads.iter().any(|l| l.0 == name) { leads.push((name, t.artist_url.as_deref().and_then(|u| u.rsplit('/').next()).unwrap_or_default())) }
    }
    leads.truncate(most);
    if leads.iter().all(|l| l.1.is_empty()) { return deezer::find_cards(ctx, "artist", leads.into_iter().map(|l| (l.0, String::new())).collect()).await }
    spotify_cards(ctx, leads.into_iter().map(|(title, id)| Named { kind: "artist".into(), id: id.into(), title, ..Default::default() }).collect()).await
}

/// What Indonesia plays most right now: "songs" or "albums", as (Apple id, name, artist, cover).
pub async fn indonesia(ctx: &Ctx, kind: &str) -> R<Vec<(String, String, String, String)>> {
    let v: Value = ctx.http.get(format!("https://rss.applemarketingtools.com/api/v2/id/music/most-played/25/{kind}.json"))
        .send().await.map_err(|e| e.to_string())?.json().await.map_err(|e| e.to_string())?;
    Ok(v["feed"]["results"].as_array().into_iter().flatten().map(|r| (s(&r["id"]), s(&r["name"]), s(&r["artistName"]), s(&r["artworkUrl100"]).replace("100x100bb", "1000x1000bb"))).collect())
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

/// The picture of a track, album or artist. Playlists list no covers, so each one is asked for when its row is shown.
pub async fn spotify_art(ctx: &Ctx, kind: &str, id: &str) -> R<String> {
    let v: Value = serde_json::from_str(&asked(ctx, &format!("https://open.spotify.com/oembed?url=spotify:{kind}:{id}"), "").await?).map_err(|e| e.to_string())?;
    Ok(large(s(&v["thumbnail_url"])))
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

/// What an encyclopedia says about a song: `text` with its headings. Null when it has nothing that is surely about this
/// song: the name must be the same, and its opening must name whoever sings it. It answers only so many questions, so it
/// gets two at most in each language, and the second language only when the first has nothing.
pub async fn story(ctx: &Ctx, title: &str, artist: &str) -> Result<Value, String> {
    // Accents do not count: the same person is JAŸ-Z here and Jay-Z there.
    let bare = |c: char| match c {
        'à'..='å' | 'ā' | 'ă' | 'ą' => 'a', 'ç' | 'ć' | 'č' => 'c', 'è'..='ë' | 'ē' | 'ę' | 'ě' => 'e', 'ì'..='ï' | 'ī' => 'i', 'ñ' | 'ń' => 'n',
        'ò'..='ö' | 'ø' | 'ō' | 'ő' => 'o', 'ś' | 'š' | 'ş' => 's', 'ù'..='ü' | 'ū' | 'ű' => 'u', 'ý' | 'ÿ' => 'y', 'ź' | 'ż' | 'ž' => 'z', _ => c,
    };
    let plain = |t: &str| t.to_lowercase().chars().map(bare).filter(|c| c.is_alphanumeric()).collect::<String>();
    let (name, who) = (crate::matching::clean_title(title), plain(artist));
    let (name, want) = (name.trim(), plain(name.trim()));
    for (lang, word) in [("en", "song"), ("id", "lagu")] {
        let ask = async |more: &[(&str, &str)]| {
            let r = ctx.http.get(format!("https://{lang}.wikipedia.org/w/api.php")).header("User-Agent", "music-player/1.0")
                .query(&[("format", "json"), ("formatversion", "2"), ("action", "query"), ("prop", "extracts"), ("explaintext", "1")]).query(more)
                .timeout(std::time::Duration::from_secs(8)).send().await.map_err(|e| e.to_string())?;
            if !r.status().is_success() { return Err(format!("No answer: {}", r.status())) }
            r.json::<Value>().await.map_err(|e| e.to_string())
        };
        let found = ask(&[("generator", "search"), ("gsrlimit", "8"), ("gsrsearch", &format!("{name} {} {word}", artist.to_lowercase().chars().map(bare).collect::<String>())), ("exintro", "1"), ("exlimit", "max")]).await?;
        let mut pages: Vec<&Value> = found["query"]["pages"].as_array().into_iter().flatten().filter(|p| {
            plain(p["title"].as_str().unwrap_or_default().split(" (").next().unwrap_or_default()) == want && plain(p["extract"].as_str().unwrap_or_default()).contains(&who)
        }).collect();
        pages.sort_by_key(|p| { let t = p["title"].as_str().unwrap_or_default(); (!(t.contains("song)") || t.contains("(lagu")), p["index"].as_u64()) });
        let Some(id) = pages.first().map(|p| p["pageid"].to_string()) else { continue };
        let whole = ask(&[("pageids", &id)]).await?;
        return Ok(json!({ "text": s(&whole["query"]["pages"][0]["extract"]).chars().take(40_000).collect::<String>() }))
    }
    Ok(Value::Null)
}
