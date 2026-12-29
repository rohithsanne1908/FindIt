import { ArrowRight, CheckCircle2, ClipboardList, Plus, ShieldCheck } from "lucide-react";
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { ErrorMessage, ItemCard, LoadingState, PageHeading, StatusBadge } from "../components/common";
import { useAuth } from "../context/useAuth";
import { api, getErrorMessage } from "../services/api";
import { formatDate } from "../utils/format";

export default function DashboardPage() {
  const { user } = useAuth();
  const [dashboard, setDashboard] = useState(null);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    async function load() {
      setError("");
      try {
        const [allReportsResponse, openReportsResponse, claimsResponse, foundReportsResponse] = await Promise.all([
          api.get("/items/my", { params: { limit: 1 } }),
          api.get("/items/my", { params: { status: "open", limit: 1 } }),
          api.get("/claims/mine", { params: { limit: 5 } }),
          api.get("/items/my", { params: { type: "found", limit: 10 } }),
        ]);
        const foundReports = foundReportsResponse.data.items;
        const receivedResults = await Promise.allSettled(
          foundReports.map((item) => api.get(`/items/${item._id}/claims`, { params: { limit: 10 } })),
        );
        if (active) {
          const incoming = receivedResults
            .filter((result) => result.status === "fulfilled")
            .flatMap((result) => result.value.data.claims);
          setDashboard({
            reportTotal: allReportsResponse.data.pagination.total,
            openTotal: openReportsResponse.data.pagination.total,
            ownClaims: claimsResponse.data.claims,
            ownClaimTotal: claimsResponse.data.pagination.total,
            incomingClaims: incoming.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt)).slice(0, 5),
            incomingClaimLoadFailed: receivedResults.some((result) => result.status === "rejected"),
            foundReportTotal: foundReportsResponse.data.pagination.total,
          });
        }
      } catch (requestError) {
        if (active) {
          setError(getErrorMessage(requestError, "We couldn’t load your dashboard."));
        }
      }
    }
    load();
    return () => { active = false; };
  }, []);

  if (!dashboard && !error) {
    return <section className="page-wrap"><LoadingState label="Preparing your dashboard..." /></section>;
  }

  return (
    <section className="page-wrap">
      <div className="container">
        <PageHeading
          eyebrow="Your FindIt overview"
          title={`Good to see you, ${user?.name?.split(" ")[0] || "there"}.`}
          description="A clear view of your reports and the claims that need your attention."
          actions={
            <div className="inline-actions">
              <Link to="/items/new?type=lost" className="button button-secondary"><Plus size={16} /> Lost report</Link>
              <Link to="/items/new?type=found" className="button button-primary"><Plus size={16} /> Found report</Link>
            </div>
          }
        />
        <ErrorMessage>{error}</ErrorMessage>
        {dashboard && (
          <>
            <div className="stats-grid">
              <article className="stat-card"><span className="stat-icon stat-blue"><ClipboardList size={19} /></span><span className="stat-label">Your reports</span><strong>{dashboard.reportTotal}</strong><small>All reports you’ve created</small></article>
              <article className="stat-card"><span className="stat-icon stat-green"><CheckCircle2 size={19} /></span><span className="stat-label">Open reports</span><strong>{dashboard.openTotal}</strong><small>Ready for a possible connection</small></article>
              <article className="stat-card"><span className="stat-icon stat-purple"><ShieldCheck size={19} /></span><span className="stat-label">Claims submitted</span><strong>{dashboard.ownClaimTotal}</strong><small>Private ownership claims</small></article>
              <article className="stat-card"><span className="stat-icon stat-orange"><ShieldCheck size={19} /></span><span className="stat-label">Found reports</span><strong>{dashboard.foundReportTotal}</strong><small>Reports shared by you</small></article>
            </div>

            <div className="dashboard-grid">
              <section className="content-panel">
                <div className="panel-heading">
                  <div><span className="eyebrow">Recent activity</span><h2>Your submitted claims</h2></div>
                  <Link to="/claims" className="text-link">View all <ArrowRight size={15} /></Link>
                </div>
                {dashboard.incomingClaimLoadFailed && <ErrorMessage>Some incoming claim activity could not be loaded. Open the claim manager to retry.</ErrorMessage>}
                {dashboard.ownClaims.length ? (
                  <div className="activity-list">
                    {dashboard.ownClaims.map((claim) => (
                      <div className="activity-row" key={claim._id}>
                        <span className={`activity-icon activity-${claim.status}`}><ShieldCheck size={17} /></span>
                        <div className="activity-copy"><strong>Ownership claim</strong><small>Submitted {formatDate(claim.createdAt)}</small></div>
                        <StatusBadge status={claim.status} />
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="panel-empty"><p>You haven’t submitted a claim yet.</p><Link to="/items" className="text-link">Browse found items <ArrowRight size={15} /></Link></div>
                )}
              </section>
              <section className="content-panel">
                <div className="panel-heading">
                  <div><span className="eyebrow">Finder activity</span><h2>Claims received</h2></div>
                  <Link to="/claims" className="text-link">Manage <ArrowRight size={15} /></Link>
                </div>
                {dashboard.incomingClaims.length ? (
                  <div className="activity-list">
                    {dashboard.incomingClaims.map((claim) => (
                      <div className="activity-row" key={claim._id}>
                        <span className={`activity-icon activity-${claim.status}`}><ShieldCheck size={17} /></span>
                        <div className="activity-copy"><strong>Ownership claim</strong><small>Received {formatDate(claim.createdAt)}</small></div>
                        <StatusBadge status={claim.status} />
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="panel-empty"><p>No claims have arrived for your found reports.</p><Link to="/reports" className="text-link">View your reports <ArrowRight size={15} /></Link></div>
                )}
                {dashboard.foundReportTotal > 10 && <small className="panel-footnote">Recent claims are shown for your 10 latest found reports.</small>}
              </section>
            </div>

            <section className="dashboard-prompt">
              <div className="prompt-icon"><ShieldCheck size={21} /></div>
              <div><strong>Review claims with care</strong><p>Similarity can point to a possibility. Only private identifying details and your judgment help verify ownership.</p></div>
              <Link className="button button-secondary button-small" to="/claims">Open claim manager <ArrowRight size={15} /></Link>
            </section>

            <section className="dashboard-latest">
              <div className="panel-heading">
                <div><span className="eyebrow">Your reports</span><h2>Keep the details current</h2></div>
                <Link to="/reports" className="text-link">Manage reports <ArrowRight size={15} /></Link>
              </div>
              <LatestReports />
            </section>
          </>
        )}
      </div>
    </section>
  );
}

function LatestReports() {
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  useEffect(() => {
    let active = true;
    api.get("/items/my", { params: { limit: 3 } })
      .then(({ data }) => { if (active) setItems(data.items); })
      .catch((requestError) => { if (active) setError(getErrorMessage(requestError, "We couldn’t load your recent reports.")); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);
  if (loading) {
    return <LoadingState label="Loading reports..." />;
  }
  if (error) {
    return <ErrorMessage>{error}</ErrorMessage>;
  }
  if (!items.length) {
    return <div className="panel-empty"><p>Your reports will appear here.</p></div>;
  }
  return <div className="item-grid item-grid-three">{items.map((item) => <ItemCard key={item._id} item={item} />)}</div>;
}
