//! Asks several lyric sources at once and ranks what comes back.
use crate::model::Track;
use crate::{matching::{clean_title, score}, ytm, Ctx, R};
#[cfg(not(feature = "phone-core"))]
use crate::{resolve::captions, ytdlp};
use futures::{future::BoxFuture, stream::FuturesUnordered, FutureExt, StreamExt};
use serde::Serialize;
use serde_json::Value;
use std::time::Duration;
use tokio::time::Instant;

#[derive(Serialize, Clone, Debug)]
pub struct Line {
    pub t: Option<f64>,
    pub text: String,
    /// Start, end and text of every sung piece, when the source times single words. A piece that
    /// ends a word carries its space.
    #[serde(skip_serializing_if = "Vec::is_empty")]
    pub words: Vec<(f64, f64, String)>,
}

impl Line {
    fn new(t: Option<f64>, text: impl Into<String>) -> Line { Line { t, text: text.into(), words: vec![] } }

    fn sung(words: Vec<(f64, f64, String)>) -> Option<Line> {
        let text = words.iter().map(|w| w.2.as_str()).collect::<String>().trim().to_string();
        (!text.is_empty()).then(|| Line { t: Some(words[0].0), text, words })
    }
}

#[derive(Serialize, Clone, Debug)]
pub struct Lyrics {
    pub source: String,
    pub synced: bool,
    pub instrumental: bool,
    pub lines: Vec<Line>,
    #[serde(skip)]
    rank: f64,
}

fn lyrics(source: &str, rank: f64, lines: Vec<Line>) -> Option<Lyrics> {
    let synced = lines.iter().any(|l| l.t.is_some());
    lines.iter().any(|l| !l.text.is_empty()).then(|| Lyrics { source: source.into(), synced, instrumental: false, lines, rank })
}

/// Reads "[01:02.34]text", including several stamps on one line.
fn parse_lrc(lrc: &str) -> Vec<Line> {
    let mut out = vec![];
    for raw in lrc.lines() {
        let (mut rest, mut stamps) = (raw.trim(), vec![]);
        while let Some((tag, after)) = rest.strip_prefix('[').and_then(|r| r.split_once(']')) {
            let time = tag.split_once(':').and_then(|(m, s)| Some(m.parse::<f64>().ok()? * 60.0 + s.replace(':', ".").parse::<f64>().ok()?));
            stamps.extend(time);
            rest = after.trim_start();
        }
        out.extend(stamps.into_iter().map(|t| Line::new(Some(t), rest.trim())));
    }
    out.sort_by(|a, b| a.t.unwrap_or(0.0).total_cmp(&b.t.unwrap_or(0.0)));
    out
}

fn plain(text: &str) -> Vec<Line> {
    text.trim().lines().map(|l| Line::new(None, l.trim())).collect()
}

/// "1:02.345", "62.345" or "62.345s" in seconds.
fn seconds(t: &str) -> Option<f64> {
    t.trim_end_matches('s').split(':').try_fold(0.0, |sum, part| Some(sum * 60.0 + part.parse::<f64>().ok()?))
}

/// Reads timed-text XML with a <span> per word. Returns the lines and the length of the recording.
fn parse_ttml(xml: &str) -> Option<(Vec<Line>, f64)> {
    let doc = roxmltree::Document::parse(xml).ok()?;
    let time = |n: &roxmltree::Node, k: &str| n.attribute(k).and_then(seconds);
    let length = doc.descendants().find(|n| n.has_tag_name_local("body")).and_then(|n| time(&n, "dur")).unwrap_or(0.0);
    let lines = doc.descendants().filter(|n| n.has_tag_name_local("p")).filter_map(|p| {
        let mut words: Vec<(f64, f64, String)> = vec![];
        for n in p.descendants().filter(|n| n.is_text()) {
            let text = n.text().unwrap_or_default();
            let own = n.parent().and_then(|s| Some((time(&s, "begin")?, time(&s, "end")?))).filter(|_| n.parent() != Some(p));
            match own {
                Some((a, b)) if !text.trim().is_empty() => words.push((a, b, text.into())),
                _ if text.trim().is_empty() => if let Some(w) = words.last_mut() { if !w.2.ends_with(' ') { w.2.push(' ') } },
                _ => return Some(Line::new(time(&p, "begin"), p.descendants().filter_map(|n| if n.is_text() { n.text() } else { None }).collect::<String>().trim())),
            }
        }
        // Backing vocals are written after the line but may begin before it.
        let mut line = Line::sung(words)?;
        line.t = time(&p, "begin").or(line.t);
        Some(line)
    }).collect();
    Some((lines, length))
}

trait Local { fn has_tag_name_local(&self, name: &str) -> bool; }
impl Local for roxmltree::Node<'_, '_> {
    fn has_tag_name_local(&self, name: &str) -> bool { self.is_element() && self.tag_name().name() == name }
}

/// Reads NetEase's "[start,length](start,length,0)word (start,length,0)word", in milliseconds.
fn parse_yrc(yrc: &str) -> Vec<Line> {
    yrc.lines().filter_map(|l| {
        let (_, rest) = l.strip_prefix('[')?.split_once(']')?;
        let mut words = vec![];
        let mut rest = rest;
        while let Some((tag, after)) = rest.strip_prefix('(').and_then(|r| r.split_once(')')) {
            let mut n = tag.split(',').map(|x| x.parse::<f64>().unwrap_or(0.0) / 1000.0);
            let (start, long) = (n.next()?, n.next()?);
            // Lyrics contain brackets too: the next tag is a bracket followed by "digits,digits,".
            let end = after.match_indices('(').map(|(i, _)| i).find(|i| {
                let mut p = after[i + 1..].split(',');
                (0..2).all(|_| p.next().is_some_and(|x| !x.is_empty() && x.bytes().all(|b| b.is_ascii_digit())))
            }).unwrap_or(after.len());
            words.push((start, start + long, after[..end].to_string()));
            rest = &after[end..];
        }
        Line::sung(words)
    }).filter(|l| !credit(&l.text)).collect()
}

/// Songwriting credits are stored as the opening lines ("作词 : ...").
fn credit(text: &str) -> bool {
    text.contains(" : ") || text.contains('：') || text.contains("纯音乐")
}

async fn json(ctx: &Ctx, url: &str, q: &[(&str, &str)]) -> R<Value> {
    ctx.http.get(url).query(q).header("Referer", "https://music.163.com/").timeout(Duration::from_secs(6)).send().await
        .map_err(|e| e.to_string())?.json().await.map_err(|e| e.to_string())
}

async fn lrclib(ctx: &Ctx, t: &Track, title: &str, artist: &str) -> Vec<Lyrics> {
    let q = [("track_name", title), ("artist_name", artist)];
    let Ok(v) = json(ctx, "https://lrclib.net/api/search", &q).await else { return vec![] };
    v.as_array().into_iter().flatten().filter_map(|r| {
        let text = |k: &str| r[k].as_str().unwrap_or_default();
        let s = score(t, text("trackName"), text("artistName"), r["duration"].as_f64().unwrap_or(0.0));
        if s == 0.0 { return None }
        if r["instrumental"].as_bool() == Some(true) {
            return Some(Lyrics { source: "LRCLIB".into(), synced: false, instrumental: true, lines: vec![], rank: s - 0.5 });
        }
        match r["syncedLyrics"].as_str() {
            Some(l) if !l.is_empty() => lyrics("LRCLIB", s + 1.0, parse_lrc(l)),
            _ => lyrics("LRCLIB", s, plain(text("plainLyrics"))),
        }
    }).collect()
}

async fn netease(ctx: &Ctx, t: &Track, title: &str, artist: &str) -> Vec<Lyrics> {
    let q = format!("{artist} {title}");
    let Ok(v) = json(ctx, "https://music.163.com/api/search/get", &[("s", &q), ("type", "1"), ("limit", "8")]).await else { return vec![] };
    let mut best: Vec<_> = v["result"]["songs"].as_array().into_iter().flatten().map(|r| {
        let artists = r["artists"].as_array().into_iter().flatten().filter_map(|a| a["name"].as_str()).collect::<Vec<_>>().join(", ");
        (score(t, r["name"].as_str().unwrap_or_default(), &artists, r["duration"].as_f64().unwrap_or(0.0) / 1000.0), r["id"].to_string())
    }).filter(|b| b.0 > 0.6).collect();
    best.sort_by(|a, b| b.0.total_cmp(&a.0));
    // The same song is listed several times and often only one of them is timed by the word.
    let found = futures::future::join_all(best.into_iter().take(3).map(|(s, id)| netease_song(ctx, s, id))).await;
    found.into_iter().flatten().max_by(|a, b| a.rank.total_cmp(&b.rank)).into_iter().collect()
}

async fn netease_song(ctx: &Ctx, s: f64, id: String) -> Option<Lyrics> {
    let v = json(ctx, "https://music.163.com/api/song/lyric/v1", &[("id", &id), ("lv", "0"), ("yv", "0")]).await.ok()?;
    if let Some(l) = v["yrc"]["lyric"].as_str().and_then(|y| lyrics("NetEase", s + 1.2, parse_yrc(y))) { return Some(l) }
    let lines: Vec<Line> = parse_lrc(v["lrc"]["lyric"].as_str().unwrap_or_default()).into_iter()
        .filter(|l| !credit(&l.text)).collect();
    lyrics("NetEase", s + 0.95, lines)
}

/// Community collection of lyrics timed word by word. It answers guests only what it has been asked before, and the
/// album is part of the question, so each song is asked for with its album and without.
async fn better(ctx: &Ctx, t: &Track, title: &str, artist: &str) -> Option<Lyrics> {
    let (plain, with) = futures::join!(better_for(ctx, t, title, artist, ""), async {
        if t.album.is_empty() { None } else { better_for(ctx, t, title, artist, &t.album).await }
    });
    plain.into_iter().chain(with).max_by(|a, b| a.rank.total_cmp(&b.rank))
}

async fn better_for(ctx: &Ctx, t: &Track, title: &str, artist: &str, album: &str) -> Option<Lyrics> {
    let long = t.duration.round().to_string();
    let mut q = vec![("s", title), ("a", artist), ("d", &long)];
    if !album.is_empty() { q.push(("al", album)) }
    let v = json(ctx, "https://lyrics-api.boidu.dev/getLyrics", &q).await.ok()?;
    let (lines, length) = parse_ttml(v["ttml"].as_str()?)?;
    // It does not say which song it found, so the length has to agree.
    if length > 0.0 && t.duration > 0.0 && (length - t.duration).abs() > 4.0 { return None }
    let rank = if lines.iter().any(|l| !l.words.is_empty()) { 2.6 } else { 1.7 };
    lyrics("Better Lyrics", rank, lines)
}

async fn ytmusic(ctx: &Ctx, id: &str) -> Option<Lyrics> {
    let lines: Vec<Line> = ytm::lyrics(ctx, id).await.ok()?.into_iter().map(|(t, text)| Line::new(t, text.trim_matches('♪').trim())).collect();
    let rank = if lines.first()?.t.is_some() { 1.9 } else { 0.9 };
    lyrics("YouTube Music", rank, lines)
}

async fn from_captions(ctx: &Ctx, url: &str) -> Option<Lyrics> {
    let v = json(ctx, url, &[]).await.ok()?;
    let lines = v["events"].as_array()?.iter().filter_map(|e| {
        let text: String = e["segs"].as_array()?.iter().filter_map(|s| s["utf8"].as_str()).collect();
        let text = text.replace('\n', " ").trim_matches(|c: char| c == '♪' || c.is_whitespace()).to_string();
        (!text.is_empty()).then(|| Line::new(e["tStartMs"].as_f64().map(|t| t / 1000.0), text))
    }).collect();
    lyrics("Video captions", 0.5, lines)
}

/// `ahead` of the song, before it is known where that comes from: only words that leave no doubt, or nothing.
/// Good ones are not kept waiting for the slower sources, unless `every` one is asked for.
pub async fn find(ctx: &Ctx, t: &Track, video: Option<String>, caps: Option<String>, ahead: bool, every: bool) -> Vec<Lyrics> {
    let title = clean_title(&t.title);
    let artist = t.artist.split([',', '&', '•']).next().unwrap_or_default().trim();
    let yt = async { match &video { Some(id) => ytmusic(ctx, id).await.into_iter().collect(), None => vec![] } };
    let mut asked: FuturesUnordered<BoxFuture<Vec<Lyrics>>> = FuturesUnordered::new();
    asked.push(lrclib(ctx, t, &title, artist).boxed());
    asked.push(netease(ctx, t, &title, artist).boxed());
    asked.push(yt.boxed());
    asked.push(async { better(ctx, t, &title, artist).await.into_iter().collect() }.boxed());
    let (mut all, mut until): (Vec<Lyrics>, _) = (vec![], Instant::now() + Duration::from_secs(20));
    while let Ok(Some(found)) = tokio::time::timeout_at(until, asked.next()).await {
        all.extend(found);
        let best = all.iter().map(|l| l.rank).fold(0.0, f64::max);
        let more = if every || best < 1.9 { continue } else if best > 2.5 { 120 } else { 900 }; // nothing ranks above 2.6
        until = until.min(Instant::now() + Duration::from_millis(more));
    }
    drop(asked);
    if ahead && !all.iter().any(|l| l.rank >= 1.9 || l.instrumental) { return vec![] }
    if all.is_empty() {
        // Last resort: subtitles of what is playing, then of the song's own video.
        #[cfg_attr(feature = "phone-core", allow(unused_mut))]
        let mut found = match &caps { Some(u) => from_captions(ctx, u).await, None => None };
        #[cfg(not(feature = "phone-core"))]
        if found.is_none() {
            if let Ok(v) = ytdlp::info(&video_for(t, &title).await.unwrap_or_default(), false).await {
                if let Some(u) = captions(&v) { found = from_captions(ctx, &u).await }
            }
        }
        all.extend(found);
    }
    all.sort_by(|a, b| b.rank.total_cmp(&a.rank));
    all.dedup_by(|a, b| a.source == b.source && a.lines.len() == b.lines.len());
    all.truncate(8);
    all
}

#[cfg(not(feature = "phone-core"))]
async fn video_for(t: &Track, title: &str) -> Option<String> {
    let v = ytdlp::list(&format!("ytsearch5:{} {title}", t.artist)).await.ok()?;
    crate::links::entries(&v).into_iter().find(|r| score(t, &r.title, &r.artist, r.duration) > 0.6)
        .map(|r| format!("https://www.youtube.com/watch?v={}", r.id.trim_start_matches("yt:")))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn reads_lrc() {
        let l = parse_lrc("[ar:Someone]\n[00:12.50]first\n[01:00.00][00:30.00]twice\n[00:40:25]odd stamp");
        let got: Vec<_> = l.iter().map(|l| (l.t.unwrap(), l.text.as_str())).collect();
        assert_eq!(got, vec![(12.5, "first"), (30.0, "twice"), (40.25, "odd stamp"), (60.0, "twice")]);
    }

    #[test]
    fn reads_word_timed_xml() {
        let x = r#"<tt xmlns="http://www.w3.org/ns/ttml" xmlns:ttm="m"><body dur="3:01.812"><div><p begin="5.6" end="8.9"><span begin="5.6" end="5.8">In</span> <span begin="5.8" end="6.0">Mil</span><span begin="6.0" end="6.2">ly</span> <span ttm:role="x-bg"><span begin="7.0" end="1:07.4">(Rock)</span></span></p></div></body></tt>"#;
        let (l, length) = parse_ttml(x).unwrap();
        assert_eq!((length, l[0].t, l[0].text.as_str()), (181.812, Some(5.6), "In Milly (Rock)"));
        assert_eq!(l[0].words, vec![(5.6, 5.8, "In ".into()), (5.8, 6.0, "Mil".into()), (6.0, 6.2, "ly ".into()), (7.0, 67.4, "(Rock)".into())]);
    }

    #[test]
    fn reads_netease_words() {
        let l = parse_yrc("{\"t\":0,\"c\":[]}\n[1000,900](1000,300,0)Hop (1300,200,0)up (what)(1500,400,0) out");
        assert_eq!(l.len(), 1);
        assert_eq!(l[0].words, vec![(1.0, 1.3, "Hop ".into()), (1.3, 1.5, "up (what)".into()), (1.5, 1.9, " out".into())]);
    }
}
