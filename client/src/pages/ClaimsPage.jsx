import { Check, CheckCircle2, Clock3, ShieldCheck, XCircle } from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { api, getErrorMessage } from "../services/api";
import {
  ConfirmDialog,
  EmptyState,
  ErrorMessage,
  LoadingState,
  PageHeading,
  Pagination,
  StatusBadge,
  SuccessMessage,
} from "../components/common";
import { formatDate } from "../utils/format";

export default function ClaimsPage() {
  const [outgoingPage, setOutgoingPage] = useState(1);
  const [reportPage, setReportPage] = useState(1);
  const [incomingPage, setIncomingPage] = useState(1);
  const [outgoingData, setOutgoingData] = useState(null);
  const [foundData, setFoundData] = useState(null);
  const [selectedFoundId, setSelectedFoundId] = useState("");
  const [incomingData, setIncomingData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [incomingLoading, setIncomingLoading] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [busyClaimId, setBusyClaimId] = useState("");
  const [confirmation, setConfirmation] = useState(null);
  const requestLists = useCallback(() => Promise.all([
    api.get("/claims/mine", { params: { page: outgoingPage, limit: 10 } }),
    api.get("/items/my", { params: { type: "found", page: reportPage, limit: 10 } }),
  ]), [outgoingPage, reportPage]);
  const requestIncoming = useCallback(async (foundItemId, page) => {
    const { data } = await api.get(`/items/${foundItemId}/claims`, { params: { page, limit: 10 } });
    return data;
  }, []);

  const applyLists = useCallback(([claimsResponse, foundResponse]) => {
    setOutgoingData(claimsResponse.data);
    setFoundData(foundResponse.data);
    const reports = foundResponse.data.items;
    if (reports.length) {
      setIncomingLoading(true);
      setSelectedFoundId((current) => reports.some((item) => item._id === current) ? current : reports[0]._id);
    } else {
      setSelectedFoundId("");
      setIncomingData(null);
      setIncomingLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    requestLists()
      .then((responses) => {
        if (active) applyLists(responses);
      })
      .catch((requestError) => {
        if (active) setError(getErrorMessage(requestError, "We couldn’t load your claims."));
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => { active = false; };
  }, [applyLists, requestLists]);

  useEffect(() => {
    if (!selectedFoundId) return undefined;
    let active = true;
    requestIncoming(selectedFoundId, incomingPage)
      .then((data) => { if (active) setIncomingData(data); })
      .catch((requestError) => {
        if (active) {
          setError(getErrorMessage(requestError, "We couldn’t load claims for this found report."));
          setIncomingData(null);
        }
      })
      .finally(() => { if (active) setIncomingLoading(false); });
    return () => { active = false; };
  }, [incomingPage, requestIncoming, selectedFoundId]);

  async function runAction(claim, action, body = {}) {
    setBusyClaimId(claim._id);
    setError("");
    setSuccess("");
    setConfirmation(null);
    try {
      const { data } = await api.post(`/claims/${claim._id}/${action}`, body);
      if (action === "cancellation") {
        setSuccess(data.claim.status === "cancelled"
          ? "The approved claim was cancelled. Both reports remain open."
          : "Your cancellation consent was recorded. The other party must also consent.");
      } else if (action === "handover-confirmation") {
        setSuccess(data.claim.status === "completed"
          ? "Handover confirmed by both people. The reports have been resolved."
          : "Your handover confirmation was recorded. The other person must confirm too.");
      } else {
        setSuccess("Claim updated.");
      }
      const responses = await requestLists();
      applyLists(responses);
      if (selectedFoundId) {
        setIncomingLoading(true);
        try {
          setIncomingData(await requestIncoming(selectedFoundId, incomingPage));
        } finally {
          setIncomingLoading(false);
        }
      }
    } catch (requestError) {
      setError(getErrorMessage(requestError, "We couldn’t update this claim."));
    } finally {
      setBusyClaimId("");
    }
  }

  function askForConfirmation(claim, action) {
    setConfirmation({ claim, action });
  }

  function changeOutgoingPage(nextPage) {
    setLoading(true);
    setError("");
    setOutgoingPage(nextPage);
  }

  function changeReportPage(nextPage) {
    setLoading(true);
    setError("");
    setIncomingPage(1);
    setReportPage(nextPage);
  }

  function changeIncomingPage(nextPage) {
    setIncomingLoading(true);
    setError("");
    setIncomingPage(nextPage);
  }

  const outgoingClaims = outgoingData?.claims || [];
  const incomingClaims = incomingData?.claims || [];
  const selectedFound = useMemo(
    () => foundData?.items.find((item) => item._id === selectedFoundId),
    [foundData, selectedFoundId],
  );

  if (loading && !outgoingData) {
    return <section className="page-wrap"><LoadingState label="Loading claims..." /></section>;
  }

  return (
    <section className="page-wrap">
      <div className="container">
        <PageHeading
          eyebrow="Private ownership workflow"
          title="Claim manager"
          description="Follow the reports you’ve claimed and review claims on your found reports."
        />
        <ErrorMessage>{error}</ErrorMessage>
        <SuccessMessage>{success}</SuccessMessage>

        <section className="claim-section content-panel">
          <div className="panel-heading">
            <div><span className="eyebrow">As a claimant</span><h2>Claims you submitted</h2><p>Private evidence is visible only to you and the finder.</p></div>
            {outgoingData && <span className="section-count">{outgoingData.pagination.total}</span>}
          </div>
          {outgoingClaims.length ? (
            <div className="claim-list">
              {outgoingClaims.map((claim) => (
                <ClaimCard
                  key={claim._id}
                  claim={claim}
                  direction="outgoing"
                  busy={busyClaimId === claim._id}
                  onAction={(action, body) => runAction(claim, action, body)}
                  onConfirm={(action) => askForConfirmation(claim, action)}
                />
              ))}
            </div>
          ) : (
            <EmptyState title="No claims submitted" description="When you see an open found report that may be yours, you can send the finder private ownership details." action={{ label: "Browse found reports", to: "/items?type=found" }} />
          )}
          <Pagination pagination={outgoingData?.pagination} onPageChange={changeOutgoingPage} />
        </section>

        <section className="claim-section content-panel">
          <div className="panel-heading incoming-heading">
            <div><span className="eyebrow">As a finder</span><h2>Claims on your found reports</h2><p>Review evidence privately and decide what happens next.</p></div>
            {foundData?.pagination && <Pagination pagination={foundData.pagination} onPageChange={changeReportPage} />}
          </div>
          {foundData?.items?.length ? (
            <>
              <label className="form-field found-report-select" htmlFor="received-report-select">
                <span>Choose a found report</span>
                <select id="received-report-select" value={selectedFoundId} onChange={(event) => { setIncomingLoading(true); setError(""); setIncomingPage(1); setSelectedFoundId(event.target.value); }}>
                  {foundData.items.map((item) => <option key={item._id} value={item._id}>{item.title} · {item.status}</option>)}
                </select>
              </label>
              {selectedFound && <p className="selected-report-note">Showing claims for <strong>{selectedFound.title}</strong>.</p>}
              {incomingLoading ? <LoadingState label="Loading received claims..." /> : incomingClaims.length ? (
                <div className="claim-list">
                  {incomingClaims.map((claim) => (
                    <ClaimCard
                      key={claim._id}
                      claim={claim}
                      direction="incoming"
                      busy={busyClaimId === claim._id}
                      onAction={(action, body) => runAction(claim, action, body)}
                      onConfirm={(action) => askForConfirmation(claim, action)}
                    />
                  ))}
                </div>
              ) : (
                <EmptyState title="No claims for this report" description="New claims will appear here for you to review." />
              )}
              <Pagination pagination={incomingData?.pagination} onPageChange={changeIncomingPage} />
            </>
          ) : (
            <EmptyState title="No found reports yet" description="Found reports you create will appear here when someone submits an ownership claim." action={{ label: "Report a found item", to: "/items/new?type=found" }} />
          )}
        </section>
      </div>

      {confirmation && (
        <ConfirmDialog
          title={confirmation.action === "withdraw" ? "Withdraw this claim?" : confirmation.action === "reject" ? "Reject this claim?" : "Cancel this approved claim?"}
          message={confirmation.action === "withdraw"
            ? "This pending claim will be withdrawn. You can submit another claim later if the report is still open."
            : confirmation.action === "reject"
              ? "The claim will be rejected and the claimant will see the decision."
              : "If handover confirmation has started, the other person must also agree before the approved claim is cancelled."}
          confirmLabel={confirmation.action === "withdraw" ? "Withdraw claim" : confirmation.action === "reject" ? "Reject claim" : "Continue"}
          danger
          busy={busyClaimId === confirmation.claim._id}
          onCancel={() => setConfirmation(null)}
          onConfirm={() => runAction(confirmation.claim, confirmation.action)}
        />
      )}
    </section>
  );
}

function ClaimCard({ claim, direction, busy, onAction, onConfirm }) {
  const ownConfirmation = direction === "outgoing" ? "claimantConfirmedAt" : "finderConfirmedAt";
  const otherConfirmation = direction === "outgoing" ? "finderConfirmedAt" : "claimantConfirmedAt";
  const ownHasConfirmed = Boolean(claim.handover?.[ownConfirmation]);
  const otherHasConfirmed = Boolean(claim.handover?.[otherConfirmation]);
  const handoverStarted = ownHasConfirmed || otherHasConfirmed;

  return (
    <article className="claim-card">
      <div className="claim-card-heading">
        <div className="claim-id"><span className="claim-icon"><ShieldCheck size={18} /></span><span><strong>Ownership claim</strong><small>Submitted {formatDate(claim.createdAt)}</small></span></div>
        <StatusBadge status={claim.status} />
      </div>
      {claim.evidence && (
        <div className="evidence-panel">
          <span className="evidence-label"><LockKeyholeIcon /> Private ownership evidence</span>
          <p>{claim.evidence.ownershipEvidence}</p>
          {claim.evidence.identifyingDetails && <div className="evidence-details">
            {claim.evidence.identifyingDetails.distinctiveFeatures && <span><strong>Distinctive features</strong>{claim.evidence.identifyingDetails.distinctiveFeatures}</span>}
            {claim.evidence.identifyingDetails.contents && <span><strong>Contents</strong>{claim.evidence.identifyingDetails.contents}</span>}
            {claim.evidence.identifyingDetails.identifyingMark && <span><strong>Identifying mark</strong>{claim.evidence.identifyingDetails.identifyingMark}</span>}
          </div>}
        </div>
      )}
      {claim.decision?.reason && <div className="decision-note"><strong>Decision note</strong><p>{claim.decision.reason}</p></div>}
      {claim.status === "approved" && (
        <div className="handover-progress">
          <span className="handover-heading"><Clock3 size={16} /> Handover confirmation</span>
          <span className={claim.handover?.claimantConfirmedAt ? "confirmation-done" : ""}><CheckCircle2 size={15} /> Claimant {claim.handover?.claimantConfirmedAt ? "confirmed" : "not confirmed"}</span>
          <span className={claim.handover?.finderConfirmedAt ? "confirmation-done" : ""}><CheckCircle2 size={15} /> Finder {claim.handover?.finderConfirmedAt ? "confirmed" : "not confirmed"}</span>
          {!handoverStarted && <small>Both people must confirm before the reports are resolved.</small>}
          {handoverStarted && <small>Both people need to agree if cancelling after confirmation has started.</small>}
        </div>
      )}
      <div className="claim-card-footer">
        <span className="claim-report-ref">Found report <code>{String(claim.foundItemId).slice(-8)}</code></span>
        <div className="claim-actions">
          {direction === "incoming" && claim.status === "pending" && <>
            <button type="button" className="button button-secondary button-small" disabled={busy} onClick={() => onConfirm("reject")}><XCircle size={15} /> Reject</button>
            <button type="button" className="button button-primary button-small" disabled={busy} onClick={() => onAction("approve", {})}><Check size={15} /> {busy ? "Saving..." : "Approve"}</button>
          </>}
          {direction === "outgoing" && claim.status === "pending" && <button type="button" className="button button-secondary button-small" disabled={busy} onClick={() => onConfirm("withdraw")}>Withdraw</button>}
          {claim.status === "approved" && !ownHasConfirmed && <button type="button" className="button button-primary button-small" disabled={busy} onClick={() => onAction("handover-confirmation", { confirm: true })}><Check size={15} /> Confirm handover</button>}
          {claim.status === "approved" && <button type="button" className="button button-quiet button-small text-danger" disabled={busy} onClick={() => onConfirm("cancellation")}>Cancel claim</button>}
          {claim.status === "completed" && <span className="completed-label"><CheckCircle2 size={15} /> Returned</span>}
        </div>
      </div>
    </article>
  );
}

function LockKeyholeIcon() {
  return <span className="private-dot" aria-hidden="true" />;
}
