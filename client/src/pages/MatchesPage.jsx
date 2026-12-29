import { ArrowLeft, ArrowRight, Info, Sparkles } from "lucide-react";
import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { ErrorMessage, ItemCard, LoadingState, PageHeading } from "../components/common";
import { api, getErrorMessage } from "../services/api";

export default function MatchesPage() {
  const { id } = useParams();
  const [matches, setMatches] = useState([]);
  const [source, setSource] = useState(null);
  const [loadedId, setLoadedId] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    Promise.all([api.get(`/items/${id}`), api.get(`/items/${id}/matches`)])
      .then(([itemResponse, matchResponse]) => {
        if (active) {
          setSource(itemResponse.data.item);
          setMatches(matchResponse.data.matches);
          setError("");
          setLoadedId(id);
        }
      })
      .catch((requestError) => {
        if (active) {
          setError(getErrorMessage(requestError, "We couldn’t load smart matches."));
          setLoadedId(id);
        }
      })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [id]);

  if (loading || loadedId !== id) return <section className="page-wrap"><LoadingState label="Comparing reports..." /></section>;

  return (
    <section className="page-wrap">
      <div className="container">
        <Link to="/reports" className="back-link"><ArrowLeft size={16} /> Back to your reports</Link>
        <PageHeading
          eyebrow="Smart matching"
          title="Possible connections"
          description={source ? `Reports that may relate to “${source.title}”.` : "Reports that may be related to yours."}
        />
        <div className="matching-disclaimer"><Info size={18} /><p><strong>Similarity is a starting point, not proof.</strong> The score compares report details. It does not verify ownership or make a claim decision.</p></div>
        <ErrorMessage>{error}</ErrorMessage>
        {!error && matches.length ? (
          <div className="match-list">
            {matches.map((match) => <MatchCard match={match} key={match.item._id} />)}
          </div>
        ) : !error ? (
          <div className="empty-state content-panel">
            <span className="empty-icon"><Sparkles size={22} /></span>
            <h3>No possible matches yet</h3>
            <p>FindIt didn’t find open reports that meet the matching criteria. You can check again as new reports are added.</p>
            <Link to="/items" className="button button-secondary button-small">Browse all reports <ArrowRight size={15} /></Link>
          </div>
        ) : null}
      </div>
    </section>
  );
}

function MatchCard({ match }) {
  const score = match.scoreBreakdown;
  const parts = [
    ["Title", score.title],
    ["Category", score.category],
    ["Description", score.description],
    ["Location", score.location],
    ["Incident date", score.incidentDate],
  ];
  return (
    <article className="match-card">
      <div className="match-card-item"><ItemCard item={match.item} /></div>
      <aside className="match-score-panel">
        <div className="match-score-head">
          <span className="match-score-icon"><Sparkles size={18} /></span>
          <span><small>SIMILARITY SCORE</small><strong>{match.score}<small>/100</small></strong></span>
        </div>
        <span className={`match-level match-level-${match.matchLevel}`}>{match.matchLevel} match</span>
        <div className="score-breakdown">
          {parts.map(([label, detail]) => (
            <div className="score-row" key={label}>
              <span>{label}</span><strong>{detail.score}<small> · {detail.weight}% weight</small></strong>
              <div className="score-track" aria-label={`${label} score ${detail.score} out of 100`}><span style={{ width: `${detail.score}%` }} /></div>
              <small className="score-contribution">Weighted contribution: {detail.weightedScore}</small>
            </div>
          ))}
        </div>
        <p className="score-note">Weighted similarity only—not an ownership decision.</p>
        <Link to={`/items/${match.item._id}`} className="text-link">View report <ArrowRight size={15} /></Link>
      </aside>
    </article>
  );
}
