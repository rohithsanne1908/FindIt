import { ArrowRight, ArrowUpRight, Check, LockKeyhole, Search, ShieldCheck, Sparkles } from "lucide-react";
import { Link } from "react-router-dom";
import { useAuth } from "../context/useAuth";

const steps = [
  { number: "01", title: "Share the details", description: "Post a lost or found report with the information that matters." },
  { number: "02", title: "Explore possible matches", description: "Compare reports with transparent similarity signals, never an ownership verdict." },
  { number: "03", title: "Verify and return", description: "Share private evidence with the finder and confirm the handover together." },
];

export default function LandingPage() {
  const { user } = useAuth();
  const dashboardPath = user ? "/dashboard" : "/register";

  return (
    <div className="landing-page">
      <section className="hero-section">
        <div className="container hero-grid">
          <div className="hero-copy">
            <span className="eyebrow"><span className="eyebrow-dot" /> A clearer way to reunite</span>
            <h1>Lost something?<br /><span>Let’s find its way home.</span></h1>
            <p className="hero-description">
              FindIt brings lost and found reports together, helps surface possible matches, and gives people a private way to verify ownership.
            </p>
            <div className="hero-actions">
              <Link className="button button-primary button-large" to="/items/new?type=lost">
                Report lost item <ArrowRight size={17} />
              </Link>
              <Link className="button button-secondary button-large" to="/items/new?type=found">
                Report found item
              </Link>
            </div>
            <Link className="text-link hero-browse-link" to="/items">Browse recent reports <ArrowUpRight size={15} /></Link>
            <div className="hero-trust">
              <span><ShieldCheck size={17} /> Private ownership evidence</span>
              <span><Check size={17} /> Handover confirmed by both people</span>
            </div>
          </div>
          <div className="hero-visual" aria-label="Illustration showing reports connecting to a possible match">
            <div className="visual-glow" />
            <div className="visual-orbit orbit-one" />
            <div className="visual-orbit orbit-two" />
            <div className="visual-node node-lost">
              <span className="node-icon node-icon-coral"><Search size={19} /></span>
              <span><small>LOST REPORT</small><strong>Something you miss</strong></span>
              <span className="node-status">Open</span>
            </div>
            <div className="visual-node node-found">
              <span className="node-icon node-icon-teal"><Sparkles size={19} /></span>
              <span><small>FOUND REPORT</small><strong>Something someone found</strong></span>
              <span className="node-status">Open</span>
            </div>
            <div className="visual-match">
              <span className="match-icon"><Sparkles size={18} /></span>
              <span><strong>Possible connection</strong><small>Review details together</small></span>
              <span className="match-line" />
            </div>
            <div className="visual-note"><LockKeyhole size={15} /> Ownership is verified privately</div>
            <div className="visual-stamp">A match is a clue,<br />not proof.</div>
          </div>
        </div>
      </section>

      <section className="home-quick-actions">
        <div className="container quick-action-grid">
          <Link to="/items/new?type=lost" className="quick-action-card">
            <span className="quick-icon quick-coral"><Search size={20} /></span>
            <span><strong>I lost something</strong><small>Create a report and share what you remember.</small></span>
            <ArrowRight size={18} />
          </Link>
          <Link to="/items/new?type=found" className="quick-action-card">
            <span className="quick-icon quick-teal"><Sparkles size={20} /></span>
            <span><strong>I found something</strong><small>Help its owner discover it’s been found.</small></span>
            <ArrowRight size={18} />
          </Link>
          <Link to="/items" className="quick-action-card">
            <span className="quick-icon quick-navy"><ArrowUpRight size={20} /></span>
            <span><strong>Browse reports</strong><small>Look through real lost and found reports.</small></span>
            <ArrowRight size={18} />
          </Link>
        </div>
      </section>

      <section className="section-pad">
        <div className="container">
          <div className="section-heading centered">
            <span className="eyebrow">Simple by design</span>
            <h2>From “lost” to “back where it belongs.”</h2>
            <p>A considered process keeps reports useful and ownership decisions in the right hands.</p>
          </div>
          <div className="steps-grid">
            {steps.map((step) => (
              <article className="step-card" key={step.number}>
                <span className="step-number">{step.number}</span>
                <h3>{step.title}</h3>
                <p>{step.description}</p>
              </article>
            ))}
          </div>
        </div>
      </section>

      <section className="trust-section section-pad">
        <div className="container trust-grid">
          <div className="trust-copy">
            <span className="eyebrow">Trust, built into the process</span>
            <h2>A promising match is only the beginning.</h2>
            <p>Similarity helps people find reports worth comparing. It does not verify who owns an item. Claimants share private identifying details with the finder, and both people confirm the handover before a report is resolved.</p>
            <Link to={dashboardPath} className="text-link">Get started with FindIt <ArrowRight size={16} /></Link>
          </div>
          <div className="trust-checklist">
            <div><span><Check size={17} /></span><p><strong>Private evidence</strong><small>Claim details are shared only with the claimant and finder.</small></p></div>
            <div><span><Check size={17} /></span><p><strong>Finder stays in control</strong><small>The finder reviews and decides whether to approve a claim.</small></p></div>
            <div><span><Check size={17} /></span><p><strong>Two-sided handover</strong><small>The item is resolved only after both people confirm its return.</small></p></div>
          </div>
        </div>
      </section>

      <section className="bottom-cta">
        <div className="container bottom-cta-inner">
          <div><span className="eyebrow">Every detail can help</span><h2>Start with a report.</h2></div>
          <div className="hero-actions">
            <Link className="button button-primary button-large" to="/items/new?type=lost">Report lost item <ArrowRight size={17} /></Link>
            <Link className="button button-ghost button-large" to="/items">Browse items</Link>
          </div>
        </div>
      </section>
    </div>
  );
}
