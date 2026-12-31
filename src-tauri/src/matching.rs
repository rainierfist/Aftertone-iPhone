use crate::model::Track;
use std::collections::HashSet;

/// Words that mark a different recording of the same song.
const VARIANTS: &[&str] = &[
    "live", "remix", "instrumental", "karaoke", "cover", "slowed", "sped", "acoustic", "nightcore",
    "8d", "reverb", "demo", "tribute", "acapella", "mashup", "bootleg", "rework", "edit", "speed",
];

fn tokens(s: &str) -> Vec<String> {
    s.to_lowercase()
        .replace(['\'', '’'], "")
        .split(|c: char| !c.is_alphanumeric())
        .filter(|w| !w.is_empty())
        .map(String::from)
        .collect()
}

/// Drops "(feat. X)", "[Official Video]", "- Remastered 2011" and similar trimmings.
pub fn clean_title(s: &str) -> String {
    const NOISE: &[&str] = &["feat", "ft.", "with ", "official", "audio", "video", "lyric", "visualizer", "remaster", "explicit", "prod"];
    let noisy = |t: &str| {
        let t = t.trim().to_lowercase();
        NOISE.iter().any(|n| t.starts_with(n)) || t.contains("remaster") || t.contains("official")
    };
    let mut out = String::new();
    let mut rest = s;
    while let Some(open) = rest.find(['(', '[']) {
        let Some(close) = rest[open..].find([')', ']']).map(|i| open + i) else { break };
        out.push_str(&rest[..open]);
        if !noisy(&rest[open + 1..close]) {
            out.push_str(&rest[open..=close]);
        }
        rest = &rest[close + 1..];
    }
    out.push_str(rest);
    if let Some(i) = out.rfind(" - ") {
        if noisy(&out[i + 3..]) {
            out.truncate(i);
        }
    }
    let lower = out.to_lowercase();
    if let Some(i) = lower.find(" feat. ").or_else(|| lower.find(" ft. ")) {
        if out.is_char_boundary(i) {
            out.truncate(i);
        }
    }
    let out = out.split_whitespace().collect::<Vec<_>>().join(" ");
    if out.is_empty() { s.trim().to_string() } else { out }
}

pub fn canonical(name: &str) -> &str {
    if name.trim().eq_ignore_ascii_case("Muhammad Tulus") { "Tulus" } else { name }
}

// Keep explicit source choices intact. The catalogue release is Views (174s).
pub fn verified_sources(t: &Track) -> &'static [&'static str] {
    let lead = t.artist.split([',', '&']).next().unwrap_or("").trim();
    if t.pin.is_none() && lead.eq_ignore_ascii_case("Drake")
        && clean_title(&t.title).eq_ignore_ascii_case("One Dance")
        && (!t.id.contains(':') || matches!(t.id.split(':').next(), Some("dz"|"sp"|"ap"))
            || matches!(t.id.as_str(),"yt:4IbRT6Vfl_U"|"yt:5LFB3qdmZBM")) {
        &["uY_uUGMa6Ag","ki0Ocze98U8","FOqKN-ouAUE"]
    } else { &[] }
}

pub fn exact_query(t: &Track, query: &str) -> bool {
    let q = tokens(query);
    !q.is_empty() && [t.title.clone(), format!("{} {}", t.artist, t.title),
        format!("{} {}", t.title, t.artist)].iter().any(|s| tokens(s) == q)
}

/// Share of the smaller word set found in the larger, softened by how much extra there is.
fn overlap(a: &str, b: &str) -> f64 {
    let (a, b): (HashSet<_>, HashSet<_>) = (tokens(a).into_iter().collect(), tokens(b).into_iter().collect());
    if a.is_empty() || b.is_empty() {
        return 0.0;
    }
    let shared = a.intersection(&b).count() as f64;
    0.6 * shared / a.len().min(b.len()) as f64 + 0.4 * shared / a.len().max(b.len()) as f64
}

/// 0 = not the same recording, up to 1 = certain. `extra` is text such as the uploader name.
pub fn score(want: &Track, title: &str, artist: &str, duration: f64) -> f64 {
    let (wt, gt) = (clean_title(&want.title), clean_title(title));
    let variants = |s: &str| tokens(s).into_iter().filter(|w| VARIANTS.contains(&w.as_str())).collect::<HashSet<_>>();
    if variants(&want.title) != variants(title) {
        return 0.0;
    }
    // Video titles often read "Artist - Title", so the title may be found inside a longer one.
    let t = overlap(&wt, &gt).max(overlap(&format!("{} {}", want.artist, wt), &gt));
    let credit = overlap(canonical(&want.artist), canonical(artist));
    if credit == 0.0 && !artist.is_empty() && !want.artist.is_empty()
        && !title.contains(" - ") { return 0.0; }
    let a = credit.max(overlap(&want.artist, title) * 0.9);
    if t < 0.55 || a < 0.3 {
        return 0.0;
    }
    let d = if want.duration > 0.0 && duration > 0.0 {
        let off = (want.duration - duration).abs();
        if off > 20.0 {
            return 0.0;
        }
        1.0 - off / 20.0
    } else {
        0.5
    };
    0.45 * t + 0.25 * a + 0.3 * d
}

/// Shows every song once. The same recording often comes as a single, on its album and in a clean cut;
/// the row that stays is the original with the most known about it. Karaoke and tribute versions go
/// last unless `query` asks for them.
pub fn tidy(list: Vec<Track>, query: &str) -> Vec<Track> {
    let worth = |t: &Track| {
        let album = clean_title(&t.album).to_lowercase();
        let own = !album.is_empty() && album != clean_title(&t.title).to_lowercase(); // an album rather than a single
        let mixed = ["hits", "best of", "vol.", "playlist"].iter().any(|w| album.contains(w));
        4 * i32::from(t.explicit) + 2 * i32::from(t.isrc.is_some()) + i32::from(own) - 2 * i32::from(mixed)
    };
    let mut out: Vec<Track> = vec![];
    for t in list {
        match out.iter_mut().find(|o| same_song(o, &t)) {
            Some(o) => if worth(&t) > worth(o) { *o = t },
            None => out.push(t),
        }
    }
    copies_last(out, query)
}

pub fn same_song(a: &Track, b: &Track) -> bool {
    tokens(&clean_title(&a.title)) == tokens(&clean_title(&b.title)) && overlap(&a.artist, &b.artist) >= 0.6
        && (a.duration == 0.0 || b.duration == 0.0 || (a.duration - b.duration).abs() <= 5.0)
}

/// Karaoke and tribute versions behind everything else, unless `query` asks for them.
pub fn copies_last(mut list: Vec<Track>, query: &str) -> Vec<Track> {
    const COPIES: &[&str] = &["karaoke", "originally performed", "made popular", "in the style of", "tribute", "sing2piano"];
    let copy = |t: &Track| { let s = format!("{} {} {}", t.title, t.artist, t.album).to_lowercase(); COPIES.iter().any(|c| s.contains(c)) };
    let query = query.to_lowercase();
    if !["karaoke", "instrumental", "cover", "piano"].iter().any(|w| query.contains(w)) {
        list.sort_by_key(copy); // keeps the order otherwise
    }
    list
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn original_recording() {
        let mut t = Track { title:"One Dance".into(), artist:"Drake".into(), duration:174., id:"dz:124603270".into(), ..Default::default() };
        assert!(exact_query(&t,"one dance drake"));
        assert_eq!(verified_sources(&t).len(), 3);
        assert_eq!(score(&t,"One Dance","Drake",227.),0.);
        assert_eq!(score(&t,"One Dance (Drake)","Other Singer",174.),0.);
        assert_eq!(score(&t,"One Dance (Speed)","Drake",174.),0.);
        t.title.push_str(" (Remix)");
        assert!(verified_sources(&t).is_empty());
    }

    #[test]
    fn one_row_per_song() {
        let t = |title: &str, artist: &str, album: &str, duration: f64, explicit: bool| Track { album: album.into(), explicit, ..want(title, artist, duration) };
        let rex = "Rex Orange County";
        let out = tidy(vec![
            t("Pluto Projector", rex, "Pluto Projector", 267.0, false), t("Pluto Projector", rex, "Pony", 267.0, false),
            t("Pluto Projector (Originally Performed by Rex Orange County)", "Hit The Button Karaoke", "Karaoke Picks, Vol. 113", 266.0, false),
            t("Pluto Projector (Live at Radio City Music Hall)", rex, "Live at Radio City Music Hall", 289.0, false),
            t("Creepin'", "Metro Boomin", "HEROES", 221.0, false), t("Creepin' (feat. 21 Savage)", "Metro Boomin", "HEROES", 221.0, true),
        ], "pluto projector");
        let seen: Vec<_> = out.iter().map(|t| (t.album.as_str(), t.explicit)).collect();
        assert_eq!(seen, [("Pony", false), ("Live at Radio City Music Hall", false), ("HEROES", true), ("Karaoke Picks, Vol. 113", false)]);
    }

    fn want(title: &str, artist: &str, duration: f64) -> Track {
        Track { title: title.into(), artist: artist.into(), duration, ..Default::default() }
    }

    #[test]
    fn cleans_titles() {
        assert_eq!(clean_title("Timeless (feat. Playboi Carti)"), "Timeless");
        assert_eq!(clean_title("Magnolia (Official Video)"), "Magnolia");
        assert_eq!(clean_title("Here Comes The Sun - Remastered 2009"), "Here Comes The Sun");
        assert_eq!(clean_title("Sky (Intro)"), "Sky (Intro)");
        assert_eq!(clean_title("(Official)"), "(Official)");
    }

    #[test]
    fn prefers_the_original() {
        let w = want("Magnolia", "Playboi Carti", 182.0);
        let original = score(&w, "Magnolia", "Playboi Carti", 182.0);
        assert!(original > 0.95);
        assert!(original > score(&w, "Playboi Carti - Magnolia (Official Video)", "Playboi Carti", 199.0));
        assert_eq!(score(&w, "Magnolia (Instrumental)", "Cardo Grandz", 182.0), 0.0);
        assert_eq!(score(&w, "Magnolia (slowed + reverb)", "Playboi Carti", 190.0), 0.0);
        assert_eq!(score(&w, "Wir ticken", "Samra & Capital Bra", 227.0), 0.0);
    }

    #[test]
    fn keeps_wanted_variants() {
        let w = want("Creep (Acoustic)", "Radiohead", 259.0);
        assert!(score(&w, "Creep (Acoustic)", "Radiohead", 259.0) > 0.9);
        assert_eq!(score(&w, "Creep", "Radiohead", 239.0), 0.0);
    }

    #[test]
    fn matches_non_latin() {
        let w = want("夜に駆ける", "YOASOBI", 261.0);
        assert!(score(&w, "夜に駆ける", "YOASOBI", 261.0) > 0.95);
    }
}
