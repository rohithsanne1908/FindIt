import { Check, Edit3, Search, Trash2 } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import {
  ConfirmDialog,
  EmptyState,
  ErrorMessage,
  FormField,
  ItemCard,
  LoadingState,
  Modal,
  PageHeading,
  Pagination,
} from "../components/common";
import { api, getErrorMessage } from "../services/api";
import { ITEM_CATEGORIES, isFutureDate, toDateInput } from "../utils/format";

const initialFilters = { type: "", status: "" };

export default function MyReportsPage() {
  const [filters, setFilters] = useState(initialFilters);
  const [page, setPage] = useState(1);
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [editingItem, setEditingItem] = useState(null);
  const [confirming, setConfirming] = useState(null);
  const [busy, setBusy] = useState(false);

  const requestReports = useCallback(() => {
    const params = { page, limit: 12 };
    Object.entries(filters).forEach(([key, value]) => {
      if (value) params[key] = value;
    });
    return api.get("/items/my", { params });
  }, [filters, page]);

  useEffect(() => {
    let active = true;
    requestReports()
      .then(({ data: response }) => { if (active) setData(response); })
      .catch((requestError) => { if (active) setError(getErrorMessage(requestError, "We couldn’t load your reports.")); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [requestReports]);

  async function performAction(action) {
    setBusy(true);
    setError("");
    try {
      if (action.type === "delete") {
        await api.delete(`/items/${action.item._id}`);
      } else if (action.type === "resolve") {
        await api.patch(`/items/${action.item._id}`, { status: "resolved" });
      }
      setConfirming(null);
      const { data: response } = await requestReports();
      setData(response);
      setLoading(false);
    } catch (requestError) {
      setError(getErrorMessage(requestError, "We couldn’t update this report."));
    } finally {
      setBusy(false);
    }
  }

  async function saveEdit(item, values) {
    setBusy(true);
    setError("");
    try {
      await api.patch(`/items/${item._id}`, values);
      setEditingItem(null);
      const { data: response } = await requestReports();
      setData(response);
      setLoading(false);
    } catch (requestError) {
      setError(getErrorMessage(requestError, "We couldn’t save your changes."));
    } finally {
      setBusy(false);
    }
  }

  function updateFilters(nextFilters) {
    setLoading(true);
    setError("");
    setPage(1);
    setFilters(nextFilters);
  }

  function changePage(nextPage) {
    setLoading(true);
    setError("");
    setPage(nextPage);
  }

  return (
    <section className="page-wrap">
      <div className="container">
        <PageHeading
          eyebrow="Your activity"
          title="My reports"
          description="Edit your reports, mark returned items as resolved, or explore possible matches."
          actions={<Link to="/items/new" className="button button-primary"><Search size={16} /> New report</Link>}
        />
        <ErrorMessage>{error}</ErrorMessage>
        <div className="report-filter-row">
          <label className="form-field"><span>Type</span><select value={filters.type} onChange={(event) => updateFilters({ ...filters, type: event.target.value })}><option value="">All types</option><option value="lost">Lost</option><option value="found">Found</option></select></label>
          <label className="form-field"><span>Status</span><select value={filters.status} onChange={(event) => updateFilters({ ...filters, status: event.target.value })}><option value="">All statuses</option><option value="open">Open</option><option value="resolved">Resolved</option></select></label>
          {data && <span className="filter-result-count">{data.pagination.total} report{data.pagination.total === 1 ? "" : "s"}</span>}
        </div>
        {loading ? <LoadingState label="Loading your reports..." /> : data?.items?.length ? (
          <>
            <div className="item-grid">
              {data.items.map((item) => (
                <ItemCard
                  item={item}
                  key={item._id}
                  footer={
                    <div className="card-action-row">
                      <button className="button button-quiet button-small" type="button" onClick={() => setEditingItem(item)}><Edit3 size={15} /> Edit</button>
                      {item.status === "open" && (
                        <>
                          <Link className="button button-quiet button-small" to={`/items/${item._id}/matches`}><Search size={15} /> Matches</Link>
                          <button className="button button-quiet button-small" type="button" onClick={() => setConfirming({ type: "resolve", item })}><Check size={15} /> Resolve</button>
                        </>
                      )}
                      <button className="button button-quiet button-small text-danger" type="button" onClick={() => setConfirming({ type: "delete", item })}><Trash2 size={15} /> Delete</button>
                    </div>
                  }
                />
              ))}
            </div>
            <Pagination pagination={data.pagination} onPageChange={changePage} />
          </>
        ) : (
          <EmptyState title="No reports here yet" description="Your reports will appear here once you share a lost or found item." action={{ label: "Create a report", to: "/items/new" }} />
        )}
      </div>

      {editingItem && <EditItemModal item={editingItem} onClose={() => setEditingItem(null)} onSave={saveEdit} busy={busy} />}
      {confirming && (
        <ConfirmDialog
          title={confirming.type === "delete" ? "Delete this report?" : "Mark this report resolved?"}
          message={confirming.type === "delete"
            ? "This report can’t be restored. Reports with claim history can’t be deleted."
            : "Only mark this resolved after the item is no longer available for matching. Active claims may prevent resolution."}
          confirmLabel={confirming.type === "delete" ? "Delete report" : "Mark resolved"}
          danger={confirming.type === "delete"}
          busy={busy}
          onCancel={() => setConfirming(null)}
          onConfirm={() => performAction(confirming)}
        />
      )}
    </section>
  );
}

function EditItemModal({ item, onClose, onSave, busy }) {
  const [form, setForm] = useState({
    title: item.title,
    description: item.description,
    type: item.type,
    category: item.category,
    location: item.location,
    incidentDate: toDateInput(item.incidentDate),
  });
  const [formError, setFormError] = useState("");

  function submit(event) {
    event.preventDefault();
    setFormError("");
    if (isFutureDate(form.incidentDate)) {
      setFormError("Incident date cannot be in the future.");
      return;
    }
    const values = Object.fromEntries(Object.entries(form).map(([key, value]) => [key, typeof value === "string" ? value.trim() : value]));
    if (!values.title || !values.description || !values.location) {
      setFormError("Title, description and location are required.");
      return;
    }
    onSave(item, values);
  }

  return (
    <Modal title="Edit report" onClose={onClose} size="large">
      <form className="modal-body stack-form" onSubmit={submit}>
        <ErrorMessage>{formError}</ErrorMessage>
        <div className="form-grid">
          <FormField label="Title" id="edit-title"><input id="edit-title" required maxLength={120} value={form.title} onChange={(event) => setForm({ ...form, title: event.target.value })} /></FormField>
          <FormField label="Type" id="edit-type"><select id="edit-type" value={form.type} onChange={(event) => setForm({ ...form, type: event.target.value })}><option value="lost">Lost</option><option value="found">Found</option></select></FormField>
          <FormField label="Category" id="edit-category"><select id="edit-category" value={form.category} onChange={(event) => setForm({ ...form, category: event.target.value })}>{ITEM_CATEGORIES.map((category) => <option key={category}>{category}</option>)}</select></FormField>
          <FormField label="Location" id="edit-location"><input id="edit-location" required maxLength={200} value={form.location} onChange={(event) => setForm({ ...form, location: event.target.value })} /></FormField>
          <FormField label="Description" id="edit-description"><textarea id="edit-description" required maxLength={2000} rows={4} value={form.description} onChange={(event) => setForm({ ...form, description: event.target.value })} /></FormField>
          <FormField label="Incident date" id="edit-date"><input id="edit-date" type="date" required max={new Date().toISOString().slice(0, 10)} value={form.incidentDate} onChange={(event) => setForm({ ...form, incidentDate: event.target.value })} /></FormField>
        </div>
        <div className="form-actions"><button type="button" className="button button-secondary" onClick={onClose} disabled={busy}>Cancel</button><button type="submit" className="button button-primary" disabled={busy}>{busy ? "Saving..." : "Save changes"}</button></div>
      </form>
    </Modal>
  );
}
