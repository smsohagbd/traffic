import type { PortalConfig } from "@/lib/types";
import { parseCustomHeadTags } from "@/lib/head-tags";

const HERO_IMAGE = "https://cfcdn.petadrama.com/img/bare-summer-petadrama/banner.png";

const ITEMS = [
  ["Reckless Collision", "https://cfcdn.petadrama.com/img/reckless-collision-petadrama/thumbnail.png"],
  ["The Illicit Midnight Meeting", "https://cfcdn.petadrama.com/img/the-illicit-midnight-meeting-petadrama/thumbnail.png"],
  ["Rooming With Mom's Bestie", "https://cfcdn.petadrama.com/img/rooming-with-moms-bestie-petadrama/thumbnail.png"],
  ["Bloodmoon Weaver: Rise of the Spider Queen", "https://cfcdn.petadrama.com/img/bloodmoon-weaver-rise-of-the-spider-queen-petadrama/thumbnail.png"],
  ["Bare Summer", "https://cfcdn.petadrama.com/img/bare-summer-petadrama/thumbnail.png"],
  ["Reborn as the Dragon's Nanny", "https://cfcdn.petadrama.com/img/reborn-as-the-dragons-nanny-petadrama/thumbnail.png"],
  ["Unlocked", "https://cfcdn.petadrama.com/img/unlocked-petadrama/thumbnail.png"],
  ["Bachelorette Gone Wild", "https://cfcdn.petadrama.com/img/bachelorette-gone-wild-petadrama/thumbnail.png"],
  ["Double Booked", "https://cfcdn.petadrama.com/img/double-booked-petadrama/thumbnail.png"],
  ["My Ex's Uncle Is My Biggest Fan", "https://cfcdn.petadrama.com/img/my-exs-uncle-is-my-biggest-fan-petadrama/thumbnail.png"],
  ["In Bed With My Alpha Brother-in-Law", "https://cfcdn.petadrama.com/img/in-bed-with-my-alpha-brother-in-law-petadrama/thumbnail.png"],
  ["My Seductive Orc Queen in Another World", "https://cfcdn.petadrama.com/img/my-seductive-orc-queen-in-another-world-petadrama/thumbnail.jpg"],
  ["The Awakening of the Vampire Queen", "https://cfcdn.petadrama.com/img/the-awakening-of-the-vampire-queen-petadrama/thumbnail.webp"],
] as const;

function Link({ href, children, className = "" }: { href: string; children: React.ReactNode; className?: string }) {
  return (
    <a href={href || "#"} target="_blank" rel="noopener nofollow" referrerPolicy="strict-origin-when-cross-origin" className={className}>
      {children}
    </a>
  );
}

export function PortalPage({ portal, customHeadCode }: { portal: PortalConfig; customHeadCode?: string }) {
  const headTags = parseCustomHeadTags(customHeadCode);
  const bodyAd = parseCustomHeadTags(portal.adCode);
  const destination = portal.destinationUrl || portal.links.find((link) => link.url)?.url || "#";

  return (
    <div className="stream-page">
      {headTags.metas.map((attrs, idx) => <meta key={`meta-${idx}`} {...attrs} />)}
      {headTags.links.map((attrs, idx) => <link key={`link-${idx}`} {...attrs} />)}
      {headTags.scripts.map((s, idx) => s.inline ? <script key={`script-${idx}`} {...s.attrs} suppressHydrationWarning dangerouslySetInnerHTML={{ __html: s.inline }} /> : <script key={`script-${idx}`} {...s.attrs} />)}

      <header className="stream-nav">
        <div className="nav-left">
          <Link href={destination} className="brand"><span className="brand-icon">▶</span><span>{portal.heading || "StreamHub"}</span></Link>
          <nav className="nav-links"><Link href={destination} className="active">Home</Link><Link href={destination}>Short</Link><Link href={destination}>Categories</Link><Link href={destination}>Subscribe</Link><Link href={destination}>Download</Link></nav>
        </div>
        <div className="nav-right"><div className="search-box">🔍 <input placeholder="Search titles..." aria-label="Search titles" /></div><button className="nav-pill">🌐 Auto ▾</button><button className="nav-pill">👤 Visitor</button></div>
      </header>

      <main className="stream-container">
        <section className="hero-section">
          <img src={HERO_IMAGE} alt="Bare Summer" className="hero-bg" />
          <div className="hero-overlay" />
          <div className="hero-content"><div className="hero-badges"><span className="hero-tag">Featured #1</span><span className="hero-meta">▶ 2.4M Views • Full HD • Exclusive</span></div><h1 className="hero-title">Bare Summer</h1><p className="hero-desc">Discover the latest featured story and start watching instantly.</p><div className="hero-actions"><Link href={destination} className="btn-hero-play">▶ Watch Now</Link><Link href={destination} className="btn-hero-secondary">🔗 Share</Link></div></div>
        </section>

        <StreamSection title="🎞️ What's New" items={ITEMS.slice(0, 6)} destination={destination} />
        <StreamSection title="🔥 Recommended for You" items={ITEMS.slice(6)} destination={destination} />
      </main>

      {bodyAd.scripts.map((s, idx) => s.inline ? <script key={`ad-${idx}`} {...s.attrs} suppressHydrationWarning dangerouslySetInnerHTML={{ __html: s.inline }} /> : <script key={`ad-${idx}`} {...s.attrs} />)}
      <style>{styles}</style>
    </div>
  );
}

function StreamSection({ title, items, destination }: { title: string; items: readonly (readonly [string, string])[]; destination: string }) {
  return (
    <section className="section-block">
      <div className="section-header"><h2 className="section-title">{title}</h2><Link href={destination} className="more-link">See More ›</Link></div>
      <div className="card-grid">
        {items.map(([name, image]) => (
          <article className="media-card" key={image}>
            <Link href={destination}><div className="poster-wrap"><span className="badge-new">New</span><img src={image} alt={name} loading="lazy" /><span className="views-tag">▶ New</span></div><div className="card-title">{name}</div></Link>
            <div className="card-actions"><Link href={destination} className="btn-watch">▶ Watch</Link><Link href={destination} className="btn-share" aria-label={`Share ${name}`}>🔗</Link></div>
          </article>
        ))}
      </div>
    </section>
  );
}

const styles = `.stream-page{--bg:#0f1014;--nav:#14151a;--card:#1a1c22;--hover:#262932;--accent:#ff5722;--border:#2a2d37;min-height:100vh;background:var(--bg);color:#fff;font-family:Inter,system-ui,sans-serif}.stream-page *{box-sizing:border-box}.stream-page a{text-decoration:none;color:inherit}.stream-nav{background:var(--nav);border-bottom:1px solid var(--border);padding:14px 4%;display:flex;align-items:center;justify-content:space-between;position:sticky;top:0;z-index:10}.nav-left,.nav-links,.nav-right,.hero-badges,.hero-actions,.card-actions{display:flex;align-items:center}.nav-left{gap:32px}.brand{display:flex;align-items:center;gap:8px;font-size:22px;font-weight:700}.brand-icon{background:var(--accent);width:30px;height:30px;border-radius:6px;display:grid;place-items:center}.nav-links{gap:24px;font-size:14px}.nav-links a{color:#d1d5db}.nav-links a:hover,.nav-links .active{color:var(--accent)}.nav-right{gap:12px}.search-box,.nav-pill{background:#1f2128;border:1px solid var(--border);color:#e5e7eb;border-radius:20px;padding:6px 14px}.search-box input{background:transparent;border:0;outline:0;color:#fff;width:170px}.stream-container{max-width:1440px;margin:auto;padding:24px 4% 60px}.hero-section{position:relative;min-height:380px;border-radius:16px;overflow:hidden;margin-bottom:38px;display:flex;align-items:center;border:1px solid var(--border)}.hero-bg{position:absolute;inset:0;width:100%;height:100%;object-fit:cover}.hero-overlay{position:absolute;inset:0;background:linear-gradient(90deg,rgba(15,16,20,.96),rgba(15,16,20,.78) 48%,rgba(15,16,20,.2))}.hero-content{position:relative;z-index:1;max-width:580px;padding:36px 42px}.hero-badges{gap:10px;margin-bottom:14px}.hero-tag,.badge-new{background:var(--accent);font-size:11px;font-weight:700;padding:4px 10px;border-radius:5px}.hero-meta{font-size:13px;color:#d1d5db}.hero-title{font-size:34px;margin:0 0 12px}.hero-desc{color:#cbd5e1;line-height:1.6}.hero-actions{gap:12px}.btn-hero-play,.btn-watch{background:var(--accent);font-weight:700}.btn-hero-play,.btn-hero-secondary{padding:11px 22px;border-radius:25px}.btn-hero-secondary{background:#ffffff1f;border:1px solid #ffffff33}.section-block{margin-bottom:42px}.section-header{display:flex;justify-content:space-between;align-items:center;margin-bottom:18px}.section-title{font-size:20px}.more-link{font-size:13px;color:#9ca3af}.card-grid{display:grid;grid-template-columns:repeat(6,1fr);gap:18px}.media-card{background:var(--card);border-radius:12px;padding:8px}.poster-wrap{position:relative;aspect-ratio:2/3;border-radius:10px;overflow:hidden;background:#1c1e26}.poster-wrap img{width:100%;height:100%;object-fit:cover}.badge-new,.views-tag{position:absolute;color:#fff;font-size:11px;padding:2px 8px;border-radius:4px}.badge-new{top:8px;left:8px;background:#00c853}.views-tag{bottom:8px;right:8px;background:#000a}.card-title{margin-top:10px;font-size:14px;font-weight:600;min-height:38px}.card-actions{gap:8px;margin-top:10px}.btn-watch{flex:1;border-radius:20px;padding:7px;text-align:center;font-size:12px}.btn-share{width:32px;height:32px;border-radius:50%;background:#14151a;border:1px solid var(--border);display:grid;place-items:center}@media(max-width:1200px){.card-grid{grid-template-columns:repeat(4,1fr)}}@media(max-width:768px){.nav-links,.search-box{display:none}.hero-section{min-height:300px}.hero-content{padding:24px}.hero-title{font-size:24px}.card-grid{grid-template-columns:repeat(2,1fr);gap:12px}}`;
