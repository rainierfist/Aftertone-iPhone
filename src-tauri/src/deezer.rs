//! Public Deezer catalogue: search, charts, albums and artists with original artwork. No account.
use crate::model::{Card, Collection, Track};
use crate::{Ctx, R};
use serde_json::{json, Value};

async fn get(ctx: &Ctx, path: impl std::fmt::Display, query: &[(&str, &str)]) -> R<Value> {
    let mut tries = 0;
    loop {
        let v: Value = ctx.http.get(format!("https://api.deezer.com{path}")).query(query).send().await
            .map_err(|e| e.to_string())?.json().await.map_err(|e| e.to_string())?;
        match v["error"]["message"].as_str() {
            // Deezer allows 50 requests in 5 seconds; a moment later there is room again.
            Some(_) if v["error"]["code"] == 4 && tries < 4 => {
                tries += 1;
                tokio::time::sleep(std::time::Duration::from_millis(1300)).await;
            }
            Some(m) => return Err(format!("The catalogue did not answer: {m}")),
            None => return Ok(v),
        }
    }
}

pub fn s(v: &Value) -> String {
    v.as_str().unwrap_or_default().to_string()
}

fn list(v: &Value) -> &[Value] {
    v["data"].as_array().map(Vec::as_slice).unwrap_or_default()
}

fn track(v: &Value) -> Track {
    Track {
        id: format!("dz:{}", v["id"]),
        title: s(&v["title"]),
        artist: s(&v["artist"]["name"]),
        artist_id: v["artist"]["id"].as_u64(),
        album: s(&v["album"]["title"]),
        album_id: v["album"]["id"].as_u64(), album_url: None,
        art: s(&v["album"]["cover_xl"]),
        duration: v["duration"].as_f64().unwrap_or(0.0),
        isrc: v["isrc"].as_str().map(String::from),
        explicit: v["explicit_lyrics"].as_bool().unwrap_or(false),
        pin: None,
    }
}

fn tracks(v: &Value) -> Vec<Track> {
    list(v).iter().map(track).collect()
}

/// The release people mean when a song came out more than once: the most played. A later recording of it or a
/// collection often carries the very same names.
fn original<'a>(known: &'a Value, like: &Track) -> Option<&'a Value> {
    let same = |v: &&Value| {
        let k = track(v);
        crate::matching::score(like, &k.title, &k.artist, k.duration) > 0.85 && (like.duration == 0.0 || (like.duration - k.duration).abs() <= 5.0)
    };
    list(known).iter().rev().filter(same).max_by_key(|v| v["rank"].as_u64()) // the first of equals
}

/// The people in a name like "One & Another", which is not one artist but a pair listed together once.
fn people(name: &str) -> Vec<String> {
    [" & ", ", ", " feat. ", " x "].iter().fold(vec![name.to_string()], |all, mark| all.iter().flat_map(|n| n.split(mark)).map(|n| n.trim().to_string()).collect())
}

/// Artists of a search. A pair without any release of its own gives way to the people in it, unless they are there.
async fn artists(ctx: &Ctx, q: &str) -> R<Vec<Card>> {
    let found = get(ctx, "/search/artist", &[("q", q), ("limit", "12")]).await?;
    let pair = |a: &&Value| a["nb_album"] == 0 && people(&s(&a["name"])).len() > 1;
    let (pairs, real): (Vec<&Value>, Vec<&Value>) = list(&found).iter().partition(pair);
    let mut real = cards(&json!({ "data": real }), "artist");
    let mut names: Vec<(String, String)> = vec![];
    for name in pairs.iter().flat_map(|a| people(&s(&a["name"]))) {
        let there = |n: &str| n.to_lowercase() == name.to_lowercase();
        if !real.iter().any(|a| there(&a.title)) && !names.iter().any(|n| there(&n.0)) { names.push((name, String::new())) }
    }
    names.truncate(4);
    real.extend(find_cards(ctx, "artist", names).await);
    real.truncate(10);
    Ok(real)
}

fn cards(v: &Value, kind: &'static str) -> Vec<Card> {
    list(v).iter().map(|c| Card {
        kind,
        id: c["id"].as_u64().unwrap_or(0),
        title: if kind == "artist" { s(&c["name"]) } else { s(&c["title"]) },
        subtitle: match kind {
            "album" => c["artist"]["name"].as_str().map(String::from)
                .unwrap_or_else(|| s(&c["release_date"]).chars().take(4).collect()),
            "playlist" => c["nb_tracks"].as_u64().map_or("Playlist".into(), |n| format!("{n} songs")),
            _ => "Artist".into(),
        },
        art: [&c["cover_big"], &c["picture_big"]].iter().find_map(|a| a.as_str()).unwrap_or_default().into(),
        form: c["record_type"].as_str().map(String::from),
        date: c["release_date"].as_str().map(String::from),
        fans: c["fans"].as_u64().unwrap_or(0),
        ..Default::default()
    }).collect()
}

pub async fn catalogue(ctx: &Ctx, query: &str) -> R<Vec<Track>> {
    let v = get(ctx, "/search", &[("q", crate::matching::canonical(query)), ("limit","40")]).await?;
    Ok(crate::matching::tidy(tracks(&v), query))
}

pub async fn playlists(ctx: &Ctx, query: &str) -> R<Vec<Card>> {
    Ok(cards(&get(ctx, "/search/playlist", &[("q", query), ("limit", "24")]).await?, "playlist"))
}

/// Songs come in YouTube Music's order, which copes far better with loose wording; the catalogue
/// adds links, recording codes and large covers to the ones it knows, plus albums and artists.
pub async fn search(ctx: &Ctx, q: &str) -> R<Value> {
    search_with_budget(ctx, q, None).await
}

pub async fn search_with_budget(ctx: &Ctx, q: &str, budget: Option<std::time::Duration>) -> R<Value> {
    async fn within<T>(budget: Option<std::time::Duration>, provider: impl std::future::Future<Output = R<T>>) -> R<T> {
        match budget {
            Some(time) => tokio::time::timeout(time, provider).await.map_err(|_| "Search provider timed out".to_string())?,
            None => provider.await,
        }
    }
    let q = crate::matching::canonical(q);
    let [songs, albums] = ["40", "12"].map(|n| [("q", q), ("limit", n)]);
    let (yt, t, al, ar) = futures::join!(
        within(budget, crate::ytm::search(ctx, q)),
        within(budget, get(ctx, "/search", &songs)),
        within(budget, get(ctx, "/search/album", &albums)),
        within(budget, artists(ctx, q)),
    );
    if yt.is_err() && t.is_err() && al.is_err() && ar.is_err() {
        return Err("Search services are temporarily unavailable".into());
    }
    let t = t.unwrap_or_default();
    let (known, all) = (tracks(&t), t);
    let found: Vec<Track> = match yt {
        Ok(list) if !list.is_empty() => list.into_iter().map(|mut t| {
            if let Some(k) = original(&all, &t).map(track) {
                t.describe(&k);
                t.artist = crate::matching::canonical(&k.artist).to_string();
            }
            t
        }).collect(),
        _ => known.clone(),
    };
    // Prefer the catalogue recording over an extended upload of the same title.
    let mut ranked = Vec::new();
    // Keep an exact catalogue hit even when the audio search only returns covers.
    if let Some(first) = known.first().filter(|t| crate::matching::exact_query(t, q)) {
        ranked.push(original(&all, first).map(track).unwrap_or_else(|| first.clone()));
    }
    for t in found {
        if let Some(original) = known.iter().find(|k| k.title.eq_ignore_ascii_case(&t.title)
            && crate::matching::canonical(&k.artist).eq_ignore_ascii_case(crate::matching::canonical(&t.artist))
            && k.duration > 0.0 && t.duration > 0.0 && (t.duration - k.duration).abs() > 15.0) {
            ranked.push(original.clone());
        } else {
            ranked.push(t);
        }
    }
    Ok(json!({ "tracks": crate::matching::tidy(ranked, q), "albums": cards(&al.unwrap_or_default(), "album"), "artists": ar.unwrap_or_default() }))
}

/// An artist the listener plays or searches for.
#[derive(serde::Deserialize)]
pub struct Seed { id: Option<u64>, name: String }

/// One from each list in turn, each song or card once.
fn blend<T>(lists: Vec<Vec<T>>, key: impl Fn(&T) -> String, most: usize) -> Vec<T> {
    let mut seen = std::collections::HashSet::new();
    let mut lists: Vec<_> = lists.into_iter().map(Vec::into_iter).collect();
    let mut out = vec![];
    while out.len() < most {
        let round: Vec<T> = lists.iter_mut().filter_map(Iterator::next).collect();
        if round.is_empty() { break }
        out.extend(round.into_iter().filter(|t| seen.insert(key(t))));
    }
    out.truncate(most);
    out
}

/// Catalogue cards for names from another service, skipping the ones Deezer does not know.
pub async fn find_cards(ctx: &Ctx, kind: &'static str, names: Vec<(String, String)>) -> Vec<Card> {
    let found = names.into_iter().map(|(name, artist)| async move {
        let q = format!("{name} {artist}");
        let v = get(ctx, format!("/search/{kind}"), &[("q", q.trim()), ("limit", "5")]).await.ok()?;
        cards(&v, kind).into_iter().find(|c| c.title.to_lowercase() == name.to_lowercase() && (artist.is_empty() || c.subtitle.to_lowercase() == artist.to_lowercase()))
    });
    futures::future::join_all(found).await.into_iter().flatten().collect()
}

/// Everything around one artist: similar artists, songs in the same vein, newest albums by date.
pub async fn artist_radio(ctx: &Ctx, seed: Seed) -> R<Vec<Track>> {
    let id = match seed.id {
        Some(id) => id,
        None => find_cards(ctx, "artist", vec![(seed.name, String::new())])
            .await.first().ok_or("Artist unavailable")?.id,
    };
    Ok(tracks(&get(ctx, format!("/artist/{id}/radio"), &[("limit", "20")]).await?))
}

async fn around(ctx: &Ctx, seed: &Seed) -> Option<(Vec<Card>, Vec<Track>, Vec<(String, Card)>)> {
    let id = match seed.id {
        Some(id) => id,
        None => find_cards(ctx, "artist", vec![(seed.name.clone(), String::new())]).await.first()?.id,
    };
    let (related, radio, albums) = futures::join!(
        get(ctx, format!("/artist/{id}/related"), &[("limit", "8")]),
        get(ctx, format!("/artist/{id}/radio"), &[("limit", "14")]),
        get(ctx, format!("/artist/{id}/albums"), &[("limit", "60")]),
    );
    let albums = albums.unwrap_or_default();
    let mut dated: Vec<_> = list(&albums).iter().map(|a| s(&a["release_date"])).zip(cards(&albums, "album")).collect();
    dated.sort_by(|a, b| b.0.cmp(&a.0));
    dated.truncate(3);
    for (_, c) in &mut dated { c.subtitle = seed.name.clone() }
    Some((cards(&related.unwrap_or_default(), "artist"), tracks(&radio.unwrap_or_default()), dated))
}

/// Charts for Indonesia and the whole world, never for wherever the connection happens to be, and
/// what goes with the artists in `seeds`.
const INDONESIA: &str = "37i9dQZEVXbObFQZ3JLcXt";
/// Spotify's daily charts: the place, its code and the playlist.
const CHARTS: &[(&str, &str, &str)] = &[
    ("Indonesia", "id", INDONESIA), ("Global", "global", "37i9dQZEVXbMDoHDwVN2tF"), ("USA", "us", "37i9dQZEVXbLRQDuF5jeBp"),
    ("UK", "gb", "37i9dQZEVXbLnolsZ8PSNw"), ("Korea", "kr", "37i9dQZEVXbNxXF4SkHj9F"), ("Malaysia", "my", "37i9dQZEVXbJlfUljuZExa"),
    ("Singapore", "sg", "37i9dQZEVXbK4gjvS1FjPY"), ("Philippines", "ph", "37i9dQZEVXbNBz9cRCSFkY"), ("Australia", "au", "37i9dQZEVXbJPcfkRz0wJ0"),
    ("Canada", "ca", "37i9dQZEVXbKj23U1GF4IR"), ("India", "in", "37i9dQZEVXbLZ52XmnySJg"), ("Germany", "de", "37i9dQZEVXbJiZcmkrIHGU"),
    ("Italy", "it", "37i9dQZEVXbIQnj7RRhdSX"), ("Spain", "es", "37i9dQZEVXbNFJfN1Vw8d9"), ("Mexico", "mx", "37i9dQZEVXbO3qyFxbkOE1"),
];

pub async fn home(ctx: &Ctx, seeds: Vec<Seed>) -> R<Value> {
    // Spotify's own Top 50. Should it not answer, Apple's and Deezer's charts stand in.
    let indonesia = async {
        let mut songs = crate::links::spotify_chart(ctx, INDONESIA).await;
        if songs.is_empty() {
            let chart = crate::links::indonesia(ctx, "songs").await.unwrap_or_default();
            let ids = chart.iter().map(|c| c.0.as_str()).collect::<Vec<_>>().join(",");
            songs = crate::links::apple_songs(ctx, &ids, "id").await.unwrap_or_default().0;
            songs.sort_by_key(|t| chart.iter().position(|c| t.id[3..] == c.0));
        }
        let mut names: Vec<(String, String)> = vec![];
        for t in &songs {
            let name = t.artist.split([',', '&']).next().unwrap_or_default().trim().to_string();
            if !names.iter().any(|n| n.0 == name) { names.push((name, String::new())) }
        }
        names.truncate(8);
        (songs, find_cards(ctx, "artist", names).await)
    };
    let albums = async {
        let chart = crate::links::indonesia(ctx, "albums").await.unwrap_or_default();
        find_cards(ctx, "album", chart.into_iter().take(18).map(|(_, name, artist)| (name, artist)).collect()).await
    };
    let world = async {
        let songs = crate::links::spotify_chart(ctx, "37i9dQZEVXbMDoHDwVN2tF").await;
        if !songs.is_empty() { return songs.into_iter().take(20).collect() }
        tracks(&get(ctx, "/playlist/3155776842/tracks", &[("limit", "20")]).await.unwrap_or_default())
    };
    let (world, (songs, artists), albums, near) = futures::join!(
        world, indonesia, albums, futures::future::join_all(seeds.iter().take(3).map(|x| around(ctx, x))),
    );
    if world.is_empty() && songs.is_empty() {
        return Err("No connection to the charts".into());
    }
    let playlists: Vec<Card> = CHARTS.iter().map(|(place, code, id)| Card {
        kind: "link", title: format!("Top 50 {place}"), subtitle: "Spotify chart, daily".into(),
        art: format!("https://charts-images.scdn.co/assets/locale_en/regional/daily/region_{code}_default.jpg"),
        url: Some(format!("https://open.spotify.com/playlist/{id}")), ..Default::default()
    }).collect();

    let (mut related, mut radio, mut fresh) = (vec![], vec![], vec![]);
    for (a, b, c) in near.into_iter().flatten() { related.push(a); radio.push(b); fresh.extend(c) }
    fresh.sort_by(|a: &(String, Card), b| b.0.cmp(&a.0));
    let fresh: Vec<Card> = fresh.into_iter().map(|x| x.1).collect();
    let id = |c: &Card| c.id.to_string();
    let mut like = blend(related, id, 16);
    like.retain(|c| !seeds.iter().any(|x| x.id == Some(c.id) || x.name.eq_ignore_ascii_case(&c.title)));
    let releases = blend(vec![fresh.into_iter().chain(albums.iter().cloned()).collect()], id, 18);
    Ok(json!({
        "picked": crate::matching::tidy(blend(radio, |t| t.id.clone(), 24), ""), "like": like, "releases": releases,
        "indonesia": songs, "artists": artists, "albums": albums, "playlists": playlists, "world": world,
    }))
}

pub async fn album(ctx: &Ctx, id: u64) -> R<Collection> {
    let (a, t) = futures::try_join!(
        get(ctx, format!("/album/{id}"), &[]),
        get(ctx, format!("/album/{id}/tracks"), &[("limit", "300")]),
    )?;
    let mut tracks = tracks(&t);
    for t in &mut tracks {
        t.album = s(&a["title"]);
        t.album_id = Some(id);
        t.art = s(&a["cover_xl"]);
    }
    Ok(Collection {
        kind: "Album".into(), title: s(&a["title"]), subtitle: s(&a["artist"]["name"]),
        detail: [s(&a["release_date"]).chars().take(4).collect(), s(&a["label"])].into_iter()
            .filter(|x: &String| !x.is_empty()).collect::<Vec<_>>().join(", "),
        art: s(&a["cover_xl"]), artist_id: a["artist"]["id"].as_u64(), count: None, tracks,
    })
}

pub async fn playlist(ctx: &Ctx, id: u64) -> R<Collection> {
    let (p, t) = futures::try_join!(
        get(ctx, format!("/playlist/{id}"), &[("limit", "1")]),
        get(ctx, format!("/playlist/{id}/tracks"), &[("limit", "1000")]),
    )?;
    Ok(Collection {
        kind: "Playlist".into(), title: s(&p["title"]), subtitle: s(&p["creator"]["name"]),
        detail: s(&p["description"]), art: s(&p["picture_xl"]), artist_id: None, count: None, tracks: tracks(&t),
    })
}

/// An artist's page. The releases come most liked first, each once.
pub async fn artist(ctx: &Ctx, id: u64) -> R<Value> {
    let (a, top, albums, related) = futures::try_join!(
        get(ctx, format!("/artist/{id}"), &[]),
        get(ctx, format!("/artist/{id}/top"), &[("limit", "20")]),
        get(ctx, format!("/artist/{id}/albums"), &[("limit", "100")]),
        get(ctx, format!("/artist/{id}/related"), &[("limit", "12")]),
    )?;
    if let (true, [lead, _, ..]) = (list(&albums).is_empty(), people(&s(&a["name"])).as_slice()) {
        if let Some(lead) = find_cards(ctx, "artist", vec![(lead.clone(), String::new())]).await.first().filter(|c| c.id != id) {
            return Box::pin(artist(ctx, lead.id)).await;
        }
    }
    let mut albums = cards(&albums, "album");
    albums.sort_by_key(|c| std::cmp::Reverse(c.fans));
    let mut seen = std::collections::HashSet::new();
    albums.retain(|c| seen.insert((c.title.to_lowercase(), c.form.clone())));
    Ok(json!({
        "id": id, "name": a["name"], "art": a["picture_xl"], "fans": a["nb_fan"],
        "tracks": crate::matching::tidy(tracks(&top), ""), "albums": albums, "related": cards(&related, "artist"),
    }))
}

/// A radio of the artist, then the playlists Spotify's page about them shows. `known` is their id there.
pub async fn featuring(ctx: &Ctx, id: u64, name: &str, art: &str, known: Option<&str>) -> Vec<Card> {
    let mut out = vec![Card { kind: "mix", id, title: format!("{name} radio"), subtitle: "Radio".into(), art: art.into(), ..Default::default() }];
    if let Some(known) = known { out.extend(crate::links::spotify_around(ctx, known).await) }
    out
}

/// The radio of an artist: their songs among ones like them.
pub async fn mix(ctx: &Ctx, id: u64) -> R<Collection> {
    let (a, t) = futures::try_join!(
        get(ctx, format!("/artist/{id}"), &[]),
        get(ctx, format!("/artist/{id}/radio"), &[("limit", "40")]),
    )?;
    Ok(Collection {
        kind: "Radio".into(), title: format!("{} radio", s(&a["name"])), subtitle: s(&a["name"]),
        art: s(&a["picture_xl"]), artist_id: Some(id), tracks: tracks(&t), ..Default::default()
    })
}

/// Albums of others with a song this artist is a guest on, the most played first.
pub async fn appears(ctx: &Ctx, name: &str) -> R<Vec<Card>> {
    let me = name.to_lowercase();
    let v = get(ctx, "/search", &[("q", format!("track:\"feat. {name}\"").as_str()), ("limit", "100"), ("order", "RANKING")]).await?;
    let mut hits: Vec<&Value> = list(&v).iter().filter(|t| {
        let title = s(&t["title"]).to_lowercase();
        s(&t["artist"]["name"]).to_lowercase() != me && title.find("feat").is_some_and(|i| title[i..].contains(&me))
    }).collect();
    hits.sort_by_key(|t| std::cmp::Reverse(t["rank"].as_u64()));
    let mut seen = std::collections::HashSet::new();
    Ok(hits.into_iter().filter(|t| seen.insert(s(&t["album"]["title"]).to_lowercase())).take(12).map(|t| Card {
        kind: "album", id: t["album"]["id"].as_u64().unwrap_or(0), title: s(&t["album"]["title"]),
        subtitle: s(&t["artist"]["name"]), art: s(&t["album"]["cover_big"]), ..Default::default()
    }).collect())
}

/// The photo of a song's artist, by id or by exact name. Empty when Deezer has none.
pub async fn portrait(ctx: &Ctx, id: Option<u64>, name: &str) -> R<Value> {
    let a = match id {
        Some(id) => get(ctx, format!("/artist/{id}"), &[]).await?,
        None => {
            let found = get(ctx, "/search/artist", &[("q", name), ("limit", "5")]).await?;
            list(&found).iter().find(|a| s(&a["name"]).to_lowercase() == name.trim().to_lowercase()).cloned().unwrap_or_default()
        }
    };
    let art = s(&a["picture_xl"]);
    Ok(json!(if art.contains("/artist//") { String::new() } else { art })) // a missing photo is a grey figure
}

/// The cover of an artist's best known song, for one nobody has a photo of.
pub async fn cover_by(ctx: &Ctx, name: &str) -> R<String> {
    let v = get(ctx, "/search", &[("q", name), ("limit", "10")]).await?;
    let me = name.trim().to_lowercase();
    Ok(list(&v).iter().find(|t| s(&t["artist"]["name"]).to_lowercase() == me).map(|t| s(&t["album"]["cover_big"])).unwrap_or_default())
}

pub async fn single(ctx: &Ctx, id: &str) -> R<Track> {
    Ok(track(&get(ctx, format!("/track/{id}"), &[]).await?))
}

/// Finds the catalogue entry for a song known only by name, for its ISRC, ids and artwork.
pub async fn lookup(ctx: &Ctx, want: &Track) -> Option<Track> {
    let q = format!("{} {}", want.artist, crate::matching::clean_title(&want.title));
    let found = get(ctx, "/search", &[("q", &q), ("limit", "10")]).await.ok()?;
    // The right album breaks ties, then the order Deezer gave (max_by keeps the last, hence rev).
    let mut best = tracks(&found).into_iter().rev()
        .map(|t| (crate::matching::score(want, &t.title, &t.artist, t.duration) + 0.1 * f64::from(t.album.eq_ignore_ascii_case(&want.album)), t))
        .filter(|(sc, _)| *sc > 0.7)
        .max_by(|a, b| a.0.total_cmp(&b.0))?.1;
    if want.album.is_empty() { if let Some(o) = original(&found, &best) { best = track(o) } }
    if best.isrc.is_none() {
        best.isrc = single(ctx, best.id.trim_start_matches("dz:")).await.ok()?.isrc;
    }
    Some(best)
}
