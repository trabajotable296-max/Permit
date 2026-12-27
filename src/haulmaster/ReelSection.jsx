const REEL_URL = "https://www.facebook.com/share/r/1EuFivXTmX/";
const EMBED = `https://www.facebook.com/plugins/video.php?href=${encodeURIComponent(REEL_URL)}&show_text=false&width=360`;

export default function ReelSection() {
  return (
    <section id="reel" aria-labelledby="reel-h" className="scroll-mt-20 border-t border-ink-700 bg-ink-950 py-12 md:py-16">
      <div className="grid items-center gap-8 md:grid-cols-[1fr_auto] md:gap-12">
        <div>
          <p className="font-mono text-sm uppercase tracking-[0.25em] text-amber">06 Reel</p>
          <h2 id="reel-h" className="mt-2 font-display text-5xl font-black uppercase leading-[0.9] text-bone sm:text-6xl">See it on the road</h2>
          <p className="mt-4 max-w-xl text-lg text-mist">Watch the Texas Haulmaster reel: the whole console in action, from low-bridge reroutes to convoy radio and sheriff escorts.</p>
          <a href={REEL_URL} target="_blank" rel="noopener noreferrer" className="mt-6 inline-flex min-h-11 items-center rounded bg-amber px-5 font-bold uppercase tracking-wide text-ink-950 hover:bg-bone focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber">
            Watch on Facebook
          </a>
        </div>
        <div className="mx-auto w-full max-w-[360px] overflow-hidden rounded-lg border border-ink-600 bg-ink-900">
          <iframe
            title="Texas Haulmaster reel on Facebook"
            src={EMBED}
            width="360"
            height="640"
            loading="lazy"
            allowFullScreen
            allow="autoplay; clipboard-write; encrypted-media; picture-in-picture; web-share"
            className="block aspect-[9/16] h-auto w-full border-0"
          />
        </div>
      </div>
    </section>
  );
}
