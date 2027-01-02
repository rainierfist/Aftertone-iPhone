<script>
  import { invoke } from '../lib/api.svelte.js'
  import Choice from '../parts/Choice.svelte'
  import Icon from '../parts/Icon.svelte'
  import Backdrop from '../parts/Backdrop.svelte'
  import { library, save, toast } from '../lib/library.svelte.js'
  import { melt, giveWay } from '../lib/motion.js'
  import { tapLight } from '../lib/afterglow.js'
  let link = $state(null)
  let busy = $state(false)
  let way = $state('app') // the app on the iPhone, or the page in its browser

  async function on() {
    busy = true
    try {
      link = await invoke('phone_start')
      library.phone = true
      save()
    } catch (e) {
      toast(`The phone version could not start. ${e}`)
    }
    busy = false
  }
  async function off() {
    await invoke('phone_stop')
    link = null
    library.phone = false
    save()
  }
  async function forget() {
    await invoke('phone_forget')
    await on()
    toast('Paired phones are signed out. Scan the new code.')
  }
  if (library.phone) on()
</script>

<div class="page">
  <Backdrop look={{ hue: 262 }} figure={2} tag="Take it outside." />
  <h1>Aftertone on your iPhone</h1>
  {#if link}<div in:melt={{ ms: 320 }} out:giveWay>
    <div class="way"><Choice label="How to connect" options={{ app: 'Sync the app', page: 'Use in Safari' }} value={way} pick={(e, k) => { tapLight(e); way = k }} /></div>
    {#key way}<div class="pair" in:melt={{ ms: 240 }}>
      <div class="qr" aria-label="QR code">{@html way === 'app' ? link.code : link.qr}</div>
      {#if way === 'app'}<ol>
        <li>Put your iPhone on the same Wi-Fi as this PC.</li>
        <li>Point the Camera app at the code and open it in Aftertone.</li>
        <li>Tap <strong>Connect</strong>, and allow the local network if your iPhone asks.</li>
      </ol>{:else}
      <ol>
        <li>{link.url.startsWith('http://100.') ? 'Turn on Tailscale on your iPhone. Any Wi-Fi or mobile data works.' : 'Put your iPhone on the same Wi-Fi as this PC.'}</li>
        <li>Point the Camera app at the code and open the link in Safari.</li>
        <li>Tap Share, then <strong>Add to Home Screen</strong>.</li>
        <li>Open Aftertone from your Home Screen.</li>
      </ol>{/if}
    </div>{/key}
    <p class="dim">{way === 'app' ? 'Likes, playlists and history stay the same on both whenever Aftertone is open on each at home. Nothing leaves your home.' : 'Your PC finds and sends the music, so keep Aftertone open here while you listen.'} If Windows asks about network access, allow it on private networks. The code holds a private key: anyone on your Wi-Fi who scans it can use your player.</p>
    <div class="acts"><button class="pill" onclick={off}>Turn off</button><button class="pill" onclick={forget}>Sign out all phones</button></div>
  </div>{:else}<div in:melt={{ ms: 320 }} out:giveWay>
    <p class="lead">Keep the same likes, playlists and history on both, over your home Wi-Fi.</p>
    <button class="start" disabled={busy} onclick={on}><Icon name="phone" />Turn on for iPhone</button>
  </div>{/if}
</div>

<style>
  h1 { font-size: clamp(34px, 4vw, 56px); max-width: 14ch; }
  .lead { margin: 18px 0 26px; font-size: 17px; max-width: 46ch; color: var(--dim); }
  .start { display: inline-flex; align-items: center; gap: 10px; padding: 13px 22px; border-radius: 99px; background: var(--accent); color: var(--on-accent); font-weight: 700; }
  .way { width: min(340px, 100%); margin-top: 24px; }
  .pair { display: flex; align-items: center; gap: 36px; margin: 28px 0 24px; flex-wrap: wrap; }
  .qr { width: 240px; padding: 6px; border-radius: 14px; background: #fff; }
  .qr :global(svg) { display: block; width: 100%; height: auto; }
  li { margin: 10px 0; font-size: 16px; max-width: 40ch; }
  p { max-width: 62ch; }
  .acts { display: flex; gap: 10px; margin-top: 22px; }
</style>
