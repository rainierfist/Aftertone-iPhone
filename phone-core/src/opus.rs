//! YouTube's better sound is Opus in a WebM file, which iOS cannot open. It does play Opus in an MP4. The first
//! kilobytes of the WebM hold a table of its pieces, ten seconds each, and that is enough to say how the same song
//! looks as an MP4: a head, then one fragment for each piece, whose place and size are known before it is fetched.
//! The packets of sound themselves are copied untouched.
use base64::{engine::general_purpose::STANDARD as B64, Engine};
use serde_json::{json, Value};
type R<T> = Result<T, String>;

/// Samples in a packet: 20 ms at 48 kHz, the only length YouTube uses.
const PACKET: u64 = 960;
/// What a fragment can need beyond the piece it is made from: its headers, and the box that fills the rest. For each
/// packet the MP4 notes 4 bytes and the WebM at least 6, so more than this is never needed.
const EXTRA: usize = 104;

const SEGMENT: u64 = 0x18538067;
const INFO: u64 = 0x1549A966;
const TRACKS: u64 = 0x1654AE6B;
const CUES: u64 = 0x1C53BB6B;
const CLUSTER: u64 = 0x1F43B675;

/// One element of a WebM: its name, its content, and where the next begins. The content may reach past the end.
struct Element { id: u64, from: usize, to: usize }
fn number(b: &[u8], at: usize, keep_mark: bool) -> R<(u64, usize)> {
    let first = *b.get(at).ok_or("cut short")?;
    let n = first.leading_zeros() as usize + 1;
    let rest = b.get(at + 1..at + n).filter(|_| n <= 8).ok_or("cut short")?;
    let head = if keep_mark { first as u64 } else { first as u64 & ((1u64 << (8 - n)) - 1) };
    Ok((rest.iter().fold(head, |v, x| v << 8 | *x as u64), at + n))
}
fn element(b: &[u8], at: usize) -> R<Element> {
    let (id, at) = number(b, at, true)?;
    let (size, from) = number(b, at, false)?;
    Ok(Element { id, from, to: from.checked_add(size as usize).ok_or("wrong size")? })
}
/// The elements inside `b`, all of which must be there.
fn inside(b: &[u8]) -> R<Vec<(u64, &[u8])>> {
    let (mut at, mut all) = (0, vec![]);
    while at < b.len() {
        let e = element(b, at)?;
        all.push((e.id, b.get(e.from..e.to).ok_or("cut short")?));
        at = e.to;
    }
    Ok(all)
}
fn find<'a>(all: &[(u64, &'a [u8])], id: u64) -> R<&'a [u8]> {
    all.iter().find(|e| e.0 == id).map(|e| e.1).ok_or_else(|| format!("no {id:x}"))
}
fn uint(b: &[u8]) -> u64 { b.iter().fold(0, |v, x| v << 8 | *x as u64) }

pub struct Part { from: usize, to: usize, at: usize, size: usize, packet: u64 }
pub struct Song { head: Vec<u8>, parts: Vec<Part>, size: usize, packets: u64 }

/// Reads the beginning of a WebM file and lays out the MP4.
pub fn open(b: &[u8]) -> R<Song> {
    let e = element(b, element(b, 0)?.to)?;
    if e.id != SEGMENT { return Err("not a WebM file".into()) }
    let (start, end) = (e.from, e.to);
    let (mut at, mut info, mut tracks, mut cues) = (start, None, None, None);
    while cues.is_none() {
        let e = element(b, at)?;
        let body = b.get(e.from..e.to).ok_or("its table is not at the front")?;
        match e.id { INFO => info = Some(body), TRACKS => tracks = Some(body), CUES => cues = Some(body), _ => {} }
        at = e.to;
    }
    let info = inside(info.ok_or("no info")?)?;
    if find(&info, 0x2AD7B1).map(uint).unwrap_or(1_000_000) != 1_000_000 { return Err("times not in milliseconds".into()) }
    let long = find(&info, 0x4489)?;
    let long = match long.len() {
        4 => f32::from_be_bytes(long.try_into().unwrap()) as f64,
        8 => f64::from_be_bytes(long.try_into().unwrap()),
        _ => return Err("no length".into()),
    };
    let tracks = inside(tracks.ok_or("no tracks")?)?;
    let track = match tracks.as_slice() { [(0xAE, t)] => inside(t)?, _ => return Err("not one track".into()) };
    if find(&track, 0x86)? != b"A_OPUS" { return Err("not Opus".into()) }
    let opus = find(&track, 0x63A2)?;
    if opus.len() < 19 || !opus.starts_with(b"OpusHead") || opus[18] != 0 || !(1..=2).contains(&opus[9]) {
        return Err("not plain stereo".into())
    }

    // Where each piece begins, as [its first packet, its first byte].
    let mut starts = vec![];
    for (_, cue) in inside(cues.unwrap())?.iter().filter(|c| c.0 == 0xBB) {
        let cue = inside(cue)?;
        let place = inside(find(&cue, 0xB7)?)?;
        starts.push(((uint(find(&cue, 0xB3)?) + 10) / 20, start + uint(find(&place, 0xF1)?) as usize));
    }
    let packets = (long / 20.0) as u64;
    let ends = starts.iter().skip(1).copied().chain([(packets, end)]).collect::<Vec<_>>();
    let ok = starts.first().is_some_and(|s| s.0 == 0) && starts.iter().zip(&ends).all(|(a, b)| a.0 < b.0 && a.1 < b.1);
    if !ok || starts.len() > 0xFFFF { return Err("its table makes no sense".into()) }

    let mut head = head(opus, packets);
    let mut index = vec![1, 0, 0, 0];
    index.extend(1u32.to_be_bytes());
    index.extend(48_000u32.to_be_bytes());
    index.extend([0; 16]); // from the start of the song, right after this table
    index.extend([0, 0]);
    index.extend((starts.len() as u16).to_be_bytes());
    for (a, b) in starts.iter().zip(&ends) {
        index.extend(((b.1 - a.1 + EXTRA) as u32).to_be_bytes());
        index.extend((((b.0 - a.0) * PACKET) as u32).to_be_bytes());
        index.extend(0x9000_0000u32.to_be_bytes()); // the player may begin at any of them
    }
    head.extend(boxed(b"sidx", &[&index]));
    let mut at = head.len();
    let parts = starts.iter().zip(&ends).map(|(a, b)| {
        let part = Part { from: a.1, to: b.1, at, size: b.1 - a.1 + EXTRA, packet: a.0 };
        at += part.size;
        part
    }).collect();
    Ok(Song { head, parts, size: at, packets })
}

/// Makes the fragment out of one piece of the WebM, padded to the size `open` promised.
pub fn part(b: &[u8], nth: u32, packet: u64, size: usize) -> R<Vec<u8>> {
    let cluster = match inside(b)?.as_slice() { [(CLUSTER, c)] => inside(c)?, _ => return Err("not one piece".into()) };
    let mut packets: Vec<&[u8]> = vec![];
    for (id, body) in &cluster {
        let block = match id { 0xA3 => *body, 0xA0 => find(&inside(body)?, 0xA1)?, _ => continue };
        // Track, time and flags come before the packet. Its first byte says how long it plays: 20 ms, one frame.
        match block { [0x81, _, _, flags, data @ ..] if flags & 6 == 0 && data.first().is_some_and(|toc| plays_20_ms(*toc)) => packets.push(data),
            _ => return Err("packets of another kind".into()) }
    }
    if packets.is_empty() { return Err("an empty piece".into()) }
    let count = packets.len() as u32;
    let mut run = vec![0, 0, 2, 1]; // says where the sound begins, and the size of each packet
    run.extend(count.to_be_bytes());
    run.extend((88 + 4 * count + 8).to_be_bytes());
    for p in &packets { run.extend((p.len() as u32).to_be_bytes()) }
    let traf = boxed(b"traf", &[
        &boxed(b"tfhd", &[&[0, 2, 0, 0], &1u32.to_be_bytes()]),
        &boxed(b"tfdt", &[&[1, 0, 0, 0], &(packet * PACKET).to_be_bytes()]),
        &boxed(b"trun", &[&run]),
    ]);
    let mut out = boxed(b"moof", &[&boxed(b"mfhd", &[&[0; 4], &nth.to_be_bytes()]), &traf]);
    out.extend(boxed(b"mdat", &packets));
    let rest = size.checked_sub(out.len()).filter(|n| *n >= 8).ok_or("does not fit")?;
    out.extend(boxed(b"free", &[&vec![0; rest - 8]]));
    Ok(out)
}
fn plays_20_ms(toc: u8) -> bool {
    let config = toc >> 3;
    toc & 3 == 0 && match config { 0..=11 => config % 4 == 1, 12..=15 => config % 2 == 1, _ => config % 4 == 3 }
}

fn boxed(name: &[u8; 4], bodies: &[&[u8]]) -> Vec<u8> {
    let size = 8 + bodies.iter().map(|b| b.len()).sum::<usize>();
    let mut out = Vec::with_capacity(size);
    out.extend((size as u32).to_be_bytes());
    out.extend(name);
    bodies.iter().for_each(|b| out.extend(*b));
    out
}
/// `ftyp` and `moov`: what the song is made of. Its length stands in `mehd` only, because iOS would add a length
/// given in `mvhd` to that of the fragments.
fn head(opus: &[u8], packets: u64) -> Vec<u8> {
    let sides = opus[9];
    let turn = [0, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0x40, 0, 0, 0u8];
    let rate = 48_000u32.to_be_bytes();
    let one = 1u32.to_be_bytes();
    // The same facts as in the WebM, with the bytes the other way round.
    let about = [0, sides, opus[11], opus[10], opus[15], opus[14], opus[13], opus[12], opus[17], opus[16], 0];
    let sound = boxed(b"Opus", &[&[0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, sides, 0, 16, 0, 0, 0, 0], &(48_000u32 << 16).to_be_bytes(), &boxed(b"dOps", &[&about])]);
    let table = boxed(b"stbl", &[
        &boxed(b"stsd", &[&[0; 4], &one, &sound]),
        &boxed(b"stts", &[&[0; 8]]), &boxed(b"stsc", &[&[0; 8]]), &boxed(b"stsz", &[&[0; 12]]), &boxed(b"stco", &[&[0; 8]]),
    ]);
    let media = boxed(b"mdia", &[
        &boxed(b"mdhd", &[&[0; 12], &rate, &[0; 4], &[0x55, 0xC4, 0, 0]]),
        &boxed(b"hdlr", &[&[0; 8], b"soun", &[0; 12], b"Sound\0"]),
        &boxed(b"minf", &[
            &boxed(b"smhd", &[&[0; 8]]),
            &boxed(b"dinf", &[&boxed(b"dref", &[&[0; 4], &one, &boxed(b"url ", &[&[0, 0, 0, 1]])])]),
            &table,
        ]),
    ]);
    let track = boxed(b"trak", &[&boxed(b"tkhd", &[&[0, 0, 0, 7], &[0; 8], &one, &[0; 20], &[1, 0, 0, 0], &turn[..], &[0; 8]]), &media]);
    let pieces = boxed(b"mvex", &[
        &boxed(b"mehd", &[&[1, 0, 0, 0], &(packets * PACKET).to_be_bytes()]),
        &boxed(b"trex", &[&[0; 4], &one, &one, &(PACKET as u32).to_be_bytes(), &[0; 4], &[2, 0, 0, 0]]),
    ]);
    let mut out = boxed(b"ftyp", &[b"dash", &[0; 4], b"iso6mp41"]);
    out.extend(boxed(b"moov", &[
        &boxed(b"mvhd", &[&[0; 12], &rate, &[0; 4], &[0, 1, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0], &turn[..], &[0; 24], &2u32.to_be_bytes()]),
        &track, &pieces,
    ]));
    out
}

fn bytes(a: &Value) -> R<Vec<u8>> { B64.decode(a["data"].as_str().unwrap_or("")).map_err(|e| e.to_string()) }
/// The head of the MP4, its size, the length of the song, and each piece as [first byte and end in the WebM, first
/// byte and size in the MP4, first packet].
pub fn head_call(a: &Value) -> R<Value> {
    let song = open(&bytes(a)?)?;
    // A little short, so that the end is always reached: the last packets may be fewer than the file says.
    Ok(json!({"head": B64.encode(&song.head), "size": song.size, "seconds": song.packets as f64 / 50.0 - 0.06,
        "parts": song.parts.iter().map(|p| json!([p.from, p.to, p.at, p.size, p.packet])).collect::<Vec<_>>()}))
}
pub fn part_call(a: &Value) -> R<Value> {
    let n = |name: &str| a[name].as_u64().ok_or_else(|| format!("no {name}"));
    Ok(json!(B64.encode(part(&bytes(a)?, n("nth")? as u32, n("packet")?, n("size")? as usize)?)))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn el(id: &[u8], body: &[u8]) -> Vec<u8> {
        let mut out = id.to_vec();
        out.extend((0x1000_0000u32 | body.len() as u32).to_be_bytes()); // a size in four bytes
        out.extend(body);
        out
    }
    /// A song of `counts` packets a piece, the table first, as YouTube has it.
    fn webm(counts: &[usize]) -> Vec<u8> {
        let mut nth = 0;
        let clusters = counts.iter().map(|n| {
            let time = nth * 20 + (nth > 0) as usize;
            let mut body = el(&[0xE7], &(time as u32).to_be_bytes());
            for i in 0..*n {
                let mut block = vec![0x81, 0, 0, 0x80, 0xFC];
                block.extend(vec![(nth + i) as u8; 1 + (nth + i) % 300]);
                body.extend(if i + 1 == *n { el(&[0xA0], &el(&[0xA1], &block)) } else { el(&[0xA3], &block) });
            }
            nth += n;
            (time, el(&[0x1F, 0x43, 0xB6, 0x75], &body))
        }).collect::<Vec<_>>();
        let info = el(&[0x15, 0x49, 0xA9, 0x66], &el(&[0x44, 0x89], &(nth as f64 * 20.0 + 1.0).to_be_bytes()));
        let head = [b"OpusHead".as_slice(), &[1, 2, 0x38, 1, 0x80, 0xBB, 0, 0, 0, 0, 0]].concat();
        let tracks = el(&[0x16, 0x54, 0xAE, 0x6B], &el(&[0xAE], &[el(&[0x86], b"A_OPUS"), el(&[0x63, 0xA2], &head)].concat()));
        let table = |first: usize| {
            let mut at = first;
            el(&[0x1C, 0x53, 0xBB, 0x6B], &clusters.iter().flat_map(|(time, c)| {
                let cue = el(&[0xBB], &[el(&[0xB3], &(*time as u32).to_be_bytes()), el(&[0xB7], &el(&[0xF1], &(at as u32).to_be_bytes()))].concat());
                at += c.len();
                cue
            }).collect::<Vec<_>>())
        };
        let first = info.len() + tracks.len() + table(0).len();
        let body = [info, tracks, table(first), clusters.iter().flat_map(|c| c.1.clone()).collect()].concat();
        [el(&[0x1A, 0x45, 0xDF, 0xA3], &[]), el(&[0x18, 0x53, 0x80, 0x67], &body)].concat()
    }
    fn whole(b: &[u8]) -> Vec<u8> {
        let song = open(&b[..b.len().min(16_384)]).unwrap();
        let mut out = song.head.clone();
        for (i, p) in song.parts.iter().enumerate() {
            assert_eq!(out.len(), p.at);
            out.extend(part(&b[p.from..p.to], i as u32 + 1, p.packet, p.size).unwrap());
        }
        assert_eq!(out.len(), song.size);
        out
    }
    fn boxes(b: &[u8]) -> Vec<(String, &[u8])> {
        let (mut at, mut all) = (0, vec![]);
        while at < b.len() {
            let size = uint(&b[at..at + 4]) as usize;
            all.push((String::from_utf8_lossy(&b[at + 4..at + 8]).into(), &b[at + 8..at + size]));
            at += size;
        }
        all
    }

    #[test]
    fn every_packet_arrives_in_order_and_every_piece_has_the_promised_size() {
        let song = webm(&[500, 500, 37]);
        let made = whole(&song);
        let names = boxes(&made).into_iter().map(|b| b.0).collect::<Vec<_>>();
        assert_eq!(names.join(" "), "ftyp moov sidx moof mdat free moof mdat free moof mdat free");
        let mut nth = 0;
        let all = boxes(&made);
        for (i, (name, body)) in all.iter().enumerate().filter(|(_, b)| b.0 == "moof") {
            let traf = boxes(boxes(body)[1].1);
            assert_eq!(uint(&traf[1].1[4..]), nth as u64 * PACKET, "{name} {i} begins where the one before ended");
            let run = traf[2].1;
            assert_eq!(uint(&run[8..12]) as usize, body.len() + 8 + 8, "the sound begins right after the header of mdat");
            let mut at = 0;
            for size in run[12..].chunks(4).map(|s| uint(s) as usize) {
                let packet = &all[i + 1].1[at..at + size];
                assert_eq!((packet[0], packet[1], size), (0xFC, nth as u8, 2 + nth % 300));
                at += size;
                nth += 1;
            }
            assert_eq!(at, all[i + 1].1.len());
        }
        assert_eq!(nth, 1037);
    }
    #[test]
    fn the_smallest_pieces_fit_too() { whole(&webm(&[1, 1, 2])); }
    #[test]
    fn what_it_cannot_do_it_says() {
        let song = webm(&[500, 20]);
        assert!(open(&song[..60]).is_err(), "too little to read the table");
        assert!(open(b"<html>403</html>").is_err());
        let p = &open(&song[..4096]).unwrap().parts[1];
        assert!(part(&song[p.from..p.to - 1], 2, p.packet, p.size).is_err(), "a piece cut short");
        let mut long = song[p.from..p.to].to_vec();
        let toc = long.windows(2).position(|w| w == [0x80, 0xFC]).unwrap() + 1;
        long[toc] = 0xFF;
        assert!(part(&long, 2, p.packet, p.size).is_err(), "packets of another length");
    }
    /// OPUS_IN=folder with .webm files; writes an .mp4 beside each.
    #[test]
    #[ignore]
    fn real_songs() {
        for file in std::fs::read_dir(std::env::var("OPUS_IN").unwrap()).unwrap().map(|f| f.unwrap().path()) {
            if file.extension().is_some_and(|e| e == "webm") {
                let from = std::fs::read(&file).unwrap();
                let song = head_call(&json!({"data": B64.encode(&from[..16_384])})).unwrap();
                let mut out = B64.decode(song["head"].as_str().unwrap()).unwrap();
                for (i, p) in song["parts"].as_array().unwrap().iter().enumerate() {
                    let n = |k: usize| p[k].as_u64().unwrap() as usize;
                    let made = part_call(&json!({"data": B64.encode(&from[n(0)..n(1)]), "nth": i + 1, "packet": n(4), "size": n(3)})).unwrap();
                    assert_eq!(out.len(), n(2));
                    out.extend(B64.decode(made.as_str().unwrap()).unwrap());
                }
                assert_eq!(out.len(), song["size"].as_u64().unwrap() as usize);
                println!("{} {} parts, {} s", file.display(), song["parts"].as_array().unwrap().len(), song["seconds"]);
                std::fs::write(file.with_extension("mp4"), out).unwrap();
                std::fs::write(file.with_extension("json"), song.to_string()).unwrap(); // for tests/pieces.swift
            }
        }
    }
}
