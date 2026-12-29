import { ArrowLeft, CalendarDays, MapPin, Package, ShieldCheck, Sparkles } from "lucide-react";
import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { ErrorMessage, FormField, LoadingState, StatusBadge, SuccessMessage } from "../components/common";
import { useAuth } from "../context/useAuth";
import { api, getErrorMessage } from "../services/api";
import { formatDate } from "../utils/format";

export default function ItemDetailPage() {
  const { id } = useParams();
  const { user } = useAuth();
  const [item, setItem] = useState(null);
  const [loadedId, setLoadedId] = useState(null);
  const [lostReports, setLostReports] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [claimError, setClaimError] = useState("");
  const [success, setSuccess] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [claimForm, setClaimForm] = useState({
    lostReportId: "",
    ownershipEvidence: "",
    distinctiveFeatures: "",
    contents: "",
    identifyingMark: "",
  });

  useEffect(() => {
    let active = true;
    Promise.all([
      api.get(`/items/${id}`),
      user ? api.get("/items/my", { params: { type: "lost", status: "open", limit: 50 } }) : Promise.resolve(null),
    ])
      .then(([itemResponse, lostResponse]) => {
        if (!active) return;
        setItem(itemResponse.data.item);
        setLostReports(lostResponse?.data.items || []);
        setError("");
        setLoadedId(id);
      })
      .catch((requestError) => {
        if (active) {
          setError(getErrorMessage(requestError, "We couldn’t load this report."));
          setLoadedId(id);
        }
      })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [id, user]);

  async function submitClaim(event) {
    event.preventDefault();
    setClaimError("");
    setSuccess("");
    setSubmitting(true);
    const identifyingDetails = Object.fromEntries(
      [["distinctiveFeatures", claimForm.distinctiveFeatures], ["contents", claimForm.contents], ["identifyingMark", claimForm.identifyingMark]]
        .filter(([, value]) => value.trim())
        .map(([key, value]) => [key, value.trim()]),
    );
    const body = {
      evidence: {
        ownershipEvidence: claimForm.ownershipEvidence.trim(),
        ...(Object.keys(identifyingDetails).length ? { identifyingDetails } : {}),
      },
      ...(claimForm.lostReportId ? { lostReportId: claimForm.lostReportId } : {}),
    };
    try {
      await api.post(`/items/${id}/claims`, body);
      setSuccess("Your claim was submitted privately to the finder.");
      setClaimForm({ lostReportId: "", ownershipEvidence: "", distinctiveFeatures: "", contents: "", identifyingMark: "" });
    } catch (requestError) {
      setClaimError(getErrorMessage(requestError, "We couldn’t submit your claim."));
    } finally {
      setSubmitting(false);
    }
  }

  if (loading || loadedId !== id) return <section className="page-wrap"><LoadingState label="Loading report..." /></section>;
  if (error || !item) return <section className="page-wrap"><div className="container"><ErrorMessage>{error || "Report not found."}</ErrorMessage><Link to="/items" className="text-link"><ArrowLeft size={15} /> Back to browse</Link></div></section>;

  const canClaim = user && item.type === "found" && item.status === "open";

  return (
    <section className="page-wrap">
      <div className="container detail-container">
        <Link to="/items" className="back-link"><ArrowLeft size={16} /> Back to reports</Link>
        <div className="detail-layout">
          <article className="detail-main content-panel">
            <div className="detail-cover">
              <div className={`detail-cover-icon detail-${item.type}`}><Package size={30} /></div>
              <span className={`type-pill type-${item.type}`}>{item.type === "lost" ? "Lost item" : "Found item"}</span>
              <StatusBadge status={item.status} />
            </div>
            <div className="detail-content">
              <span className="eyebrow">{item.category}</span>
              <h1>{item.title}</h1>
              <p className="detail-description">{item.description}</p>
              <div className="detail-facts">
                <div><MapPin size={18} /><span><small>Reported location</small><strong>{item.location}</strong></span></div>
                <div><CalendarDays size={18} /><span><small>Incident date</small><strong>{formatDate(item.incidentDate)}</strong></span></div>
                <div><Package size={18} /><span><small>Report status</small><strong>{item.status === "open" ? "Open for connections" : "Resolved"}</strong></span></div>
              </div>
              <div className="detail-safety-note"><ShieldCheck size={18} /><p><strong>Personal details stay private.</strong><br />FindIt doesn’t display reporter identities on public reports.</p></div>
            </div>
          </article>

          <aside className="detail-sidebar">
            {item.type === "lost" && item.status === "open" && user && (
              <div className="side-callout">
                <Sparkles size={19} />
                <h3>Explore possible matches</h3>
                <p>Compare this report with open found reports. Similarity is a clue, not proof.</p>
                <Link className="button button-secondary button-wide" to={`/items/${item._id}/matches`}>View smart matches</Link>
              </div>
            )}
            {canClaim ? (
              <div className="claim-form-card">
                <span className="eyebrow">Ownership claim</span>
                <h2>Think this could be yours?</h2>
                <p>Share private details only the owner would know. The finder will review them.</p>
                <div className="privacy-callout"><ShieldCheck size={16} /><span>Your evidence is visible only to you and this item’s finder. Never include passwords or government ID numbers.</span></div>
                <form className="stack-form" onSubmit={submitClaim}>
                  <ErrorMessage>{claimError}</ErrorMessage>
                  <SuccessMessage>{success}</SuccessMessage>
                  <FormField label="Link a lost report (optional)" id="lost-report-select">
                    <select id="lost-report-select" value={claimForm.lostReportId} onChange={(event) => setClaimForm({ ...claimForm, lostReportId: event.target.value })}>
                      <option value="">No linked report</option>
                      {lostReports.map((report) => <option key={report._id} value={report._id}>{report.title} · {report.category}</option>)}
                    </select>
                    {claimForm.lostReportId && lostReports.find((report) => report._id === claimForm.lostReportId)?.category !== item.category && <small className="field-hint">The linked report must use the same category as this found item.</small>}
                  </FormField>
                  <FormField label="Why do you believe this is yours?" id="ownership-evidence" hint="20–2,000 characters. Include a detail not shown in this public report.">
                    <textarea id="ownership-evidence" required minLength={20} maxLength={2000} rows={4} value={claimForm.ownershipEvidence} onChange={(event) => setClaimForm({ ...claimForm, ownershipEvidence: event.target.value })} />
                  </FormField>
                  <FormField label="Distinctive features (optional)" id="distinctive-features"><input id="distinctive-features" maxLength={1000} value={claimForm.distinctiveFeatures} onChange={(event) => setClaimForm({ ...claimForm, distinctiveFeatures: event.target.value })} /></FormField>
                  <FormField label="Contents (optional)" id="item-contents"><input id="item-contents" maxLength={1000} value={claimForm.contents} onChange={(event) => setClaimForm({ ...claimForm, contents: event.target.value })} /></FormField>
                  <FormField label="Identifying mark (optional)" id="identifying-mark"><input id="identifying-mark" maxLength={500} value={claimForm.identifyingMark} onChange={(event) => setClaimForm({ ...claimForm, identifyingMark: event.target.value })} /></FormField>
                  <button className="button button-primary button-wide" type="submit" disabled={submitting}>{submitting ? "Submitting claim..." : "Submit private claim"}</button>
                </form>
              </div>
            ) : (
              <div className="side-callout">
                <h3>{item.status === "resolved" ? "This report is resolved" : "Looking for something?"}</h3>
                <p>{item.status === "resolved" ? "This item is no longer open for new claims." : "Sign in to submit a private claim for an open found item."}</p>
                {!user && item.type === "found" && item.status === "open" && <Link className="button button-primary button-wide" to="/login">Sign in to claim</Link>}
                {item.type === "found" && item.status === "open" && user && <p className="field-hint">Your account may own this report. The server verifies ownership before accepting a claim.</p>}
              </div>
            )}
            <div className="detail-matching-note"><Sparkles size={17} /><span>Smart match scores show similarity only. A score never confirms ownership.</span></div>
          </aside>
        </div>
      </div>
    </section>
  );
}
