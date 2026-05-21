import { useState, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import api from "../services/api";
import { useAuth } from "../context/AuthContext";

const TABS = [
  { id: "overview", label: "Overview", icon: "📊" },
  { id: "users", label: "User Desk", icon: "👥" },
  { id: "verifications", label: "Driver KYC", icon: "🛡️" },
  { id: "rides", label: "Ride Monitor", icon: "🚗" },
];

export default function AdminDashboard() {
  const navigate = useNavigate();
  const { user, logout } = useAuth();

  const [activeTab, setActiveTab] = useState("overview");
  const [stats, setStats] = useState(null);
  const [users, setUsers] = useState([]);
  const [rides, setRides] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  // Modals / Actions state
  const [selectedUser, setSelectedUser] = useState(null);
  const [adjustAmount, setAdjustAmount] = useState("");
  const [adjustDesc, setAdjustDesc] = useState("");
  const [adjustType, setAdjustType] = useState("credit");
  const [adjusting, setAdjusting] = useState(false);

  const [roleUser, setRoleUser] = useState(null);
  const [newRole, setNewRole] = useState("");
  const [updatingRole, setUpdatingRole] = useState(false);

  const [rejectingDriver, setRejectingDriver] = useState(null);
  const [rejectReason, setRejectReason] = useState("");
  const [rejecting, setRejecting] = useState(false);

  // Search & Filter state
  const [userSearch, setUserSearch] = useState("");
  const [userRoleFilter, setUserRoleFilter] = useState("all");
  const [rideSearch, setRideSearch] = useState("");
  const [rideStatusFilter, setRideStatusFilter] = useState("all");

  const fetchData = async () => {
    setLoading(true);
    setError("");
    try {
      const [statsRes, usersRes, ridesRes] = await Promise.all([
        api.get("/admin/stats"),
        api.get("/admin/users"),
        api.get("/admin/rides"),
      ]);

      setStats(statsRes.data.stats);
      setUsers(usersRes.data.users);
      setRides(ridesRes.data.rides);
    } catch (err) {
      setError(err.response?.data?.message || "Failed to load dashboard data");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchData();
  }, []);

  const showSuccessMsg = (msg) => {
    setSuccess(msg);
    setTimeout(() => setSuccess(""), 4000);
  };

  // Adjust Wallet Balance
  const handleAdjustWallet = async () => {
    if (!adjustAmount || parseFloat(adjustAmount) <= 0) {
      setError("Please enter a valid amount");
      return;
    }
    if (!adjustDesc.trim()) {
      setError("Please enter a description");
      return;
    }

    setAdjusting(true);
    setError("");
    try {
      const { data } = await api.post(`/admin/users/${selectedUser.id}/wallet/adjust`, {
        amount: parseFloat(adjustAmount),
        description: adjustDesc,
        type: adjustType,
      });

      // Update user wallet balance locally
      setUsers(prev => prev.map(u => 
        u.id === selectedUser.id ? { ...u, walletBalance: data.balance } : u
      ));

      setSelectedUser(null);
      setAdjustAmount("");
      setAdjustDesc("");
      showSuccessMsg(`✓ Successfully ${adjustType}ed ₹${adjustAmount} to ${selectedUser.name}'s wallet!`);
      fetchData(); // Refresh stats
    } catch (err) {
      setError(err.response?.data?.message || "Failed to adjust balance");
    } finally {
      setAdjusting(false);
    }
  };

  // Update User Role
  const handleUpdateRole = async () => {
    if (!newRole) return;
    setUpdatingRole(true);
    setError("");
    try {
      await api.put(`/admin/users/${roleUser.id}/role`, { role: newRole });
      setUsers(prev => prev.map(u => 
        u.id === roleUser.id ? { ...u, role: newRole } : u
      ));
      setRoleUser(null);
      showSuccessMsg(`✓ Successfully updated ${roleUser.name}'s role to ${newRole}!`);
      fetchData(); // Refresh stats
    } catch (err) {
      setError(err.response?.data?.message || "Failed to update role");
    } finally {
      setUpdatingRole(false);
    }
  };

  // Approve Driver KYC
  const handleApproveDriver = async (driverId, name) => {
    if (!window.confirm(`Approve verification documents for ${name}?`)) return;
    setError("");
    try {
      await api.put(`/admin/verification/${driverId}/approve`);
      setUsers(prev => prev.map(u => 
        u.id === driverId ? { ...u, verification: { ...u.verification, status: "approved" } } : u
      ));
      showSuccessMsg(`✓ Driver ${name} verified successfully!`);
      fetchData();
    } catch (err) {
      setError(err.response?.data?.message || "Approve failed");
    }
  };

  // Reject Driver KYC
  const handleRejectDriver = async () => {
    if (!rejectReason.trim()) {
      setError("Please provide a rejection reason");
      return;
    }
    setRejecting(true);
    setError("");
    try {
      await api.put(`/admin/verification/${rejectingDriver.id}/reject`, { reason: rejectReason });
      setUsers(prev => prev.map(u => 
        u.id === rejectingDriver.id ? { ...u, verification: { ...u.verification, status: "rejected", rejectionReason: rejectReason } } : u
      ));
      setRejectingDriver(null);
      setRejectReason("");
      showSuccessMsg(`✓ Rejection recorded for driver ${rejectingDriver.name}`);
      fetchData();
    } catch (err) {
      setError(err.response?.data?.message || "Rejection failed");
    } finally {
      setRejecting(false);
    }
  };

  // Filters
  const filteredUsers = users.filter(u => {
    const matchesSearch = u.name.toLowerCase().includes(userSearch.toLowerCase()) || 
                          u.email.toLowerCase().includes(userSearch.toLowerCase());
    const matchesRole = userRoleFilter === "all" ? true : u.role === userRoleFilter;
    return matchesSearch && matchesRole;
  });

  const filteredRides = rides.filter(r => {
    const riderName = r.rider?.name || "Deleted Rider";
    const driverName = r.driver?.name || "No Driver Assigned";
    const matchesSearch = riderName.toLowerCase().includes(rideSearch.toLowerCase()) || 
                          driverName.toLowerCase().includes(rideSearch.toLowerCase()) ||
                          r.pickup?.address.toLowerCase().includes(rideSearch.toLowerCase()) ||
                          r.destination?.address.toLowerCase().includes(rideSearch.toLowerCase());
    const matchesStatus = rideStatusFilter === "all" ? true : r.status === rideStatusFilter;
    return matchesSearch && matchesStatus;
  });

  const pendingKYCDrivers = users.filter(u => u.role === "driver" && u.verification?.status === "pending");

  if (loading && !stats) return (
    <div className="min-h-screen bg-black flex items-center justify-center">
      <div className="text-center space-y-4">
        <div className="w-12 h-12 border-2 border-luxe-gold border-t-transparent rounded-full animate-spin mx-auto shadow-luxe-gold" />
        <p className="text-luxe-silver/60 text-sm font-serif tracking-widest">CONNECTING TO BOSS HQ...</p>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-luxe-black text-luxe-silver relative font-sans overflow-x-hidden">
      {/* Glow background ambiance */}
      <div className="absolute top-0 left-1/4 w-[500px] h-[500px] bg-luxe-gold/5 blur-[120px] rounded-full pointer-events-none" />
      <div className="absolute bottom-0 right-1/4 w-[600px] h-[600px] bg-red-900/5 blur-[140px] rounded-full pointer-events-none" />

      {/* Admin header */}
      <div className="relative z-10 border-b border-white/5 px-6 py-4 flex justify-between items-center bg-luxe-dark/80 backdrop-blur-md shadow-luxe">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 bg-gold-gradient rounded-xl flex items-center justify-center text-xl text-black shadow-luxe-gold">👑</div>
          <div>
            <h1 className="text-xl tracking-[0.25em] font-serif text-white">VELOUR BOSS HQ</h1>
            <p className="text-[10px] text-luxe-gold tracking-widest uppercase font-semibold">Master Operations Desk</p>
          </div>
        </div>
        <div className="flex items-center gap-4">
          <div className="text-right hidden sm:block">
            <p className="text-xs text-white font-medium">{user?.name}</p>
            <p className="text-[9px] text-luxe-gold tracking-wider">SUPER USER</p>
          </div>
          <div className="flex gap-2">
            <button onClick={() => navigate("/ride")} className="text-xs text-luxe-silver/80 border border-white/10 hover:border-luxe-gold/50 px-3 py-1.5 rounded-lg transition-colors bg-white/5">
              Rider HQ
            </button>
            <button onClick={() => navigate("/driver")} className="text-xs text-luxe-silver/80 border border-white/10 hover:border-luxe-gold/50 px-3 py-1.5 rounded-lg transition-colors bg-white/5">
              Driver HQ
            </button>
            <button onClick={logout} className="text-xs text-red-400 hover:text-white border border-red-500/20 px-3 py-1.5 rounded-lg hover:bg-red-500/10 transition-colors">
              Sign Out
            </button>
          </div>
        </div>
      </div>

      <div className="max-w-6xl mx-auto px-6 py-8 space-y-8 relative z-10">
        {/* Messages */}
        {error && (
          <div className="p-4 bg-red-950/40 border-2 border-red-500/20 rounded-2xl text-red-400 text-sm flex items-center justify-between">
            <span>⚠️ {error}</span>
            <button onClick={() => setError("")} className="text-xs hover:text-white">Close</button>
          </div>
        )}
        {success && (
          <div className="p-4 bg-green-950/40 border-2 border-green-500/20 rounded-2xl text-green-400 text-sm font-semibold flex items-center justify-between animate-pulse">
            <span>{success}</span>
            <button onClick={() => setSuccess("")} className="text-xs hover:text-white">Close</button>
          </div>
        )}

        {/* Tab switcher */}
        <div className="flex border border-white/10 bg-white/5 rounded-2xl p-1 gap-1 max-w-md mx-auto sm:mx-0">
          {TABS.map(tab => (
            <button
              key={tab.id}
              onClick={() => { setActiveTab(tab.id); setError(""); }}
              className={`flex-1 py-2.5 rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5 transition-all ${
                activeTab === tab.id
                  ? "bg-white text-black shadow-lg shadow-white/5"
                  : "text-luxe-silver/70 hover:text-white hover:bg-white/5"
              }`}
            >
              <span>{tab.icon}</span>
              <span className="hidden sm:inline">{tab.label}</span>
            </button>
          ))}
        </div>

        {/* ── 1. Overview Tab ── */}
        {activeTab === "overview" && stats && (
          <div className="space-y-8 animate-fade-in">
            {/* KPI grid */}
            <div className="grid grid-cols-2 md:grid-cols-5 gap-4">
              <div className="glass-card rounded-2xl p-5 border border-white/5 hover:border-luxe-gold/20 transition-all group relative overflow-hidden">
                <div className="absolute top-0 right-0 w-16 h-16 bg-luxe-gold/5 blur-[25px] rounded-full pointer-events-none"></div>
                <p className="text-[10px] text-luxe-silver/50 tracking-widest uppercase">Total Riders</p>
                <p className="text-3xl font-serif font-bold text-white mt-2 group-hover:text-luxe-gold transition-colors">{stats.totalRiders}</p>
              </div>
              <div className="glass-card rounded-2xl p-5 border border-white/5 hover:border-luxe-gold/20 transition-all group relative overflow-hidden">
                <div className="absolute top-0 right-0 w-16 h-16 bg-luxe-gold/5 blur-[25px] rounded-full pointer-events-none"></div>
                <p className="text-[10px] text-luxe-silver/50 tracking-widest uppercase">Total Drivers</p>
                <p className="text-3xl font-serif font-bold text-white mt-2 group-hover:text-luxe-gold transition-colors">{stats.totalDrivers}</p>
              </div>
              <div className="glass-card rounded-2xl p-5 border border-white/5 hover:border-luxe-gold/20 transition-all group relative overflow-hidden">
                <div className="absolute top-0 right-0 w-16 h-16 bg-luxe-gold/5 blur-[25px] rounded-full pointer-events-none"></div>
                <p className="text-[10px] text-luxe-silver/50 tracking-widest uppercase">Completed Rides</p>
                <p className="text-3xl font-serif font-bold text-white mt-2 group-hover:text-luxe-gold transition-colors">{stats.totalCompletedRides}</p>
              </div>
              <div className="glass-card rounded-2xl p-5 border border-white/5 hover:border-luxe-gold/20 transition-all group relative overflow-hidden">
                <div className="absolute top-0 right-0 w-16 h-16 bg-luxe-gold/5 blur-[25px] rounded-full pointer-events-none"></div>
                <p className="text-[10px] text-luxe-silver/50 tracking-widest uppercase">Pending KYC</p>
                <p className={`text-3xl font-serif font-bold mt-2 ${stats.pendingVerifications > 0 ? "text-amber-400 font-bold" : "text-white"}`}>
                  {stats.pendingVerifications}
                </p>
              </div>
              <div className="glass-card rounded-2xl p-5 border border-luxe-gold/20 shadow-luxe-gold col-span-2 md:col-span-1 relative overflow-hidden bg-luxe-gradient">
                <div className="absolute top-0 right-0 w-20 h-20 bg-luxe-gold/10 blur-[30px] rounded-full pointer-events-none"></div>
                <p className="text-[10px] text-luxe-gold tracking-widest uppercase font-semibold">Total Revenue</p>
                <p className="text-3xl font-serif font-bold text-transparent bg-clip-text bg-gold-gradient mt-2">
                  ₹{stats.totalEarnings.toLocaleString("en-IN")}
                </p>
              </div>
            </div>

            {/* Quick operations */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              {/* KYC quick approve */}
              <div className="bg-luxe-gradient border border-white/5 rounded-3xl p-6 space-y-4">
                <div className="flex justify-between items-center pb-2 border-b border-white/5">
                  <h3 className="text-sm font-semibold tracking-wide text-white">Pending KYC Applications</h3>
                  <span className="text-[10px] bg-luxe-gold/15 text-luxe-gold px-2 py-0.5 rounded font-mono font-bold">{pendingKYCDrivers.length} PENDING</span>
                </div>
                {pendingKYCDrivers.length === 0 ? (
                  <div className="py-8 text-center text-xs text-luxe-silver/40 italic">
                    All clear! No driver document reviews pending.
                  </div>
                ) : (
                  <div className="space-y-3 max-h-[220px] overflow-y-auto pr-1">
                    {pendingKYCDrivers.map(drv => (
                      <div key={drv.id} className="flex justify-between items-center bg-black/30 p-3.5 rounded-2xl border border-white/5 hover:border-luxe-gold/20 transition-all">
                        <div>
                          <p className="text-xs font-semibold text-white">{drv.name}</p>
                          <p className="text-[10px] text-luxe-silver/60 mt-0.5">Docs: {drv.verification?.documents?.map(d => `${d.type} (${d.number})`).join(", ")}</p>
                        </div>
                        <div className="flex gap-2 shrink-0">
                          <button onClick={() => handleApproveDriver(drv.id, drv.name)} className="text-[10px] bg-green-500 hover:bg-green-600 text-black font-bold px-3 py-1.5 rounded-lg transition-colors">
                            Approve
                          </button>
                          <button onClick={() => setRejectingDriver(drv)} className="text-[10px] bg-red-950 border border-red-800 text-red-400 hover:bg-red-800 hover:text-white px-3 py-1.5 rounded-lg transition-colors">
                            Reject
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* VIP users display */}
              <div className="bg-luxe-gradient border border-white/5 rounded-3xl p-6 space-y-4">
                <div className="flex justify-between items-center pb-2 border-b border-white/5">
                  <h3 className="text-sm font-semibold tracking-wide text-white">System Super Admins</h3>
                  <button onClick={() => { setActiveTab("users"); setUserRoleFilter("admin"); }} className="text-xs text-luxe-gold hover:underline">Manage Admins →</button>
                </div>
                <div className="space-y-3">
                  {users.filter(u => u.role === "admin").map(adm => (
                    <div key={adm.id} className="flex justify-between items-center bg-white/5 p-3 rounded-2xl border border-white/5">
                      <div>
                        <p className="text-xs font-semibold text-white">{adm.name}</p>
                        <p className="text-[10px] text-luxe-silver/50 mt-0.5">{adm.email}</p>
                      </div>
                      <span className="text-[9px] bg-white/10 text-white border border-white/10 px-2 py-0.5 rounded font-bold uppercase tracking-wider">
                        Master
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        )}

        {/* ── 2. Users Tab ── */}
        {activeTab === "users" && (
          <div className="space-y-6 animate-fade-in">
            {/* Search & Filters */}
            <div className="flex flex-col sm:flex-row gap-4 bg-white/5 border border-white/5 rounded-3xl p-4">
              <input
                type="text"
                value={userSearch}
                onChange={e => setUserSearch(e.target.value)}
                placeholder="Search by name or email..."
                className="flex-1 bg-black/40 border border-white/10 rounded-2xl px-4 py-2.5 text-sm text-white outline-none focus:border-luxe-gold transition-colors"
              />
              <select
                value={userRoleFilter}
                onChange={e => setUserRoleFilter(e.target.value)}
                className="bg-black/40 border border-white/10 rounded-2xl px-4 py-2.5 text-sm text-luxe-silver outline-none focus:border-luxe-gold cursor-pointer"
              >
                <option value="all">All Roles</option>
                <option value="rider">Riders</option>
                <option value="driver">Drivers</option>
                <option value="admin">Admins</option>
              </select>
              <button onClick={fetchData} className="bg-luxe-gold hover:bg-yellow-500 text-black font-semibold text-xs px-4 py-2.5 rounded-2xl transition-all shadow-luxe-gold shrink-0">
                Refresh Table
              </button>
            </div>

            {/* Users list table */}
            <div className="bg-[#111] border border-white/5 rounded-3xl overflow-hidden shadow-2xl">
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="bg-white/5 text-luxe-silver/60 uppercase tracking-widest text-[9px] border-b border-white/5">
                      <th className="px-6 py-4">Name / Role</th>
                      <th className="px-6 py-4">Email / Phone</th>
                      <th className="px-6 py-4">Wallet Balance</th>
                      <th className="px-6 py-4">KYC Status</th>
                      <th className="px-6 py-4 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/5">
                    {filteredUsers.length === 0 ? (
                      <tr>
                        <td colSpan="5" className="px-6 py-12 text-center text-luxe-silver/40 italic">
                          No users found matching filters
                        </td>
                      </tr>
                    ) : (
                      filteredUsers.map(u => (
                        <tr key={u.id} className="hover:bg-white/5 transition-colors">
                          <td className="px-6 py-4">
                            <p className="font-semibold text-white text-sm">{u.name}</p>
                            <span className={`inline-block text-[9px] font-bold px-2 py-0.5 rounded mt-1 border ${
                              u.role === 'admin' ? 'border-red-500/20 text-red-400 bg-red-500/5' : 
                              u.role === 'driver' ? 'border-luxe-gold/20 text-luxe-gold bg-luxe-gold/5' : 
                              'border-blue-500/20 text-blue-400 bg-blue-500/5'
                            }`}>
                              {u.role.toUpperCase()}
                            </span>
                          </td>
                          <td className="px-6 py-4">
                            <p className="text-white">{u.email}</p>
                            <p className="text-luxe-silver/50 mt-0.5">{u.phone || 'No phone registered'}</p>
                          </td>
                          <td className="px-6 py-4 font-mono font-bold text-sm text-transparent bg-clip-text bg-gold-gradient">
                            ₹{u.walletBalance.toLocaleString("en-IN")}
                          </td>
                          <td className="px-6 py-4">
                            {u.role === "driver" ? (
                              <span className={`inline-flex items-center gap-1 text-[10px] font-medium px-2 py-0.5 rounded ${
                                u.verification?.status === "approved" ? "text-green-400 bg-green-400/5 border border-green-500/20" :
                                u.verification?.status === "pending" ? "text-amber-400 bg-amber-400/5 border border-amber-500/20" :
                                u.verification?.status === "rejected" ? "text-red-400 bg-red-500/5 border border-red-500/20" :
                                "text-gray-400 bg-gray-400/5 border border-white/5"
                              }`}>
                                <span className={`w-1.5 h-1.5 rounded-full ${
                                  u.verification?.status === "approved" ? "bg-green-500" :
                                  u.verification?.status === "pending" ? "bg-amber-500 animate-pulse" :
                                  u.verification?.status === "rejected" ? "bg-red-500" :
                                  "bg-gray-500"
                                }`} />
                                {u.verification?.status || "notSubmitted"}
                              </span>
                            ) : (
                              <span className="text-luxe-silver/30">—</span>
                            )}
                          </td>
                          <td className="px-6 py-4 text-right space-x-1 whitespace-nowrap">
                            <button
                              onClick={() => { setSelectedUser(u); setAdjustType("credit"); }}
                              className="bg-white/5 border border-white/10 hover:border-luxe-gold/50 text-white font-medium px-3 py-1.5 rounded-lg transition-colors"
                            >
                              Fund Wallet
                            </button>
                            <button
                              onClick={() => { setRoleUser(u); setNewRole(u.role); }}
                              className="bg-white/5 border border-white/10 hover:border-white/40 text-luxe-silver hover:text-white font-medium px-3 py-1.5 rounded-lg transition-colors"
                            >
                              Edit Role
                            </button>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {/* ── 3. Driver KYC Tab ── */}
        {activeTab === "verifications" && (
          <div className="space-y-6 animate-fade-in">
            <h2 className="text-lg font-serif font-semibold text-white tracking-widest uppercase">
              Driver Document Review Queue
            </h2>
            {pendingKYCDrivers.length === 0 ? (
              <div className="glass-card rounded-3xl p-12 text-center border border-white/5">
                <p className="text-4xl mb-4">🛡️</p>
                <p className="text-white font-medium text-base">Reconciliation Desk is Clean!</p>
                <p className="text-luxe-silver/50 text-xs mt-1">There are no pending KYC document submissions waiting to be approved.</p>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                {pendingKYCDrivers.map(drv => (
                  <div key={drv.id} className="bg-luxe-gradient border-2 border-white/5 hover:border-luxe-gold/20 rounded-3xl p-6 space-y-4 shadow-xl transition-all">
                    <div className="flex justify-between items-start border-b border-white/5 pb-3">
                      <div>
                        <h3 className="text-sm font-semibold text-white">{drv.name}</h3>
                        <p className="text-[10px] text-luxe-silver/50">{drv.email}</p>
                      </div>
                      <span className="text-[9px] bg-amber-500/10 border border-amber-500/20 text-amber-400 font-bold px-2 py-0.5 rounded animate-pulse">
                        PENDING KYC
                      </span>
                    </div>

                    <div className="space-y-2 text-xs">
                      <p className="text-luxe-silver/60 uppercase text-[9px] font-semibold tracking-wider">Submitted Credentials:</p>
                      {drv.verification?.documents?.map((doc, idx) => (
                        <div key={idx} className="bg-black/30 p-3 rounded-2xl border border-white/5 flex flex-col sm:flex-row justify-between sm:items-center gap-2">
                          <div>
                            <span className="font-semibold text-white uppercase text-[10px] px-2 py-0.5 bg-white/10 rounded mr-2">
                              {doc.type}
                            </span>
                            <span className="font-mono text-luxe-silver">{doc.number}</span>
                          </div>
                          <span className="text-[10px] text-luxe-silver/40">Uploaded on {new Date(doc.uploadedAt).toLocaleDateString()}</span>
                        </div>
                      ))}
                    </div>

                    <div className="flex gap-2 pt-2">
                      <button
                        onClick={() => handleApproveDriver(drv.id, drv.name)}
                        className="flex-1 bg-gold-gradient hover:opacity-90 text-luxe-black font-bold py-2.5 rounded-xl uppercase tracking-wider text-[10px] shadow-luxe-gold transition-all"
                      >
                        Approve Credentials
                      </button>
                      <button
                        onClick={() => setRejectingDriver(drv)}
                        className="flex-1 bg-red-950 border border-red-800 text-red-400 hover:bg-red-800 hover:text-white font-bold py-2.5 rounded-xl uppercase tracking-wider text-[10px] transition-all"
                      >
                        Reject KYC
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* ── 4. Ride Monitor Tab ── */}
        {activeTab === "rides" && (
          <div className="space-y-6 animate-fade-in">
            {/* Filters */}
            <div className="flex flex-col sm:flex-row gap-4 bg-white/5 border border-white/5 rounded-3xl p-4">
              <input
                type="text"
                value={rideSearch}
                onChange={e => setRideSearch(e.target.value)}
                placeholder="Search rides by rider, driver, pickup, destination..."
                className="flex-1 bg-black/40 border border-white/10 rounded-2xl px-4 py-2.5 text-sm text-white outline-none focus:border-luxe-gold transition-colors"
              />
              <select
                value={rideStatusFilter}
                onChange={e => setRideStatusFilter(e.target.value)}
                className="bg-black/40 border border-white/10 rounded-2xl px-4 py-2.5 text-sm text-luxe-silver outline-none focus:border-luxe-gold cursor-pointer"
              >
                <option value="all">All Statuses</option>
                <option value="searching">Searching</option>
                <option value="accepted">Accepted</option>
                <option value="arriving">Arriving</option>
                <option value="inProgress">In Ride</option>
                <option value="completed">Completed</option>
                <option value="cancelled">Cancelled</option>
                <option value="scheduled">Scheduled</option>
              </select>
              <button onClick={fetchData} className="bg-luxe-gold hover:bg-yellow-500 text-black font-semibold text-xs px-4 py-2.5 rounded-2xl transition-all shadow-luxe-gold shrink-0">
                Refresh telemetry
              </button>
            </div>

            {/* Chronological Monitor */}
            <div className="bg-[#111] border border-white/5 rounded-3xl overflow-hidden shadow-2xl">
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="bg-white/5 text-luxe-silver/60 uppercase tracking-widest text-[9px] border-b border-white/5">
                      <th className="px-6 py-4">Rider / Driver</th>
                      <th className="px-6 py-4">Pickup → Destination</th>
                      <th className="px-6 py-4">Ride Class</th>
                      <th className="px-6 py-4">Fare Details</th>
                      <th className="px-6 py-4">Status & Payment</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/5">
                    {filteredRides.length === 0 ? (
                      <tr>
                        <td colSpan="5" className="px-6 py-12 text-center text-luxe-silver/40 italic">
                          No rides recorded matching filters
                        </td>
                      </tr>
                    ) : (
                      filteredRides.map(r => (
                        <tr key={r._id} className="hover:bg-white/5 transition-colors">
                          <td className="px-6 py-4">
                            <p className="font-semibold text-white">{r.rider?.name || 'Deleted Rider'}</p>
                            <p className="text-[10px] text-luxe-silver/50 mt-0.5">Rider</p>
                            <div className="mt-2 border-t border-white/5 pt-1.5">
                              <p className="font-medium text-luxe-gold">{r.driver?.name || 'Searching driver...'}</p>
                              <p className="text-[10px] text-luxe-silver/50">Driver</p>
                            </div>
                          </td>
                          <td className="px-6 py-4 max-w-[280px]">
                            <div className="flex gap-1.5 items-center">
                              <span className="w-1.5 h-1.5 bg-white rounded-full shrink-0" />
                              <p className="text-white truncate font-medium">{r.pickup?.address}</p>
                            </div>
                            <div className="w-0.5 h-3 bg-white/10 ml-0.5 my-1" />
                            <div className="flex gap-1.5 items-center">
                              <span className="w-1.5 h-1.5 border-2 border-luxe-gold bg-transparent rounded-full shrink-0" />
                              <p className="text-luxe-silver truncate font-medium">{r.destination?.address}</p>
                            </div>
                            {r.distance && (
                              <p className="text-[10px] text-luxe-silver/40 mt-1 font-mono">{r.distance} km · {r.duration} mins estimated</p>
                            )}
                          </td>
                          <td className="px-6 py-4">
                            <span className="text-white font-medium capitalize inline-flex items-center gap-1 bg-white/5 border border-white/10 px-2 py-1 rounded">
                              {r.rideType === 'bike' ? '🏍️ Bike' : 
                               r.rideType === 'auto' ? '🛺 Auto' : 
                               r.rideType === 'black' ? '⬛ Black' : 
                               r.rideType === 'comfort' ? '🚙 Comfort' : '🚗 Standard'}
                            </span>
                          </td>
                          <td className="px-6 py-4 font-mono">
                            <p className="font-bold text-white text-sm">₹{r.fare?.total}</p>
                            <p className="text-[10px] text-luxe-silver/50 mt-0.5">Base: ₹{r.fare?.baseFare || 0}</p>
                          </td>
                          <td className="px-6 py-4 space-y-1.5">
                            <div>
                              <span className={`inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded border uppercase ${
                                r.status === "completed" ? "text-green-400 border-green-500/20 bg-green-500/5" :
                                r.status === "cancelled" ? "text-red-400 border-red-500/20 bg-red-500/5" :
                                r.status === "searching" ? "text-amber-400 border-amber-500/20 bg-amber-500/5 animate-pulse" :
                                "text-blue-400 border-blue-500/20 bg-blue-500/5"
                              }`}>
                                {r.status}
                              </span>
                            </div>
                            <div className="text-[10px] text-luxe-silver/60">
                              <span className="capitalize">💳 {r.payment?.method || 'Cash'}</span>
                              <span className={`ml-2 inline-block px-1.5 py-0.2 rounded font-bold text-[9px] uppercase border ${
                                r.payment?.status === "paid" ? "text-green-400 border-green-500/10 bg-green-500/5" : "text-amber-400 border-amber-500/10 bg-amber-500/5"
                              }`}>
                                {r.payment?.status || 'unpaid'}
                              </span>
                            </div>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* ── Action Modals ── */}

      {/* 1. Wallet balance adjust modal */}
      {selectedUser && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 backdrop-blur-sm px-4">
          <div className="bg-luxe-dark border-2 border-luxe-gold rounded-3xl p-6 max-w-sm w-full shadow-2xl relative space-y-5 animate-scale-up">
            <button onClick={() => setSelectedUser(null)} className="absolute top-4 right-4 text-luxe-silver/60 hover:text-white text-lg">×</button>
            <div className="border-b border-white/5 pb-2">
              <h3 className="text-base font-serif font-semibold text-white">Adjust User Balance</h3>
              <p className="text-xs text-luxe-silver/50 mt-0.5">Tuning wallet funds for {selectedUser.name}</p>
            </div>

            <div className="space-y-4">
              <div className="grid grid-cols-2 gap-2 p-1 bg-black/40 border border-white/10 rounded-xl">
                <button
                  onClick={() => setAdjustType("credit")}
                  className={`py-2 rounded-lg text-xs font-semibold uppercase tracking-wider transition-all ${adjustType === "credit" ? "bg-white text-black font-bold" : "text-luxe-silver hover:text-white"}`}
                >
                  Credit (+)
                </button>
                <button
                  onClick={() => setAdjustType("debit")}
                  className={`py-2 rounded-lg text-xs font-semibold uppercase tracking-wider transition-all ${adjustType === "debit" ? "bg-red-500 text-white font-bold" : "text-luxe-silver hover:text-white"}`}
                >
                  Debit (-)
                </button>
              </div>

              <div>
                <label className="text-[10px] text-luxe-gold tracking-widest block mb-2 uppercase font-medium">AMOUNT (₹)</label>
                <input
                  type="number"
                  value={adjustAmount}
                  onChange={e => setAdjustAmount(e.target.value)}
                  placeholder="e.g. 500"
                  className="w-full bg-black/40 border border-white/10 rounded-xl px-4 py-3 text-sm text-white outline-none focus:border-luxe-gold transition-colors"
                />
              </div>

              <div>
                <label className="text-[10px] text-luxe-gold tracking-widest block mb-2 uppercase font-medium">DESCRIPTION</label>
                <input
                  type="text"
                  value={adjustDesc}
                  onChange={e => setAdjustDesc(e.target.value)}
                  placeholder="e.g. Testing balance injection"
                  className="w-full bg-black/40 border border-white/10 rounded-xl px-4 py-3 text-sm text-white outline-none focus:border-luxe-gold transition-colors"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3 pt-2">
              <button onClick={() => setSelectedUser(null)} className="py-2.5 rounded-xl border border-white/10 text-luxe-silver text-xs font-semibold uppercase hover:text-white transition-colors">
                Cancel
              </button>
              <button
                onClick={handleAdjustWallet}
                disabled={adjusting || !adjustAmount || !adjustDesc}
                className="py-2.5 rounded-xl bg-gold-gradient text-black text-xs font-bold uppercase tracking-wider disabled:opacity-50 disabled:cursor-not-allowed transition-all shadow-luxe-gold"
              >
                {adjusting ? "Tuning..." : "Apply Adjust"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 2. Role Editor Modal */}
      {roleUser && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 backdrop-blur-sm px-4">
          <div className="bg-luxe-dark border-2 border-white/10 rounded-3xl p-6 max-w-sm w-full shadow-2xl relative space-y-5 animate-scale-up">
            <button onClick={() => setRoleUser(null)} className="absolute top-4 right-4 text-luxe-silver/60 hover:text-white text-lg">×</button>
            <div className="border-b border-white/5 pb-2">
              <h3 className="text-base font-serif font-semibold text-white">Elevate User Role</h3>
              <p className="text-xs text-luxe-silver/50 mt-0.5">Changing authority level of {roleUser.name}</p>
            </div>

            <div>
              <label className="text-[10px] text-luxe-gold tracking-widest block mb-2 uppercase font-medium">AUTHORITY LEVEL</label>
              <select
                value={newRole}
                onChange={e => setNewRole(e.target.value)}
                className="w-full bg-black/40 border border-white/10 rounded-xl px-4 py-3 text-sm text-white outline-none focus:border-luxe-gold cursor-pointer"
              >
                <option value="rider">Rider</option>
                <option value="driver">Driver</option>
                <option value="admin">Administrator (Boss)</option>
              </select>
            </div>

            <div className="grid grid-cols-2 gap-3 pt-2">
              <button onClick={() => setRoleUser(null)} className="py-2.5 rounded-xl border border-white/10 text-luxe-silver text-xs font-semibold uppercase hover:text-white transition-colors">
                Cancel
              </button>
              <button
                onClick={handleUpdateRole}
                disabled={updatingRole}
                className="py-2.5 rounded-xl bg-gold-gradient text-black text-xs font-bold uppercase tracking-wider disabled:opacity-50 transition-all shadow-luxe-gold"
              >
                {updatingRole ? "Saving..." : "Save Role"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 3. Driver Rejection Reason Prompt Modal */}
      {rejectingDriver && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 backdrop-blur-sm px-4">
          <div className="bg-luxe-dark border-2 border-red-500/20 rounded-3xl p-6 max-w-sm w-full shadow-2xl relative space-y-5 animate-scale-up">
            <button onClick={() => setRejectingDriver(null)} className="absolute top-4 right-4 text-luxe-silver/60 hover:text-white text-lg">×</button>
            <div className="border-b border-white/5 pb-2">
              <h3 className="text-base font-serif font-semibold text-white text-red-400">Reject KYC verification</h3>
              <p className="text-xs text-luxe-silver/50 mt-0.5">Please state reason of rejection for {rejectingDriver.name}</p>
            </div>

            <div>
              <label className="text-[10px] text-luxe-gold tracking-widest block mb-2 uppercase font-medium">REJECTION REASON</label>
              <input
                type="text"
                value={rejectReason}
                onChange={e => setRejectReason(e.target.value)}
                placeholder="e.g. License expired / document blurred"
                className="w-full bg-black/40 border border-white/10 rounded-xl px-4 py-3 text-sm text-white outline-none focus:border-luxe-gold transition-colors"
              />
            </div>

            <div className="grid grid-cols-2 gap-3 pt-2">
              <button onClick={() => setRejectingDriver(null)} className="py-2.5 rounded-xl border border-white/10 text-luxe-silver text-xs font-semibold uppercase hover:text-white transition-colors">
                Cancel
              </button>
              <button
                onClick={handleRejectDriver}
                disabled={rejecting || !rejectReason.trim()}
                className="py-2.5 rounded-xl bg-red-950 border border-red-800 text-red-400 hover:bg-red-800 hover:text-white text-xs font-bold uppercase tracking-wider disabled:opacity-50 transition-all"
              >
                {rejecting ? "Declining..." : "Confirm Decline"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
