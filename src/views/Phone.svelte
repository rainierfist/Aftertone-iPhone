<script>
  import { invoke } from '../lib/api.svelte.js'
  import Icon from '../parts/Icon.svelte'
  import Backdrop from '../parts/Backdrop.svelte'
  import { library, save, toast } from '../lib/library.svelte.js'
  import { melt, giveWay } from '../lib/motion.js'
  let link = $state(null)
  let busy = $state(false)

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
    <div class="pair">
      <div class="qr" aria-label="QR code">{@html link.qr}</div>
      <ol>
        <li>{link.url.startsWith('http://100.') ? 'Turn on Tailscale on your iPhone. Any Wi-Fi or mobile data works.' : 'Put your iPhone on the same Wi-Fi as this PC.'}</li>
        <li>Point the Camera app at the code and open the link in Safari.</li>
        <li>Tap Share, then <strong>Add to Home Screen</strong>.</li>
        <li>Open Aftertone from your Home Screen.</li>
      </ol>
    </div>
    <p class="dim">Your PC finds and sends the music, so keep Aftertone open here while you listen. If Windows asks about network access, allow it on private networks. The code holds a private key: anyone on your Wi-Fi who scans it can use your player.</p>
    <div class="acts"><button class="pill" onclick={off}>Turn off</button><button class="pill" onclick={forget}>Sign out all phones</button></div>
  </div>{:else}<div in:melt={{ ms: 320 }} out:giveWay>
    <p class="lead">The same player, library and playlists on your phone, with songs that keep playing when the screen is locked.</p>
    <button class="start" disabled={busy} onclick={on}><Icon name="phone" />Turn on for iPhone</button>
  </div>{/if}
</div>

<style>
  h1 { font-size: clamp(34px, 4vw, 56px); max-width: 14ch; }
  .lead { margin: 18px 0 26px; font-size: 17px; max-width: 46ch; color: var(--dim); }
  .start { display: inline-flex; align-items: center; gap: 10px; padding: 13px 22px; border-radius: 99px; background: var(--accent); color: var(--on-accent); font-weight: 700; }
  .pair { display: flex; align-items: center; gap: 36px; margin: 28px 0 24px; flex-wrap: wrap; }
  .qr { width: 240px; padding: 6px; border-radius: 14px; background: #fff; }
  .qr :global(svg) { display: block; width: 100%; height: auto; }
  li { margin: 10px 0; font-size: 16px; max-width: 40ch; }
  p { max-width: 62ch; }
  .acts { display: flex; gap: 10px; margin-top: 22px; }
</style>
