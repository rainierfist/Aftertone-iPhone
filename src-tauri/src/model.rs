use serde::{Deserialize, Serialize};

/// A song from anywhere. `id` carries its origin: `dz:` Deezer catalogue, `sp:` Spotify link,
/// `ap:` Apple link, `yt:` YouTube video, `url:` any page yt-dlp can read, `file:` local file.
#[derive(Serialize, Deserialize, Clone, Default, Debug)]
#[serde(rename_all = "camelCase", default)]
pub struct Track {
    pub id: String,
    pub title: String,
    pub artist: String,
    pub artist_id: Option<u64>,
    /// The pages of the first artist and of the album as officially released, where they are known.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub artist_url: Option<String>,
    pub album: String,
    pub album_id: Option<u64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub album_url: Option<String>,
    pub art: String,
    pub duration: f64,
    pub isrc: Option<String>,
    pub explicit: bool,
    /// Page URL chosen by the user to play instead of the automatic match.
    pub pin: Option<String>,
}

impl Track {
    /// Takes over what the catalogue knows about this song.
    pub fn describe(&mut self, k: &Track) {
        self.artist_id = k.artist_id;
        self.artist_url = k.artist_url.clone();
        self.album_id = k.album_id;
        self.album_url = k.album_url.clone();
        self.album = k.album.clone();
        self.art = k.art.clone();
        self.isrc = k.isrc.clone();
    }
}

#[derive(Serialize, Clone, Default, Debug)]
#[serde(rename_all = "camelCase")]
pub struct Card {
    pub kind: &'static str,
    pub id: u64,
    pub title: String,
    pub subtitle: String,
    pub art: String,
    /// For an artist's own releases: album, single, ep or compile, the day it came out, and how many like it.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub form: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub date: Option<String>,
    /// The page it stands for, opened by its link.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub url: Option<String>,
    #[serde(skip)]
    pub fans: u64,
    /// How many saved a playlist on Spotify, and whether Spotify made it itself.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub saves: Option<u64>,
    #[serde(skip_serializing_if = "std::ops::Not::not")]
    pub official: bool,
}

#[derive(Serialize, Clone, Default, Debug)]
#[serde(rename_all = "camelCase")]
pub struct Collection {
    pub kind: String,
    pub title: String,
    pub subtitle: String,
    pub detail: String,
    pub art: String,
    pub artist_id: Option<u64>,
    /// Where the artist and the collection itself are officially at home.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub artist_url: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub url: Option<String>,
    /// How many songs the playlist really has, when its service says so.
    pub count: Option<u64>,
    pub tracks: Vec<Track>,
}
