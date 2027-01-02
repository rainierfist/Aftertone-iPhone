//! YouTube Music's public web endpoints: song search, radio and lyrics. No account.
use crate::model::Track;
use crate::{Ctx, R};
use serde_json::{json, Value};
use std::{sync::Mutex, time::{Duration, Instant}};

/// When YouTube last answered that this connection asks too much. It then keeps every caller waiting
/// for seconds before refusing, so nothing is asked for a while and the other services step in. One slow answer may only
/// be the line, and then it is a minute.
static REFUSED: Mutex<Option<(Instant, Duration)>> = Mutex::new(None);

pub fn resting() -> bool {
    REFUSED.lock().unwrap().is_some_and(|(t, long)| t.elapsed() < long)
}

fn rest(sure: bool) {
    let mut last = REFUSED.lock().unwrap();
    let again = last.is_some_and(|(t, long)| t.elapsed() > long && t.elapsed() < Duration::from_secs(5 * 60));
    if sure || !last.is_some_and(|(t, long)| t.elapsed() < long) {
        *last = Some((Instant::now(), Duration::from_secs(if sure || again { 15 * 60 } else { 60 })));
    }
}

const SONGS: &str = "EgWKAQIIAWoKEAkQBRAKEAMQBA==";
const VIDEOS: &str = "EgWKAQIQAWoKEAkQChAFEAMQBA==";
const ARTISTS: &str = "EgWKAQIgAWoKEAkQChAFEAMQBA==";

async fn call(ctx: &Ctx, endpoint: &str, client: (&str, &str), mut body: Value) -> R<Value> {
    body["context"] = json!({ "client": { "clientName": client.0, "clientVersion": client.1, "hl": "en", "gl": "US" } });
    if resting() {
        return Err("The song search is taking a short break".into());
    }
    let res = ctx.http.post(format!("https://music.youtube.com/youtubei/v1/{endpoint}?prettyPrint=false"))
        .header("Origin", "https://music.youtube.com").timeout(Duration::from_secs(3)).json(&body).send().await;
    let refused = match &res { Ok(r) => matches!(r.status().as_u16(), 403 | 429), Err(e) => e.is_timeout() && !endpoint.starts_with("music/") };
    if refused {
        rest(res.is_ok());
        return Err("The song search is taking a short break".into());
    }
    res.map_err(|e| e.to_string())?.json().await.map_err(|e| e.to_string())
}

const WEB: (&str, &str) = ("WEB_REMIX", "1.20261201.01.00");
const ANDROID: (&str, &str) = ("ANDROID_MUSIC", "7.21.50");

/// Collects every object stored under `key`, at any depth.
pub fn find_all<'a>(v: &'a Value, key: &str, out: &mut Vec<&'a Value>) {
    match v {
        Value::Object(m) => for (k, x) in m {
            if k == key { out.push(x) } else { find_all(x, key, out) }
        },
        Value::Array(a) => a.iter().for_each(|x| find_all(x, key, out)),
        _ => {}
    }
}

fn runs(v: &Value) -> String {
    v["runs"].as_array().into_iter().flatten().filter_map(|r| r["text"].as_str()).collect()
}

fn seconds(s: &str) -> Option<f64> {
    let parts: Vec<f64> = s.trim().split(':').map(|p| p.parse().ok()).collect::<Option<_>>()?;
    (parts.len() > 1).then(|| parts.iter().fold(0.0, |acc, p| acc * 60.0 + p))
}

fn art(v: &Value) -> String {
    let mut found = vec![];
    find_all(v, "thumbnails", &mut found);
    let url = found.first().and_then(|t| t.as_array()?.last()?["url"].as_str()).unwrap_or_default();
    match url.rfind("=w") {
        Some(i) => format!("{}=w544-h544-l90-rj", &url[..i]),
        None => url.to_string(),
    }
}

/// `line` reads "Artist • Album • 3:02", or "Artist • 60M views • 3:47" for videos.
fn build(id: &str, title: String, line: &str, length: Option<f64>, v: &Value) -> Track {
    let parts: Vec<&str> = line.split(" • ").collect();
    let duration = length.or_else(|| parts.iter().rev().find_map(|p| seconds(p))).unwrap_or(0.0);
    let album = parts.get(1).filter(|p| parts.len() > 2 && !p.ends_with("views") && !p.ends_with("plays") && seconds(p).is_none());
    Track {
        id: format!("yt:{id}"), title, artist: parts[0].to_string(),
        album: album.map(|a| a.to_string()).unwrap_or_default(), art: art(&v["thumbnail"]), duration,
        explicit: v["badges"].to_string().contains("EXPLICIT"), ..Default::default()
    }
}

pub async fn search(ctx: &Ctx, q: &str) -> R<Vec<Track>> {
    rows(ctx, q, SONGS).await
}

pub async fn videos(ctx: &Ctx, q: &str) -> R<Vec<Track>> {
    rows(ctx, q, VIDEOS).await
}

async fn rows(ctx: &Ctx, q: &str, kind: &str) -> R<Vec<Track>> {
    let v = call(ctx, "search", WEB, json!({ "query": q, "params": kind })).await?;
    let mut rows = vec![];
    find_all(&v, "musicResponsiveListItemRenderer", &mut rows);
    Ok(rows.into_iter().filter_map(|r| {
        let col = |i: usize| runs(&r["flexColumns"][i]["musicResponsiveListItemFlexColumnRenderer"]["text"]);
        Some(build(r["playlistItemData"]["videoId"].as_str()?, col(0), &col(1), None, r))
    }).collect())
}

/// What people look for that begins like this.
pub async fn suggest(ctx: &Ctx, q: &str) -> R<Vec<String>> {
    let v = call(ctx, "music/get_search_suggestions", WEB, json!({ "input": q })).await?;
    let mut rows = vec![];
    find_all(&v, "searchSuggestionRenderer", &mut rows);
    Ok(rows.into_iter().map(|r| runs(&r["suggestion"])).filter(|s| !s.is_empty()).take(6).collect())
}

/// An artist's page, by exact name, or by the first part of it when that leads the answers: Dewa 19 is Dewa there.
async fn page(ctx: &Ctx, name: &str) -> R<Option<Value>> {
    let v = call(ctx, "search", WEB, json!({ "query": name, "params": ARTISTS })).await?;
    let mut rows = vec![];
    find_all(&v, "musicResponsiveListItemRenderer", &mut rows);
    let me = name.trim().to_lowercase();
    let called = |r: &Value| runs(&r["flexColumns"][0]["musicResponsiveListItemFlexColumnRenderer"]["text"]).to_lowercase();
    let id = rows.iter().find(|r| called(r) == me)
        .or_else(|| rows.first().filter(|r| me.strip_prefix(&called(r)).is_some_and(|rest| rest.starts_with(' ') && !rest.contains(['&', ',']))))
        .and_then(|r| r["navigationEndpoint"]["browseEndpoint"]["browseId"].as_str());
    let Some(id) = id else { return Ok(None) };
    call(ctx, "browse", WEB, json!({ "browseId": id })).await.map(Some)
}

/// What stands beside the music on an artist's page: how many listen, their story, how often the top songs were
/// played, and their videos.
pub async fn about(ctx: &Ctx, name: &str) -> R<Value> {
    let Some(page) = page(ctx, name).await? else { return Ok(Value::Null) };
    let head = page["header"].as_object().and_then(|h| h.values().next()).cloned().unwrap_or_default();
    let col = |r: &Value, i: usize| runs(&r["flexColumns"][i]["musicResponsiveListItemFlexColumnRenderer"]["text"]);
    let (mut shelves, mut rows, mut rails) = (vec![], vec![], vec![]);
    find_all(&page, "musicShelfRenderer", &mut shelves);
    if let Some(top) = shelves.first() { find_all(top, "musicResponsiveListItemRenderer", &mut rows) }
    let plays: Vec<_> = rows.into_iter().map(|r| (col(r, 0), col(r, 2))).filter(|(_, n)| n.ends_with("plays")).collect();
    find_all(&page, "musicCarouselShelfRenderer", &mut rails);
    let videos: Vec<Track> = rails.into_iter()
        .filter(|r| matches!(runs(&r["header"]["musicCarouselShelfBasicHeaderRenderer"]["title"]).as_str(), "Videos" | "Live performances"))
        .flat_map(|r| r["contents"].as_array().into_iter().flatten().take(8))
        .filter_map(|c| {
            let c = &c["musicTwoRowItemRenderer"];
            Some(Track {
                id: format!("yt:{}", c["navigationEndpoint"]["watchEndpoint"]["videoId"].as_str()?),
                title: runs(&c["title"]), artist: name.to_string(), art: art(&c["thumbnailRenderer"]), ..Default::default()
            })
        }).collect();
    Ok(json!({ "audience": runs(&head["monthlyListenerCount"]), "story": runs(&head["description"]), "photo": banner(&page), "plays": plays, "videos": videos }))
}

/// The whole photo behind an artist's page, by exact name. Empty when there is none.
pub async fn portrait(ctx: &Ctx, name: &str) -> R<String> {
    Ok(page(ctx, name).await?.map(|p| banner(&p)).unwrap_or_default())
}

fn banner(page: &Value) -> String {
    let mut found = vec![];
    find_all(&page["header"], "thumbnails", &mut found);
    let url = found.first().and_then(|t| t.as_array()?.last()?["url"].as_str()).unwrap_or_default();
    url.rfind("=w").map(|i| format!("{}=w1600-h1600-l90-rj", &url[..i])).unwrap_or_default()
}

async fn next(ctx: &Ctx, id: &str) -> R<Value> {
    call(ctx, "next", WEB, json!({ "videoId": id, "playlistId": format!("RDAMVM{id}"), "isAudioOnly": true })).await
}

/// The song itself followed by similar songs.
pub async fn radio(ctx: &Ctx, id: &str) -> R<Vec<Track>> {
    let v = next(ctx, id).await?;
    let mut rows = vec![];
    find_all(&v, "playlistPanelVideoRenderer", &mut rows);
    Ok(rows.into_iter().filter_map(|r| {
        Some(build(r["videoId"].as_str()?, runs(&r["title"]), &runs(&r["longBylineText"]), seconds(&runs(&r["lengthText"])), r))
    }).collect())
}

/// Lyrics as (seconds, text); seconds are missing when YouTube Music has no timing.
pub async fn lyrics(ctx: &Ctx, id: &str) -> R<Vec<(Option<f64>, String)>> {
    let v = next(ctx, id).await?.to_string();
    let Some(i) = v.find("\"MPLYt") else { return Ok(vec![]) };
    let page: String = v[i + 1..].chars().take_while(|c| *c != '"').collect();
    let (timed, plain) = futures::join!(
        call(ctx, "browse", ANDROID, json!({ "browseId": page })),
        call(ctx, "browse", WEB, json!({ "browseId": page })),
    );
    let mut found = vec![];
    let timed = timed.unwrap_or_default();
    find_all(&timed, "timedLyricsData", &mut found);
    let lines: Vec<_> = found.first().and_then(|f| f.as_array()).into_iter().flatten().filter_map(|l| {
        let ms = &l["cueRange"]["startTimeMilliseconds"];
        let ms = ms.as_f64().or_else(|| ms.as_str()?.parse().ok())?;
        Some((Some(ms / 1000.0), l["lyricLine"].as_str()?.to_string()))
    }).collect();
    if !lines.is_empty() {
        return Ok(lines);
    }
    let mut shelf = vec![];
    let plain = plain?;
    find_all(&plain, "musicDescriptionShelfRenderer", &mut shelf);
    Ok(shelf.first().map(|s| runs(&s["description"]).lines().map(|l| (None, l.trim().to_string())).collect()).unwrap_or_default())
}
