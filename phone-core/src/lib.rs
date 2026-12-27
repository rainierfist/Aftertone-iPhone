use serde_json::{json,Value};
use std::sync::OnceLock;
type R<T> = Result<T,String>;
struct Ctx {http:reqwest::Client}
#[path="../../src-tauri/src/model.rs"] mod model;
#[path="../../src-tauri/src/deezer.rs"] mod deezer;
#[path="../../src-tauri/src/ytm.rs"] mod ytm;
#[path="../../src-tauri/src/links.rs"] mod links;
#[path="../../src-tauri/src/lyrics.rs"] mod lyrics;
#[path="../../src-tauri/src/matching.rs"] mod matching;
fn out<T:serde::Serialize>(v:T)->R<Value>{serde_json::to_value(v).map_err(|e|e.to_string())}
pub async fn call(a:&Value)->R<Value>{
    static CTX:OnceLock<Ctx>=OnceLock::new();
    let ctx=CTX.get_or_init(||Ctx{http:reqwest::Client::builder().user_agent("Aftertone/0.1").timeout(std::time::Duration::from_secs(8)).build().unwrap()});
    let q=a["query"].as_str().unwrap_or("");
    let name=a["name"].as_str().unwrap_or("");
    let id=a["id"].as_u64().unwrap_or(0);
    let track=||serde_json::from_value::<model::Track>(a["track"].clone()).map_err(|e|e.to_string());
    match a["cmd"].as_str().unwrap_or("") {
        "search"=>deezer::search_with_budget(ctx,q,Some(std::time::Duration::from_secs(3))).await,
        "deezer"=>out(deezer::catalogue(ctx,q).await?),
        "home"=>deezer::home(ctx,serde_json::from_value(a["seeds"].clone()).unwrap_or_default()).await,
        "lookup"=>out(deezer::lookup(ctx,&track()?).await),
        "album"=>out(deezer::album(ctx,id).await?),
        "playlist"=>out(deezer::playlist(ctx,id).await?),
        "playlists"=>out(deezer::playlists(ctx,q).await?),
        "artist"=>deezer::artist(ctx,id).await,
        "portrait"=>deezer::portrait(ctx,a["id"].as_u64(),name).await,
        "more_photos"=>{
            let (yt,apple)=futures::join!(ytm::portrait(ctx,name),links::apple_portrait(ctx,name));
            out([yt,apple].into_iter().flatten().filter(|s|!s.is_empty()).collect::<Vec<_>>())
        }
        "open_link"=>out(links::open(ctx,a["url"].as_str().unwrap_or("")).await?),
        "spotify_art"=>out(links::spotify_art(ctx,a["id"].as_str().unwrap_or("")).await?),
        "lyrics"=>out(lyrics::find(ctx,&track()?,a["videoId"].as_str().map(String::from),None).await),
        "verified"=>out(matching::verified_sources(&track()?)),
        "recording_length"=>{
            let mut t = track()?;
            let duration = a["duration"].as_f64().unwrap_or_default();
            t.duration = 0.0;
            let query = format!("{} {}", t.artist, matching::clean_title(&t.title));
            let rows = tokio::time::timeout(std::time::Duration::from_secs(3), deezer::catalogue(ctx, &query))
                .await.ok().and_then(Result::ok).unwrap_or_default();
            let matched = rows.iter().find(|r| {
                matching::clean_title(&t.title).eq_ignore_ascii_case(&matching::clean_title(&r.title))
                    && matching::canonical(&t.artist).eq_ignore_ascii_case(matching::canonical(&r.artist))
                    && matching::score(&t, &r.title, &r.artist, 0.0) > 0.75
                    && r.duration >= 60.0 && (1.8..=2.2).contains(&(duration / r.duration))
            });
            Ok(json!(matched.map(|r| r.duration)))
        }
        "match"|"matches"=>{
            let t=track()?;
            let candidates=serde_json::from_value::<Vec<model::Track>>(a["candidates"].clone()).unwrap_or_default();
            let mut ranked=candidates.into_iter().map(|r|(matching::score(&t,&r.title,&r.artist,r.duration),r))
                .filter(|(s,r)|*s>0.70 && r.id!="yt:4IbRT6Vfl_U").collect::<Vec<_>>();
            ranked.sort_by(|a,b|b.0.total_cmp(&a.0));
            if a["cmd"]=="matches" {return out(ranked.iter().take(5).map(|(_,r)|&r.id).collect::<Vec<_>>())}
            Ok(json!(ranked.first().map(|(_,r)|&r.id)))
        }
        _=>Err("Unknown catalogue command".into())
    }
}
pub async fn dispatch(a:&Value)->String{
    call(a).await.unwrap_or_else(|e|json!({"success":false,"error":e})).to_string()
}
