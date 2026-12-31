//! YouTube's better sound is Opus in a WebM file, which iOS cannot open. It does play Opus in an MP4. The first
//! kilobytes of the WebM hold a table of its pieces, ten seconds each, and that is enough to say how the same song
//! looks as an MP4, before the pieces are fetched. There are two such files:
//! - The one that is played while it comes in. iOS starts at once and skips anywhere only if the front of the file says
//!   where every packet lies, and their sizes are not known yet. So each is filled up to the same size, the way the
//!   Opus standard provides for (RFC 6716, 3.2.5); the sound decoded from it is the same.
//! - The one that is saved, a third of the size: a head, then one fragment for each piece, the packets untouched. Such
//!   a file iOS must read to its end before it plays, which does not matter once it is on the phone.
use base64::{engine::general_purpose::STANDARD as B64, Engine};
use serde_json::{json, Value};
type R<T> = Result<T, String>;

/// Samples in a packet: 20 ms at 48 kHz, the only length YouTube uses.
const PACKET: u64 = 960;
/// What a fragment can need beyond the piece it is made from: its headers, and the box that fills the rest. For each
/// packet the MP4 notes 4 bytes and the WebM at least 6, so more than this is never needed.
const EXTRA: usize = 104;
/// The size every packet is filled up to: 1275 bytes is the most that 20 ms can have, and two say how it is filled.
const EVEN: usize = 1277;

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

pub struct Part { from: usize, to: usize, packet: u64, size: usize }
pub struct Song { head: Vec<u8>, even_head: Vec<u8>, parts: Vec<Part>, packets: u64 }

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
    if !ok || starts.len() > 0xFFFF || packets > 3_000_000 { return Err("its table makes no sense".into()) }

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
    let parts = starts.iter().zip(&ends).map(|(a, b)| Part { from: a.1, to: b.1, packet: a.0, size: b.1 - a.1 + EXTRA }).collect();
    Ok(Song { head, even_head: even_head(opus, packets as u32), parts, packets })
}

/// The packets in one piece of the WebM.
fn packets(b: &[u8]) -> R<Vec<&[u8]>> {
    let cluster = match inside(b)?.as_slice() { [(CLUSTER, c)] => inside(c)?, _ => return Err("not one piece".into()) };
    let mut packets = vec![];
    for (id, body) in &cluster {
        let block = match id { 0xA3 => *body, 0xA0 => find(&inside(body)?, 0xA1)?, _ => continue };
        // Track, time and flags come before the packet. Its first byte says how long it plays: 20 ms, one frame.
        match block { [0x81, _, _, flags, data @ ..] if flags & 6 == 0 && data.first().is_some_and(|toc| plays_20_ms(*toc)) => packets.push(data),
            _ => return Err("packets of another kind".into()) }
    }
    if packets.is_empty() { return Err("an empty piece".into()) }
    Ok(packets)
}
/// `count` packets of one size, for the file that is played as it comes in. Any that are missing are silent.
pub fn even(b: &[u8], count: usize) -> R<Vec<u8>> {
    let packets = packets(b)?;
    let mut out = Vec::with_capacity(count * EVEN);
    for i in 0..count {
        let (toc, frame) = match packets.get(i) { Some(p) => (p[0], &p[1..]), None => (packets[0][0], &[][..]) };
        let fill = (EVEN - 2).checked_sub(frame.len()).ok_or("too large a packet")?;
        // One frame and, if there is room left, a filling: its length in steps of 254, then the frame, then zeros.
        out.extend([toc | 3, if fill > 0 { 0x41 } else { 1 }]);
        if fill > 0 {
            out.extend(std::iter::repeat_n(255, (fill - 1) / 255));
            out.push(((fill - 1) % 255) as u8);
        }
        out.extend(frame);
        out.resize((i + 1) * EVEN, 0);
    }
    Ok(out)
}
/// Makes the fragment out of one piece of the WebM, padded to the size `open` promised.
pub fn part(b: &[u8], nth: u32, packet: u64, size: usize) -> R<Vec<u8>> {
    let packets = packets(b)?;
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
/// `ftyp` and `moov` of the file that is saved. Its length stands in `mehd` only, because iOS would add a length given
/// in `mvhd` to that of the fragments.
fn head(opus: &[u8], packets: u64) -> Vec<u8> {
    let table = [boxed(b"stts", &[&[0; 8]]), boxed(b"stsc", &[&[0; 8]]), boxed(b"stsz", &[&[0; 12]]), boxed(b"stco", &[&[0; 8]])].concat();
    let one = 1u32.to_be_bytes();
    let pieces = boxed(b"mvex", &[
        &boxed(b"mehd", &[&[1, 0, 0, 0], &(packets * PACKET).to_be_bytes()]),
        &boxed(b"trex", &[&[0; 4], &one, &one, &(PACKET as u32).to_be_bytes(), &[0; 4], &[2, 0, 0, 0]]),
    ]);
    [boxed(b"ftyp", &[b"dash", &[0; 4], b"iso6mp41"]), about(opus, 0, &table, &pieces)].concat()
}
/// Everything before the sound in the file that is played as it comes in.
fn even_head(opus: &[u8], packets: u32) -> Vec<u8> {
    const GROUP: u32 = 50; // a second
    let row = |n: &[u32]| n.iter().flat_map(|n| n.to_be_bytes()).collect::<Vec<_>>();
    let groups = packets.div_ceil(GROUP);
    let mut kinds = vec![1, GROUP, 1];
    if packets % GROUP > 0 { // the last is shorter
        if groups == 1 { kinds.clear() }
        kinds.extend([groups, packets % GROUP, 1]);
    }
    let kind = boxed(b"ftyp", &[b"mp42", &[0; 4], b"mp42isom"]);
    let make = |first: u32| {
        let places = (0..groups).map(|i| first + i * GROUP * EVEN as u32).collect::<Vec<_>>();
        let table = [
            boxed(b"stts", &[&row(&[0, 1, packets, PACKET as u32])]),
            boxed(b"stsc", &[&row(&[0, kinds.len() as u32 / 3]), &row(&kinds)]),
            boxed(b"stsz", &[&row(&[0, EVEN as u32, packets])]),
            boxed(b"stco", &[&row(&[0, groups]), &row(&places)]),
        ].concat();
        let sound = row(&[8 + packets * EVEN as u32]);
        [kind.clone(), about(opus, packets * PACKET as u32, &table, &[]), sound, b"mdat".to_vec()].concat()
    };
    make(make(0).len() as u32)
}
/// `moov`: what the song is made of.
fn about(opus: &[u8], long: u32, table: &[u8], pieces: &[u8]) -> Vec<u8> {
    let sides = opus[9];
    let turn = [0, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0x40, 0, 0, 0u8];
    let rate = 48_000u32.to_be_bytes();
    let one = 1u32.to_be_bytes();
    let long = long.to_be_bytes();
    // The same facts as in the WebM, with the bytes the other way round.
    let about = [0, sides, opus[11], opus[10], opus[15], opus[14], opus[13], opus[12], opus[17], opus[16], 0];
    let sound = boxed(b"Opus", &[&[0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, sides, 0, 16, 0, 0, 0, 0], &(48_000u32 << 16).to_be_bytes(), &boxed(b"dOps", &[&about])]);
    let media = boxed(b"mdia", &[
        &boxed(b"mdhd", &[&[0; 12], &rate, &long, &[0x55, 0xC4, 0, 0]]),
        &boxed(b"hdlr", &[&[0; 8], b"soun", &[0; 12], b"Sound\0"]),
        &boxed(b"minf", &[
            &boxed(b"smhd", &[&[0; 8]]),
            &boxed(b"dinf", &[&boxed(b"dref", &[&[0; 4], &one, &boxed(b"url ", &[&[0, 0, 0, 1]])])]),
            &boxed(b"stbl", &[&boxed(b"stsd", &[&[0; 4], &one, &sound]), table]),
        ]),
    ]);
    let track = boxed(b"trak", &[&boxed(b"tkhd", &[&[0, 0, 0, 7], &[0; 8], &one, &[0; 4], &long, &[0; 12], &[1, 0, 0, 0], &turn[..], &[0; 8]]), &media]);
    boxed(b"moov", &[
        &boxed(b"mvhd", &[&[0; 12], &rate, &long, &[0, 1, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0], &turn[..], &[0; 24], &2u32.to_be_bytes()]),
        &track, pieces,
    ])
}

fn bytes(a: &Value) -> R<Vec<u8>> { B64.decode(a["data"].as_str().unwrap_or("")).map_err(|e| e.to_string()) }
/// The length of the song, the heads of both files, the size every packet has in the one that is played, and each
/// piece as [first byte and end in the WebM, first packet and number of packets, size in the file that is saved].
pub fn head_call(a: &Value) -> R<Value> {
    let song = open(&bytes(a)?)?;
    // A little short, so that the end is always reached: the last packets may be fewer than the file says.
    let ends = song.parts.iter().skip(1).map(|p| p.packet).chain([song.packets]);
    Ok(json!({"seconds": song.packets as f64 / 50.0 - 0.06, "head": B64.encode(&song.even_head), "even": EVEN, "savedHead": B64.encode(&song.head),
        "parts": song.parts.iter().zip(ends).map(|(p, end)| json!([p.from, p.to, p.packet, end - p.packet, p.size])).collect::<Vec<_>>()}))
}
/// With `count` a piece of the file that is played, with `nth`, `packet` and `size` one of the file that is saved.
pub fn part_call(a: &Value) -> R<Value> {
    let n = |name: &str| a[name].as_u64().ok_or_else(|| format!("no {name}"));
    let b = bytes(a)?;
    Ok(json!(B64.encode(if a["count"].is_u64() { even(&b, n("count")? as usize)? } else { part(&b, n("nth")? as u32, n("packet")?, n("size")? as usize)? })))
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
            let made = part(&b[p.from..p.to], i as u32 + 1, p.packet, p.size).unwrap();
            assert_eq!(made.len(), p.size);
            out.extend(made);
        }
        out
    }
    /// The packet that a filled one was made from.
    fn emptied(b: &[u8]) -> Vec<u8> {
        assert_eq!((b.len(), b[0] & 3, b[1] & 0xBF), (EVEN, 3, 1), "one frame");
        let (mut at, mut fill) = (2, 0);
        while b[1] == 0x41 {
            at += 1;
            fill += if b[at - 1] == 255 { 254 } else { b[at - 1] as usize };
            if b[at - 1] < 255 { break }
        }
        assert!(b[EVEN - fill..].iter().all(|x| *x == 0));
        [&[b[0] & !3], &b[at..EVEN - fill]].concat()
    }
    #[test]
    fn the_front_of_the_file_says_where_every_packet_lies() {
        for counts in [&[500, 500, 37][..], &[500, 500], &[30], &[50], &[51]] {
            let from = webm(counts);
            let song = head_call(&json!({"data": B64.encode(&from[..from.len().min(16_384)])})).unwrap();
            let mut made = B64.decode(song["head"].as_str().unwrap()).unwrap();
            for p in song["parts"].as_array().unwrap() {
                let n = |k: usize| p[k].as_u64().unwrap() as usize;
                assert_eq!(made.len(), song["head"].as_str().map(|h| B64.decode(h).unwrap().len()).unwrap() + n(2) * EVEN);
                let piece = part_call(&json!({"data": B64.encode(&from[n(0)..n(1)]), "count": n(3)})).unwrap();
                made.extend(B64.decode(piece.as_str().unwrap()).unwrap());
            }
            let all = boxes(&made); // which also checks that nothing is missing or too much
            assert_eq!(all.iter().map(|b| b.0.as_str()).collect::<Vec<_>>(), ["ftyp", "moov", "mdat"]);
            let inner = |b, name: &str| boxes(b).into_iter().find(|x| x.0 == name).unwrap().1;
            let table = ["trak", "mdia", "minf", "stbl"].iter().fold(all[1].1, |b, name| inner(b, name));
            let rows = |name| inner(table, name)[8..].chunks(4).map(|n| uint(n) as usize).collect::<Vec<_>>();
            let (kinds, places) = (rows("stsc"), rows("stco"));
            let mut nth = 0;
            for (i, at) in places.iter().enumerate() {
                let here = kinds.chunks(3).rev().find(|k| k[0] <= i + 1).unwrap()[1];
                for k in 0..here {
                    let packet = emptied(&made[at + k * EVEN..at + (k + 1) * EVEN]);
                    assert_eq!(packet, [vec![0xFC], vec![nth as u8; 1 + nth % 300]].concat());
                    nth += 1;
                }
            }
            assert_eq!(nth, counts.iter().sum::<usize>());
            assert_eq!(rows("stts"), [nth, 960]);
            assert_eq!(inner(table, "stsz")[4..], [(EVEN as u32).to_be_bytes(), (nth as u32).to_be_bytes()].concat());
        }
    }
    #[test]
    fn packets_of_every_size_are_filled_up() {
        for size in 0..=1275 {
            let block = [vec![0x81, 0, 0, 0x80, 0xFC], vec![7; size]].concat();
            let piece = el(&[0x1F, 0x43, 0xB6, 0x75], &el(&[0xA3], &block));
            let made = even(&piece, 2).unwrap();
            assert_eq!(emptied(&made[..EVEN]), block[4..]);
            assert_eq!(emptied(&made[EVEN..]), [0xFC], "one is missing, so it is silent");
        }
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
                let (mut played, mut saved) = (B64.decode(song["head"].as_str().unwrap()).unwrap(), B64.decode(song["savedHead"].as_str().unwrap()).unwrap());
                for (i, p) in song["parts"].as_array().unwrap().iter().enumerate() {
                    let n = |k: usize| p[k].as_u64().unwrap() as usize;
                    let data = B64.encode(&from[n(0)..n(1)]);
                    let there = packets(&from[n(0)..n(1)]).unwrap().len();
                    if there != n(3) { println!("  piece {i} holds {there} packets, the table says {}", n(3)) }
                    let call = |a| B64.decode(part_call(&a).unwrap().as_str().unwrap()).unwrap();
                    played.extend(call(json!({"data": data, "count": n(3)})));
                    saved.extend(call(json!({"data": data, "nth": i + 1, "packet": n(2), "size": n(4)})));
                }
                println!("{} {} parts, {} s", file.display(), song["parts"].as_array().unwrap().len(), song["seconds"]);
                std::fs::write(file.with_extension("mp4"), played).unwrap();
                std::fs::write(file.with_extension("m4a"), saved).unwrap();
                std::fs::write(file.with_extension("json"), song.to_string()).unwrap(); // for tests/pieces.swift
            }
        }
    }
}
