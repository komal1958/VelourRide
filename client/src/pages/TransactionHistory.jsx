import { useState, useEffect, useRef, useCallback } from "react";
import { useNavigate } from "react-router-dom";
import api from "../services/api";

// ─── Config ───────────────────────────────────────────────────────────────────
const CATEGORY_META = {
  ride_payment: { label: "Ride Payment",  icon: "🚗", color: "#EF4444", bg: "#EF444420" },
  ride_earning: { label: "Ride Earning",  icon: "💰", color: "#10B981", bg: "#10B98120" },
  top_up:       { label: "Top-Up",        icon: "➕", color: "#3B82F6", bg: "#3B82F620" },
  refund:       { label: "Refund",        icon: "↩️", color: "#8B5CF6", bg: "#8B5CF620" },
  bonus:        { label: "Bonus",         icon: "🎁", color: "#F59E0B", bg: "#F59E0B20" },
};

const TYPE_TABS = [
  { value: "",       label: "All"     },
  { value: "credit", label: "Credits" },
  { value: "debit",  label: "Debits"  },
];

const CATEGORY_FILTERS = [
  { value: "",             label: "All categories" },
  { value: "ride_payment", label: "Ride Payments"  },
  { value: "ride_earning", label: "Ride Earnings"  },
  { value: "top_up",       label: "Top-Ups"        },
  { value: "refund",       label: "Refunds"        },
  { value: "bonus",        label: "Bonuses"        },
];

// ─── Helpers ──────────────────────────────────────────────────────────────────
const fmt = (n) =>
  new Intl.NumberFormat("en-IN", {
    style: "currency", currency: "INR", maximumFractionDigits: 0,
  }).format(n);

const fmtDate = (d) => {
  const date = new Date(d);
  const now  = new Date();
  const diff = now - date;
  const mins = Math.floor(diff / 60000);
  const hrs  = Math.floor(diff / 3600000);
  const days = Math.floor(diff / 86400000);

  if (mins < 1)  return "Just now";
  if (mins < 60) return `${mins}m ago`;
  if (hrs  < 24) return `${hrs}h ago`;
  if (days === 1) return "Yesterday";
  if (days < 7)  return `${days}d ago`;

  return date.toLocaleDateString("en-IN", {
    day: "2-digit", month: "short", year: days > 365 ? "numeric" : undefined,
  });
};

const fmtFullDate = (d) =>
  new Date(d).toLocaleString("en-IN", {
    day: "2-digit", month: "short", year: "numeric",
    hour: "2-digit", minute: "2-digit",
  });

// Group transactions by date label
const groupByDate = (txns) => {
  const groups = {};
  txns.forEach((t) => {
    const date = new Date(t.createdAt);
    const now  = new Date();
    const diff = Math.floor((now - date) / 86400000);
    let label;
    if (diff === 0)      label = "Today";
    else if (diff === 1) label = "Yesterday";
    else if (diff < 7)   label = date.toLocaleDateString("en-IN", { weekday: "long" });
    else                 label = date.toLocaleDateString("en-IN", { day: "2-digit", month: "long", year: "numeric" });
    if (!groups[label]) groups[label] = [];
    groups[label].push(t);
  });
  return groups;
};

// ─── Transaction row ──────────────────────────────────────────────────────────
function TxnRow({ txn, onClick }) {
  const meta    = CATEGORY_META[txn.category] || CATEGORY_META.top_up;
  const isDebit = txn.type === "debit";

  return (
    <button
      onClick={() => onClick(txn)}
      className="w-full flex items-center gap-3 px-4 py-3.5
        hover:bg-[#161616] active:bg-[#1c1c1c] transition-colors text-left"
    >
      {/* Icon */}
      <div className="w-11 h-11 rounded-full shrink-0 flex items-center justify-center text-xl"
        style={{ background: meta.bg }}>
        {meta.icon}
      </div>

      {/* Middle */}
      <div className="flex-1 min-w-0">
        <p className="text-sm font-medium text-white truncate">{txn.description}</p>
        <div className="flex items-center gap-2 mt-0.5">
          <span className="text-[10px] font-medium px-1.5 py-0.5 rounded"
            style={{ background: meta.bg, color: meta.color }}>
            {meta.label}
          </span>
          <span className="text-[10px] text-gray-600">{fmtDate(txn.createdAt)}</span>
          {txn.status !== "success" && (
            <span className={`text-[10px] px-1 py-0.5 rounded ${
              txn.status === "failed" ? "bg-red-900/30 text-red-400" : "bg-yellow-900/30 text-yellow-400"
            }`}>{txn.status}</span>
          )}
        </div>
      </div>

      {/* Amount */}
      <div className="text-right shrink-0">
        <p className={`text-sm font-bold ${isDebit ? "text-red-400" : "text-green-400"}`}>
          {isDebit ? "−" : "+"}{fmt(txn.amount)}
        </p>
        <p className="text-[10px] text-gray-600 mt-0.5">bal {fmt(txn.balanceAfter)}</p>
      </div>
    </button>
  );
}

// ─── Detail drawer ────────────────────────────────────────────────────────────
function TxnDetail({ txn, onClose }) {
  if (!txn) return null;
  const meta    = CATEGORY_META[txn.category] || CATEGORY_META.top_up;
  const isDebit = txn.type === "debit";

  return (
    <div className="fixed inset-0 z-50 flex items-end" onClick={onClose}>
      <div className="absolute inset-0 bg-black/70 backdrop-blur-sm" />
      <div
        className="relative w-full bg-[#111] border-t border-[#2a2a2a] rounded-t-3xl p-6 space-y-5"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Handle */}
        <div className="w-10 h-1 rounded-full bg-[#333] mx-auto -mt-2" />

        {/* Icon + amount */}
        <div className="flex flex-col items-center gap-2 py-2">
          <div className="w-16 h-16 rounded-full flex items-center justify-center text-3xl"
            style={{ background: meta.bg }}>
            {meta.icon}
          </div>
          <p className={`text-3xl font-bold ${isDebit ? "text-red-400" : "text-green-400"}`}>
            {isDebit ? "−" : "+"}{fmt(txn.amount)}
          </p>
          <span className="text-xs px-2 py-1 rounded-full font-medium"
            style={{ background: meta.bg, color: meta.color }}>
            {meta.label}
          </span>
        </div>

        {/* Fields */}
        <div className="space-y-1 bg-[#1a1a1a] rounded-2xl overflow-hidden">
          {[
            ["Description", txn.description],
            ["Type",        txn.type === "credit" ? "💚 Credit" : "🔴 Debit"],
            ["Date & Time", fmtFullDate(txn.createdAt)],
            ["Balance After", fmt(txn.balanceAfter)],
            ["Status",      txn.status],
            txn.ride && ["Ride",  txn.ride.pickup?.address?.split(",")[0] + " → " + txn.ride.destination?.address?.split(",")[0]],
          ].filter(Boolean).map(([label, value]) => (
            <div key={label} className="flex justify-between items-center px-4 py-3 border-b border-[#222] last:border-0">
              <span className="text-xs text-gray-500">{label}</span>
              <span className="text-xs text-white font-medium text-right max-w-[60%]">{value}</span>
            </div>
          ))}
        </div>

        <button onClick={onClose}
          className="w-full py-3.5 rounded-xl bg-[#1a1a1a] border border-[#2a2a2a]
            text-gray-400 text-sm hover:text-white transition-colors">
          Close
        </button>
      </div>
    </div>
  );
}

// ─── Main component ───────────────────────────────────────────────────────────
export default function TransactionHistory() {
  const navigate = useNavigate();

  const [transactions, setTransactions] = useState([]);
  const [pagination,   setPagination]   = useState(null);
  const [summary,      setSummary]      = useState(null);
  const [loading,      setLoading]      = useState(true);
  const [loadingMore,  setLoadingMore]  = useState(false);
  const [error,        setError]        = useState("");
  const [selectedTxn,  setSelectedTxn] = useState(null);

  // Filters
  const [typeFilter,     setTypeFilter]     = useState("");
  const [categoryFilter, setCategoryFilter] = useState("");
  const [fromDate,       setFromDate]       = useState("");
  const [toDate,         setToDate]         = useState("");
  const [showFilters,    setShowFilters]    = useState(false);

  const currentPage  = useRef(1);
  const observerRef  = useRef(null);
  const sentinelRef  = useRef(null); // bottom sentinel for infinite scroll

  // ── Fetch page ─────────────────────────────────────────────────────────────
  const fetchPage = useCallback(async (page, replace = false) => {
    if (page === 1) setLoading(true); else setLoadingMore(true);
    setError("");
    try {
      const params = new URLSearchParams({
        page, limit: 15,
        ...(typeFilter     && { type:     typeFilter     }),
        ...(categoryFilter && { category: categoryFilter }),
        ...(fromDate       && { from:     fromDate       }),
        ...(toDate         && { to:       toDate         }),
      });
      const { data } = await api.get(`/wallet/transactions?${params}`);
      setTransactions(prev => replace ? data.transactions : [...prev, ...data.transactions]);
      setPagination(data.pagination);
      currentPage.current = page;
    } catch (e) {
      setError("Failed to load transactions");
    } finally {
      setLoading(false);
      setLoadingMore(false);
    }
  }, [typeFilter, categoryFilter, fromDate, toDate]);

  // ── Fetch summary once ──────────────────────────────────────────────────────
  useEffect(() => {
    api.get("/wallet/summary")
      .then(({ data }) => setSummary(data))
      .catch(() => {});
  }, []);

  // ── Reset + fetch on filter change ─────────────────────────────────────────
  useEffect(() => {
    currentPage.current = 1;
    setTransactions([]);
    fetchPage(1, true);
  }, [fetchPage]);

  // ── Infinite scroll via IntersectionObserver ────────────────────────────────
  useEffect(() => {
    if (observerRef.current) observerRef.current.disconnect();
    observerRef.current = new IntersectionObserver(
      (entries) => {
        if (entries[0].isIntersecting && pagination?.hasNext && !loadingMore) {
          fetchPage(currentPage.current + 1, false);
        }
      },
      { threshold: 0.1 }
    );
    if (sentinelRef.current) observerRef.current.observe(sentinelRef.current);
    return () => observerRef.current?.disconnect();
  }, [pagination, loadingMore, fetchPage]);

  const grouped = groupByDate(transactions);
  const hasActiveFilter = typeFilter || categoryFilter || fromDate || toDate;

  const clearFilters = () => {
    setTypeFilter(""); setCategoryFilter(""); setFromDate(""); setToDate("");
  };

  return (
    <div className="min-h-screen bg-black text-white flex flex-col">

      {/* Header */}
      <div className="border-b border-[#1a1a1a] px-4 py-4 flex items-center gap-3 shrink-0">
        <button onClick={() => navigate(-1)}
          className="w-8 h-8 flex items-center justify-center text-gray-400
            hover:text-white rounded-lg hover:bg-[#1a1a1a] transition-all">
          ←
        </button>
        <div className="flex-1">
          <h1 className="text-base font-semibold tracking-wide">Transaction History</h1>
          {pagination && (
            <p className="text-xs text-gray-600">{pagination.total} transactions</p>
          )}
        </div>
        <button
          onClick={() => setShowFilters(o => !o)}
          className={`flex items-center gap-1.5 text-xs px-3 py-1.5 rounded-lg border transition-all ${
            hasActiveFilter
              ? "border-white/40 bg-white/10 text-white"
              : "border-[#2a2a2a] text-gray-500 hover:text-white"
          }`}
        >
          <span>⚙</span>
          <span>Filter</span>
          {hasActiveFilter && (
            <span className="w-4 h-4 rounded-full bg-white text-black text-[10px] font-bold flex items-center justify-center">
              {[typeFilter, categoryFilter, fromDate, toDate].filter(Boolean).length}
            </span>
          )}
        </button>
      </div>

      {/* Filter panel */}
      {showFilters && (
        <div className="bg-[#0d0d0d] border-b border-[#1e1e1e] px-4 py-4 space-y-3 shrink-0">
          {/* Type tabs */}
          <div>
            <p className="text-[10px] text-gray-600 mb-1.5 tracking-wider">TYPE</p>
            <div className="flex gap-2">
              {TYPE_TABS.map(({ value, label }) => (
                <button key={value} onClick={() => setTypeFilter(value)}
                  className={`text-xs px-3 py-1.5 rounded-full border transition-all ${
                    typeFilter === value
                      ? "bg-white text-black border-white font-semibold"
                      : "border-[#2a2a2a] text-gray-400 hover:border-[#555]"
                  }`}>{label}</button>
              ))}
            </div>
          </div>

          {/* Category */}
          <div>
            <p className="text-[10px] text-gray-600 mb-1.5 tracking-wider">CATEGORY</p>
            <div className="flex flex-wrap gap-2">
              {CATEGORY_FILTERS.map(({ value, label }) => (
                <button key={value} onClick={() => setCategoryFilter(value)}
                  className={`text-xs px-3 py-1.5 rounded-full border transition-all ${
                    categoryFilter === value
                      ? "bg-white text-black border-white font-semibold"
                      : "border-[#2a2a2a] text-gray-400 hover:border-[#555]"
                  }`}>{label}</button>
              ))}
            </div>
          </div>

          {/* Date range */}
          <div className="grid grid-cols-2 gap-2">
            <div>
              <p className="text-[10px] text-gray-600 mb-1 tracking-wider">FROM</p>
              <input type="date" value={fromDate} onChange={e => setFromDate(e.target.value)}
                className="w-full bg-[#1a1a1a] border border-[#2a2a2a] rounded-lg px-3 py-2
                  text-xs text-white outline-none focus:border-[#555] [color-scheme:dark]" />
            </div>
            <div>
              <p className="text-[10px] text-gray-600 mb-1 tracking-wider">TO</p>
              <input type="date" value={toDate} onChange={e => setToDate(e.target.value)}
                className="w-full bg-[#1a1a1a] border border-[#2a2a2a] rounded-lg px-3 py-2
                  text-xs text-white outline-none focus:border-[#555] [color-scheme:dark]" />
            </div>
          </div>

          {hasActiveFilter && (
            <button onClick={clearFilters}
              className="w-full text-xs text-red-400 hover:text-red-300 py-1.5 transition-colors">
              ✕ Clear all filters
            </button>
          )}
        </div>
      )}

      {/* Summary bar */}
      {summary && (
        <div className="flex border-b border-[#1a1a1a] shrink-0">
          <div className="flex-1 px-4 py-3 border-r border-[#1a1a1a]">
            <p className="text-[10px] text-green-400/70 tracking-wider mb-0.5">TOTAL CREDITED</p>
            <p className="text-sm font-bold text-green-400">{fmt(summary.summary?.credit?.total || 0)}</p>
            <p className="text-[10px] text-gray-600">{summary.summary?.credit?.count || 0} txns</p>
          </div>
          <div className="flex-1 px-4 py-3">
            <p className="text-[10px] text-red-400/70 tracking-wider mb-0.5">TOTAL DEBITED</p>
            <p className="text-sm font-bold text-red-400">{fmt(summary.summary?.debit?.total || 0)}</p>
            <p className="text-[10px] text-gray-600">{summary.summary?.debit?.count || 0} txns</p>
          </div>
        </div>
      )}

      {/* Transaction list */}
      <div className="flex-1 overflow-y-auto">
        {loading && (
          <div className="flex flex-col items-center justify-center py-20 gap-3">
            <div className="w-7 h-7 border-2 border-white border-t-transparent rounded-full animate-spin" />
            <p className="text-gray-600 text-sm">Loading transactions...</p>
          </div>
        )}

        {error && !loading && (
          <div className="px-4 py-8 text-center">
            <p className="text-red-400 text-sm">{error}</p>
            <button onClick={() => fetchPage(1, true)}
              className="mt-3 text-xs text-gray-500 underline hover:text-white">Retry</button>
          </div>
        )}

        {!loading && !error && transactions.length === 0 && (
          <div className="flex flex-col items-center justify-center py-20 gap-3">
            <span className="text-5xl">💳</span>
            <p className="text-gray-400 text-sm font-medium">No transactions found</p>
            <p className="text-gray-700 text-xs">
              {hasActiveFilter ? "Try clearing filters" : "Your transaction history will appear here"}
            </p>
            {hasActiveFilter && (
              <button onClick={clearFilters}
                className="mt-2 text-xs text-white border border-[#333] px-4 py-2 rounded-full
                  hover:border-[#555] transition-colors">
                Clear filters
              </button>
            )}
          </div>
        )}

        {!loading && Object.entries(grouped).map(([dateLabel, txns]) => (
          <div key={dateLabel}>
            {/* Date divider */}
            <div className="flex items-center gap-3 px-4 py-2 sticky top-0 bg-black/90 backdrop-blur-sm z-10">
              <span className="text-[10px] text-gray-500 font-medium tracking-wider uppercase whitespace-nowrap">
                {dateLabel}
              </span>
              <div className="flex-1 h-px bg-[#1e1e1e]" />
              <span className="text-[10px] text-gray-600 whitespace-nowrap">
                {fmt(txns.reduce((s, t) => t.type === "credit" ? s + t.amount : s - t.amount, 0))}
              </span>
            </div>

            {/* Rows */}
            <div className="divide-y divide-[#141414]">
              {txns.map((txn) => (
                <TxnRow key={txn._id} txn={txn} onClick={setSelectedTxn} />
              ))}
            </div>
          </div>
        ))}

        {/* Infinite scroll sentinel */}
        <div ref={sentinelRef} className="h-4" />

        {/* Loading more spinner */}
        {loadingMore && (
          <div className="flex justify-center py-4">
            <div className="w-5 h-5 border-2 border-white/30 border-t-white rounded-full animate-spin" />
          </div>
        )}

        {/* End of list */}
        {!loading && !loadingMore && pagination && !pagination.hasNext && transactions.length > 0 && (
          <p className="text-center text-[11px] text-gray-700 py-6">
            All {pagination.total} transactions loaded
          </p>
        )}
      </div>

      {/* Detail drawer */}
      <TxnDetail txn={selectedTxn} onClose={() => setSelectedTxn(null)} />
    </div>
  );
}