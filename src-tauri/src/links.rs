//! Turns any pasted link into a list of songs.
use crate::model::{Collection, Track};
use crate::{deezer::{self, s}, ytm, Ctx, R};
#[cfg(not(feature = "phone-core"))]
use crate::ytdlp;
use percent_encoding::percent_decode_str;
use serde_json::Value;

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
            let (kind, id) = kind_at(&["track", "album", "playlist"]).ok_or("Paste a Deezer song, album or playlist link")?;
            let n = id.parse().map_err(|_| "That Deezer link is incomplete")?;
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
    let tracks = e["trackList"].as_array().into_iter().flatten().map(|t| Track {
        id: format!("sp:{}", s(&t["uri"]).trim_start_matches("spotify:track:")),
        title: s(&t["title"]),
        artist: s(&t["subtitle"]).replace('\u{a0}', " "),
        album: if album { title.clone() } else { String::new() },
        art: if album { art.clone() } else { String::new() },
        duration: t["duration"].as_f64().unwrap_or(0.0) / 1000.0,
        explicit: t["isExplicit"].as_bool().unwrap_or(false),
        ..Default::default()
    }).collect();
    let detail = if kind == "playlist" { meta(&about, "og:description") } else { String::new() };
    Ok(Collection {
        kind: format!("Spotify {kind}"), title, subtitle: s(&e["subtitle"]), detail, art,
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
    between(html, &format!("=\"{name}\" content=\""), "\"").unwrap_or_default()
        .replace("&quot;", "\"").replace("&#x27;", "'").replace("&#39;", "'").replace("&lt;", "<").replace("&gt;", ">").replace("&amp;", "&")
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
}
